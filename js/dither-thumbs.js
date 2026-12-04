/* ============================================================
   Dither thumbnails
   <canvas data-dither="img.png" data-kind="photo|logo|ink|text"
           data-text="TITLE" data-trigger="auto|manual">

   Idle: coarse 1-bit Bayer bitmap.  Active: steps down through finer
   cell sizes and settles on the clean image (the "Bitmap"/statue
   samples).
   kinds:  photo — grey image, dots follow brightness
           logo/ink — dots follow the shape (alpha), drawn in text colour
           text — no image; data-text is rendered as a big bitmap title
   triggers (auto): desktop = hover the row, touch = row at mid-screen.
   manual: another script calls window.DitherThumbs.play(canvas, on).
   Perf: each cell size is dithered ONCE and cached, so the animation is
   just drawImage calls; images load lazily near the viewport.
   ============================================================ */
(() => {
  const canvases = [...document.querySelectorAll("canvas[data-dither], canvas[data-kind='text']")];
  if (!canvases.length) return;

  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hoverable = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const DPR = Math.min(2, Math.max(1, Math.round(window.devicePixelRatio || 1)));
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
  // CSS px per cell, coarse → fine. Shape-based kinds start finer so they stay readable.
  const STEPS = {
    photo: [5, 4, 3, 2.5, 2, 1.5, 1],
    logo: [3, 2.5, 2, 1.5, 1],
    ink: [3, 2.5, 2, 1.5, 1],
    text: [5, 4, 3, 2.5, 2, 1.5],
  };
  const DURATION = 950;
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2); // easeInOutCubic
  const mk = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  const isShape = (t) => t.kind !== "photo";

  const isLight = () =>
    root.dataset.theme === "light" ||
    (!root.dataset.theme && matchMedia("(prefers-color-scheme: light)").matches);
  let ink = "#ededf0";
  const readInk = () => (ink = getComputedStyle(root).getPropertyValue("--text").trim() || ink);

  function inkRGB() {
    let h = ink.replace("#", "");
    if (h.length === 3) h = h.replace(/./g, "$&$&");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // a big monospace title as an image (white on transparent → used as a shape)
  function textImage(text) {
    const c = mk(560, 420), x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    const words = text.split(" ");
    let fs = 120;
    x.font = `700 ${fs}px "JetBrains Mono", monospace`;
    while (fs > 40 && Math.max(...words.map((w) => x.measureText(w).width)) > 500) {
      fs -= 6;
      x.font = `700 ${fs}px "JetBrains Mono", monospace`;
    }
    words.forEach((w, i) => x.fillText(w, 280, 210 + (i - (words.length - 1) / 2) * fs * 1.05));
    return c;
  }

  function load(t) {
    if (t.loading) return t.loading;
    if (t.kind === "text") {
      t.img = textImage(t.cv.dataset.text || "");
      return (t.loading = Promise.resolve());
    }
    const img = new Image();
    img.src = t.cv.dataset.dither;
    return (t.loading = img.decode().catch(() => {}).then(() => { t.img = img; }));
  }

  function setup(t) {
    const cssW = t.cv.clientWidth;
    if (!cssW || !t.img) return false;
    t.w = Math.round(cssW * DPR);
    t.h = Math.round(((cssW * 3) / 4) * DPR);
    t.cv.width = t.w;
    t.cv.height = t.h;
    t.cache = new Map();
    t.full = null;
    draw(t);
    prewarm(t);
    return true;
  }

  // build every level while the browser is idle, so the first play has no hitch
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 60));
  function prewarm(t) {
    const steps = STEPS[t.kind] || STEPS.photo;
    let k = 0;
    const next = () => {
      if (!t.w || k > steps.length) return;
      if (k < steps.length) ditherAt(t, steps[k]); else fullImage(t);
      k++;
      idle(next);
    };
    idle(next);
  }

  // dither the image at a given cell size → cached canvas at full size
  function ditherAt(t, cell) {
    if (t.cache.has(cell)) return t.cache.get(cell);
    const cssW = t.w / DPR, cssH = t.h / DPR;
    const cols = Math.max(1, Math.round(cssW / cell)), rows = Math.max(1, Math.round(cssH / cell));
    const s = mk(cols, rows), sx = s.getContext("2d", { willReadFrequently: true });
    sx.drawImage(t.img, 0, 0, cols, rows);
    const d = sx.getImageData(0, 0, cols, rows).data;
    const out = sx.createImageData(cols, rows), o = out.data;
    const [r, g, b] = inkRGB(), light = isLight(), shape = isShape(t);
    for (let i = 0, n = cols * rows; i < n; i++) {
      const lum = d[i * 4] / 255, a = d[i * 4 + 3] / 255;
      const v = shape ? a : (light ? 1 - lum : lum) * a;
      const x = i % cols, y = (i / cols) | 0;
      if (v > BAYER[((y & 3) << 2) + (x & 3)]) {
        o[i * 4] = r; o[i * 4 + 1] = g; o[i * 4 + 2] = b; o[i * 4 + 3] = 255;
      }
    }
    sx.putImageData(out, 0, 0);
    const c = mk(t.w, t.h), cx = c.getContext("2d");
    cx.imageSmoothingEnabled = false;
    cx.drawImage(s, 0, 0, t.w, t.h);
    t.cache.set(cell, c);
    return c;
  }

  // the clean end state: grayscale photo, or the shape filled with text colour
  function fullImage(t) {
    if (t.full) return t.full;
    const c = mk(t.w, t.h), cx = c.getContext("2d");
    cx.imageSmoothingQuality = "high";
    cx.drawImage(t.img, 0, 0, t.w, t.h);
    if (isShape(t)) {
      cx.globalCompositeOperation = "source-in";
      cx.fillStyle = ink;
      cx.fillRect(0, 0, t.w, t.h);
    }
    return (t.full = c);
  }

  function draw(t) {
    if (!t.w) return;
    const ctx = t.ctx;
    ctx.clearRect(0, 0, t.w, t.h);
    if (t.p >= 1) return ctx.drawImage(fullImage(t), 0, 0);
    // levels: every dither size, then the clean image as the last level.
    // q slides continuously through them; each frame blends level k into k+1,
    // so there are no visible jumps between cell sizes.
    const steps = STEPS[t.kind] || STEPS.photo;
    const level = (k) => (k < steps.length ? ditherAt(t, steps[k]) : fullImage(t));
    const q = ease(t.p) * steps.length;
    const k = Math.min(steps.length - 1, Math.floor(q)), f = q - k;
    ctx.drawImage(level(k), 0, 0);
    if (f > 0.001) {
      ctx.globalAlpha = f;
      ctx.drawImage(level(k + 1), 0, 0);
      ctx.globalAlpha = 1;
    }
  }

  function animate(t, target) {
    t.target = target;
    if (reduce) { t.p = target; return draw(t); }
    if (t.raf) return;
    let last = performance.now();
    const tick = (now) => {
      const dir = Math.sign(t.target - t.p);
      t.p = Math.min(1, Math.max(0, t.p + (dir * (now - last)) / DURATION));
      last = now;
      draw(t);
      t.raf = t.p !== t.target ? requestAnimationFrame(tick) : 0;
    };
    t.raf = requestAnimationFrame(tick);
  }

  const thumbs = canvases.map((cv) => ({
    cv, ctx: cv.getContext("2d"), kind: cv.dataset.kind || "photo",
    manual: cv.dataset.trigger === "manual",
    img: null, loading: null, p: 0, target: 0, raf: 0, w: 0, h: 0, cache: new Map(), full: null,
  }));
  const byCanvas = new Map(thumbs.map((t) => [t.cv, t]));

  readInk();

  // lazy-load + set up when a thumb gets near the viewport
  const near = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      near.unobserve(e.target);
      const t = byCanvas.get(e.target);
      load(t).then(() => setup(t));
    });
  }, { rootMargin: "300px 0px" });
  thumbs.forEach((t) => near.observe(t.cv));

  // public API for scripts that drive their own thumbnails
  window.DitherThumbs = {
    /** resolve (on=true) or return to bitmap (on=false); restart replays from coarse */
    play(cv, on = true, restart = false) {
      const t = byCanvas.get(cv);
      if (!t) return;
      load(t).then(() => {
        if (!t.w || t.cv.width !== Math.round(t.cv.clientWidth * DPR)) setup(t);
        if (restart) { t.p = 0; draw(t); }
        animate(t, on ? 1 : 0);
      });
    },
  };

  // automatic triggers (skip manual thumbs)
  const autos = thumbs.filter((t) => !t.manual);
  if (hoverable) {
    autos.forEach((t) => {
      const row = t.cv.closest("li, article") || t.cv;
      row.addEventListener("pointerenter", () => t.img && animate(t, 1));
      row.addEventListener("pointerleave", () => t.img && animate(t, 0));
    });
  } else {
    const mid = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const t = byCanvas.get(e.target);
        if (t && t.img) animate(t, e.isIntersecting ? 1 : 0);
      });
    }, { rootMargin: "-38% 0px -38% 0px" });
    autos.forEach((t) => mid.observe(t.cv));
  }

  // theme / resize → rebuild caches
  new MutationObserver(() => {
    readInk();
    thumbs.forEach((t) => { if (t.img && t.w) { t.cache = new Map(); t.full = null; draw(t); } });
  }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  let rz;
  addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => thumbs.forEach((t) => t.img && setup(t)), 150);
  });
})();
