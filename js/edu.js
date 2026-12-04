/* ============================================================
   Education
   - Lit ASCII band of the Oxford ceremony (the three people are cut
     out with SAM 3; the wall is gone). Each character is picked by
     brightness AND shaded by it, with a gentle ambient light
     drifting across the band and a top-to-bottom scanline reveal
     the first time it scrolls in.
   - The printed LMH crest + lettering on Qasim's folder is
     luminance-keyed (no rectangular box) and integrated directly
     into the ASCII surface — lit by the same ambient sweep in
     dark mode, and cleanly knocked out of the dark ASCII ink in
     light mode.
   - certs/ toggle.
   Perf: base ASCII and keyed LMH emblem are pre-rendered once;
   each frame is just a few GPU draws at 30fps, paused off screen.
   ============================================================ */
(() => {
  const sec = document.getElementById("education");
  if (!sec) return;

  /* ---------- certs/ toggle ---------- */
  const tg = sec.querySelector(".edu-certs-toggle");
  const list = sec.querySelector(".edu-certs-list");
  if (tg && list) {
    tg.addEventListener("click", () => {
      const open = list.hidden;
      list.hidden = !open;
      tg.setAttribute("aria-expanded", String(open));
      tg.querySelector(".edu-certs-cta").textContent = open ? "[ hide ]" : "[ show ]";
    });
  }

  /* ---------- lit ASCII band ---------- */
  const cv = document.getElementById("edu-ascii");
  if (!cv) return;
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  const RAMP = " .,:;-~=+*?%S#@";
  const FLOOR = 0.14; // suits keep a faint texture instead of vanishing
  // Region containing only the white printed LMH crest + lettering on the folder
  const LMH_BOX = { x: 0.517, y: 0.799, w: 0.072, h: 0.052 };
  const ctx = cv.getContext("2d");
  const src = new Image();
  src.src = "assets/img/edu-ascii.webp?v=2";

  const isLight = () =>
    root.dataset.theme === "light" ||
    (!root.dataset.theme && matchMedia("(prefers-color-scheme: light)").matches);
  const ink = () => getComputedStyle(root).getPropertyValue("--text").trim() || "#ededf0";
  const inkRGB = () => {
    let h = ink().replace("#", "");
    if (h.length === 3) h = h.replace(/./g, "$&$&");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const mk = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

  let W = 0, H = 0, cols = 0, rows = 0, cw = 3.6, ch = 6;
  let base, lit, litX, tmp, tctx;
  let visible = false, started = false, t0 = 0, last = 0, raf = 0;
  const light = { x: 0.5, y: 0.35 };

  // Extract ONLY the bright printed white LMH crest & lettering (zero dark folder box)
  function buildEmblem() {
    const bx = Math.floor(LMH_BOX.x * W);
    const by = Math.floor(LMH_BOX.y * H);
    const bw = Math.ceil(LMH_BOX.w * W);
    const bh = Math.ceil(LMH_BOX.h * H);
    const c = mk(bw, bh), x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high";
    x.drawImage(
      src,
      LMH_BOX.x * src.naturalWidth,
      LMH_BOX.y * src.naturalHeight,
      LMH_BOX.w * src.naturalWidth,
      LMH_BOX.h * src.naturalHeight,
      0, 0, bw, bh
    );
    const img = x.getImageData(0, 0, bw, bh), d = img.data;
    const [ir, ig, ib] = inkRGB();
    const pad = Math.max(2, Math.round(Math.min(bw, bh) * 0.08));
    for (let py = 0; py < bh; py++) {
      const fy = Math.min(1, py / pad, (bh - 1 - py) / pad);
      for (let px = 0; px < bw; px++) {
        const fx = Math.min(1, px / pad, (bw - 1 - px) / pad);
        const i = (py * bw + px) * 4;
        const lum = d[i] / 255;
        // Key out dark charcoal folder fabric (~0.15-0.25) so ONLY the white crest & letters remain
        const t = Math.max(0, Math.min(1, (lum - 0.28) / 0.30));
        const a = t * t * (3 - 2 * t) * Math.min(fx, fy);
        d[i] = ir;
        d[i + 1] = ig;
        d[i + 2] = ib;
        d[i + 3] = Math.round(a * 245);
      }
    }
    x.putImageData(img, 0, 0);
    return { canvas: c, x: bx, y: by, w: bw, h: bh };
  }

  // stamp an ASCII rendering of the cut-out: character AND alpha follow brightness
  function stamp(target, nc, nr, gcw, gch) {
    const s = mk(nc, nr), sx = s.getContext("2d", { willReadFrequently: true });
    sx.imageSmoothingQuality = "high";
    sx.drawImage(src, 0, 0, nc, nr);
    const d = sx.getImageData(0, 0, nc, nr).data;
    const gw = Math.ceil(gcw * DPR), gh = Math.ceil(gch * DPR);
    const atlas = mk(gw * RAMP.length, gh), ax = atlas.getContext("2d");
    ax.fillStyle = ink();
    ax.font = `500 ${gch * DPR}px "JetBrains Mono", monospace`;
    ax.textAlign = "center";
    ax.textBaseline = "middle";
    [...RAMP].forEach((c, i) => ax.fillText(c, i * gw + gw / 2, gh / 2 + gh * 0.04));
    const bx = target.getContext("2d"), lightTheme = isLight(), n = RAMP.length - 1;
    for (let y = 0; y < nr; y++) {
      const ny = (y + 0.5) / nr;
      for (let x = 0; x < nc; x++) {
        const i = (y * nc + x) * 4, a = d[i + 3] / 255;
        if (a < 0.12) continue;
        const nx = (x + 0.5) / nc;
        const inLmh = nx >= LMH_BOX.x && nx <= LMH_BOX.x + LMH_BOX.w && ny >= LMH_BOX.y && ny <= LMH_BOX.y + LMH_BOX.h;
        // Keep the folder's dark fabric tone unbroken behind the keyed LMH emblem (no bright halo in light/dark mode)
        const l = inLmh ? Math.min(d[i] / 255, 0.20) : d[i] / 255;
        const t = lightTheme ? 1 - l : l;
        const v = FLOOR + (1 - FLOOR) * Math.pow(t, 1.15);
        const k = Math.min(n, Math.round(v * n));
        if (!k) continue;
        // light mode: a heavier ink curve so it doesn't look washed out on white
        const al = lightTheme ? 0.24 + 0.76 * Math.pow(v, 0.85) : 0.12 + 0.88 * Math.pow(v, 1.3);
        bx.globalAlpha = al * Math.min(1, a * 1.2);
        bx.drawImage(atlas, k * gw, 0, gw, gh, Math.round(x * gcw * DPR), Math.round(y * gch * DPR), gw, gh);
      }
    }
    bx.globalAlpha = 1;
  }

  function build() {
    const r = cv.getBoundingClientRect();
    if (!r.width || !src.naturalWidth) return false;
    const fs = r.width < 600 ? 5 : 6; // small glyphs = high resolution
    cw = fs * 0.6;
    ch = fs;
    cols = Math.floor(r.width / cw);
    rows = Math.floor((r.width * src.naturalHeight) / src.naturalWidth / ch);
    W = Math.round(cols * cw * DPR);
    H = Math.round(rows * ch * DPR);
    cv.width = W;
    cv.height = H;
    cv.style.height = rows * ch + "px";

    base = mk(W, H);
    stamp(base, cols, rows, cw, ch);

    // Integrate the luminance-keyed LMH emblem directly into `base` so it shares the
    // exact same ambient lighting, theme polarity, and unbroken ASCII folder fabric!
    const emb = buildEmblem();
    const bx = base.getContext("2d");
    if (isLight()) {
      // Light mode: knock the crisp white LMH emblem directly out of the dark ASCII ink
      bx.save();
      bx.globalCompositeOperation = "destination-out";
      bx.drawImage(emb.canvas, emb.x, emb.y);
      bx.restore();
    } else {
      // Dark mode: gently clear stray ASCII dots directly under the white strokes, then
      // stamp the bright emblem into `base` so the ambient light sweep lights it naturally
      bx.save();
      bx.globalCompositeOperation = "destination-out";
      bx.drawImage(emb.canvas, emb.x, emb.y);
      bx.globalCompositeOperation = "source-over";
      bx.globalAlpha = 0.92;
      bx.drawImage(emb.canvas, emb.x, emb.y);
      bx.restore();
    }

    lit = mk(W, H);
    litX = lit.getContext("2d");
    tmp = mk(W, H);
    tctx = tmp.getContext("2d");
    return true;
  }

  // dim base + the same glyphs (and LMH emblem) added back under a soft ambient light drift
  function renderLit(now) {
    const tx = 0.5 + 0.38 * Math.sin(now / 3200);
    const ty = 0.3 + 0.1 * Math.cos(now / 4100);
    const k = reduce ? 1 : 0.05;
    light.x += (tx - light.x) * k;
    light.y += (ty - light.y) * k;
    const lightTheme = isLight();
    litX.globalCompositeOperation = "copy";
    litX.globalAlpha = lightTheme ? 0.9 : 0.62;
    litX.drawImage(base, 0, 0);
    litX.globalAlpha = 1;
    const lx = light.x * W, ly = light.y * H, R = Math.max(W, H) * 0.3;
    tctx.globalCompositeOperation = "copy";
    tctx.drawImage(base, 0, 0);
    tctx.globalCompositeOperation = "destination-in";
    const g = tctx.createRadialGradient(lx, ly, 0, lx, ly, R);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(0.5, "rgba(0,0,0,.5)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    tctx.fillStyle = g;
    tctx.fillRect(0, 0, W, H);
    litX.globalCompositeOperation = lightTheme ? "source-over" : "lighter";
    litX.drawImage(tmp, 0, 0);
    litX.globalCompositeOperation = "source-over";
  }

  function render(now) {
    const intro = reduce || !started ? 1 : Math.min(1, (now - t0) / 1300);
    renderLit(now);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (intro < 1) { ctx.beginPath(); ctx.rect(0, 0, W, H * intro); ctx.clip(); } // typed in top → bottom
    ctx.drawImage(lit, 0, 0);
    if (intro < 1) {
      ctx.fillStyle = ink();
      ctx.globalAlpha = 0.5;
      ctx.fillRect(0, H * intro - DPR, W, DPR);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function loop(now) {
    raf = 0;
    if (!visible || !base) return;
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return;
    last = now;
    render(now);
  }
  const kick = () => { if (!raf && visible && !reduce) raf = requestAnimationFrame(loop); };

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && base && !started && !reduce) { started = true; t0 = performance.now(); }
    if (visible && reduce && base) render(performance.now());
    kick();
  }, { threshold: 0.2 }).observe(cv);

  const rebuild = () => { if (build()) { render(performance.now()); kick(); } };
  new MutationObserver(rebuild).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  let rz, lastW = 0;
  addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      const w = cv.getBoundingClientRect().width;
      if (w !== lastW) { lastW = w; rebuild(); }
    }, 150);
  });

  Promise.all([
    src.decode ? src.decode().catch(() => {}) : new Promise((r) => (src.onload = r)),
    document.fonts ? document.fonts.ready : Promise.resolve(),
  ]).then(() => {
    if (!build()) return;
    lastW = cv.getBoundingClientRect().width;
    if (visible && !started && !reduce) { started = true; t0 = performance.now(); }
    render(performance.now());
    kick();
  });
})();
