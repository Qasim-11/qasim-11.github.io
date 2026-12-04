/* ============================================================
   ASCII hero — classic density-ramp ASCII portrait
   - Each character is picked by brightness ( .:-=+*#%@) AND shaded
     by it, so every glyph carries its own grey level.
   - A soft point light follows the pointer (drifts on its own when
     idle) and brightens the glyphs under it.
   - Hovering also builds per-cell CLARITY that cross-fades
        ASCII → fine ASCII → photo   (capped, so "near" the photo).
   Perf: glyphs are stamped from a pre-rendered atlas once into a
   static layer; per frame we only do a handful of GPU drawImage
   calls + a small cols×rows mask. ~30fps cap for the ambient light.
   ============================================================ */
(() => {
  const hero = document.getElementById("home");
  const cv = document.getElementById("hero-dither");
  if (!hero || !cv) return;

  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const DPR = Math.min(2, Math.max(1, Math.round(window.devicePixelRatio || 1)));
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const mk = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

  const isLight = () =>
    root.dataset.theme === "light" ||
    (!root.dataset.theme && matchMedia("(prefers-color-scheme: light)").matches);
  let ink = "#ededf0";
  const readInk = () => (ink = getComputedStyle(root).getPropertyValue("--text").trim() || "#ededf0");
  readInk();

  let heroVisible = true;
  new IntersectionObserver(([e]) => (heroVisible = e.isIntersecting)).observe(hero);

  const RAMP = " .,:;-~=+*?%S#@";
  const NOISE = "01#%&*+=-/\\<>?$@";
  const tone = (v) => 0.04 + 0.86 * Math.pow(v, 0.85);
  const hash = (x, y, t) =>
    ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(t, 83492791)) >>> 0) / 4294967296;

  const CLARITY_MAX = 0.92;
  const GAIN = coarse ? 0.0016 : 0.0011;
  const DECAY = 0.00022;
  const LEVELS = 3; // ascii, fine ascii, photo

  const ctx = cv.getContext("2d");
  const src = new Image();
  src.src = "assets/img/hero-portrait-ascii.png";

  let cols = 0, rows = 0, cw = 6, ch = 10, W = 0, H = 0, crop;
  let lum, alpha, reveal, clarity;
  let base, baseX, lit, litX, layers = [], tmp, tctx, maskC, mctx, maskImg;
  let t0 = 0, last = 0, clarityLive = false;
  const pointer = { x: 0.5, y: 0.35, active: false };
  const light = { x: 0.5, y: 0.3 };
  const glitch = { row: 0, h: 0, shift: 0, until: 0, next: 0 };

  /**
   * Decide WHEN each cell resolves during the intro "decode".
   * Return a number in [0, 1]: 0 = resolves first, 1 = resolves last.
   * nx, ny: cell position normalised to [0, 1] (0,0 = top-left)
   * v:      the cell's brightness in [0, 1] (0 = dark / background)
   */
  function revealOrder(nx, ny, v) {
    // TODO(human): choose the decode pattern (see the Learn-by-Doing note)
    return ny; // placeholder: plain top-to-bottom scan
  }

  /* ---------- glyph atlas: every ramp + noise char, drawn once in ink ---------- */
  const CHARS = [...new Set(RAMP + NOISE)];
  const IDX = Object.fromEntries(CHARS.map((c, i) => [c, i]));
  function atlasFor(gw, gh) {
    const a = mk(gw * CHARS.length, gh), x = a.getContext("2d");
    x.fillStyle = ink;
    x.font = `500 ${gh * 0.92}px "JetBrains Mono", monospace`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    CHARS.forEach((c, i) => x.fillText(c, i * gw + gw / 2, gh / 2 + gh * 0.04));
    return a;
  }

  function sample(w, h) {
    const c = mk(w, h), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  }

  // Stamp an ASCII rendering into ctx2d. Each glyph: ramp char by brightness,
  // alpha by brightness too (that's the per-char "colour").
  function stampAscii(c2, nc, nr, gw, gh, L, A, pick) {
    const atlas = atlasFor(gw, gh), lightTheme = isLight();
    for (let y = 0; y < nr; y++) {
      for (let x = 0; x < nc; x++) {
        const i = y * nc + x, a = A[i];
        if (a < 0.05) continue;
        const v = (lightTheme ? 1 - L[i] : L[i]) * a;
        const chr = pick ? pick(x, y, i, v) : RAMP[Math.min(RAMP.length - 1, (v * RAMP.length) | 0)];
        if (chr === " ") continue;
        c2.globalAlpha = 0.18 + 0.82 * v;
        c2.drawImage(atlas, IDX[chr] * gw, 0, gw, gh, x * gw, y * gh, gw, gh);
      }
    }
    c2.globalAlpha = 1;
  }

  function fineAsciiLevel() {
    const k = 2, nc = cols * k, nr = rows * k, d = sample(nc, nr);
    const L = new Float32Array(nc * nr), A = new Float32Array(nc * nr);
    for (let i = 0; i < nc * nr; i++) { L[i] = tone(d[i * 4] / 255); A[i] = d[i * 4 + 3] / 255; }
    const c = mk(W, H), x = c.getContext("2d");
    x.scale(DPR, DPR);
    stampAscii(x, nc, nr, cw / k, ch / k, L, A);
    return c;
  }

  function photoLevel() {
    const c = mk(W, H), x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, W, H);
    return c;
  }

  function drawBase(decodeP, now) {
    baseX.setTransform(1, 0, 0, 1, 0, 0);
    baseX.clearRect(0, 0, W, H);
    baseX.scale(DPR, DPR);
    const tick = (now / 70) | 0;
    stampAscii(baseX, cols, rows, cw, ch, lum, alpha,
      decodeP < 1.05
        ? (x, y, i, v) =>
            reveal[i] > decodeP
              ? hash(x, y, tick) < 0.5 ? NOISE[(hash(y, x, tick) * NOISE.length) | 0] : " "
              : RAMP[Math.min(RAMP.length - 1, (v * RAMP.length) | 0)]
        : null);
  }

  function buildLevels() {
    readInk();
    drawBase(2, 0);
    layers = [lit, fineAsciiLevel(), photoLevel()];
  }

  function layout() {
    const frame = cv.parentElement;
    const avail = frame.clientWidth - parseFloat(getComputedStyle(frame).paddingLeft) * 2;
    if (!avail || !src.naturalWidth) return;
    // monospace cell ≈ 0.6 × font height
    ch = avail < 380 ? 8 : 10;
    cw = ch * 0.6;
    cols = Math.floor(avail / cw);
    const hCss = Math.round((cols * cw * 4) / 3);
    rows = Math.floor(hCss / ch);
    const wCss = cols * cw, hh = rows * ch;
    cv.style.width = wCss + "px";
    cv.style.height = hh + "px";
    W = cv.width = Math.round(wCss * DPR);
    H = cv.height = Math.round(hh * DPR);

    const ar = wCss / hh, ZOOM = 1.3;
    let sw = src.naturalWidth / ZOOM, sh = src.naturalHeight / ZOOM;
    if (sw / sh > ar) sw = sh * ar; else sh = sw / ar;
    crop = {
      sx: (src.naturalWidth - sw) / 2,
      sy: Math.min(src.naturalHeight - sh, Math.max(0, src.naturalHeight * 0.4 - sh * 0.42)),
      sw, sh,
    };

    const d = sample(cols, rows), n = cols * rows;
    lum = new Float32Array(n);
    alpha = new Float32Array(n);
    reveal = new Float32Array(n);
    clarity = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      lum[i] = tone(d[i * 4] / 255);
      alpha[i] = d[i * 4 + 3] / 255;
      reveal[i] = clamp01(revealOrder((i % cols) / cols, ((i / cols) | 0) / rows, lum[i] * alpha[i]));
    }
    base = mk(W, H); baseX = base.getContext("2d");
    lit = mk(W, H); litX = lit.getContext("2d");
    tmp = mk(W, H); tctx = tmp.getContext("2d");
    maskC = mk(cols, rows); mctx = maskC.getContext("2d");
    maskImg = mctx.createImageData(cols, rows);
    buildLevels();
  }

  /* ---------- lighting: dim base + additive spotlight of the same glyphs ---------- */
  function renderLit(now, glitching) {
    const lx = light.x * W, ly = light.y * H, r = Math.max(W, H) * (pointer.active ? 0.32 : 0.42);
    litX.globalCompositeOperation = "copy";
    litX.globalAlpha = 0.68;
    litX.drawImage(base, 0, 0);
    litX.globalAlpha = 1;
    // spotlight: the base glyphs, masked by a radial falloff, added on top
    tctx.globalCompositeOperation = "copy";
    tctx.drawImage(base, 0, 0);
    tctx.globalCompositeOperation = "destination-in";
    const g = tctx.createRadialGradient(lx, ly, 0, lx, ly, r);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(0.45, "rgba(0,0,0,.55)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    tctx.fillStyle = g;
    tctx.fillRect(0, 0, W, H);
    litX.globalCompositeOperation = isLight() ? "source-over" : "lighter";
    litX.drawImage(tmp, 0, 0);
    litX.globalCompositeOperation = "source-over";
    if (glitching) {
      // slide a band of rows sideways
      const y = glitch.row * ch * DPR, h = glitch.h * ch * DPR, dx = glitch.shift * cw * DPR;
      tctx.globalCompositeOperation = "copy";
      tctx.drawImage(lit, 0, y, W, h, dx, y, W, h);
      litX.clearRect(0, y, W, h);
      litX.drawImage(tmp, 0, y, W, h, 0, y, W, h);
    }
  }

  function updateClarity(dt) {
    let live = false;
    const dec = DECAY * dt;
    for (let i = 0, n = clarity.length; i < n; i++) {
      if (clarity[i] > 0) { clarity[i] = Math.max(0, clarity[i] - dec); live = true; }
    }
    if (pointer.active) {
      const R = coarse ? 13 : 10, Rx = R * (ch / cw), px = pointer.x * cols, py = pointer.y * rows;
      for (let y = Math.max(0, (py - R) | 0); y <= Math.min(rows - 1, (py + R) | 0); y++) {
        for (let x = Math.max(0, (px - Rx) | 0); x <= Math.min(cols - 1, (px + Rx) | 0); x++) {
          const dist = Math.hypot((x - px) / Rx, (y - py) / R);
          if (dist >= 1) continue;
          const i = y * cols + x, f = (1 - dist) * (1 - dist);
          clarity[i] = Math.min(CLARITY_MAX, clarity[i] + f * GAIN * dt + dec);
        }
      }
      live = true;
    }
    return live;
  }

  function composite() {
    ctx.globalCompositeOperation = "copy";
    if (!clarityLive) { ctx.drawImage(lit, 0, 0); ctx.globalCompositeOperation = "source-over"; return; }
    ctx.clearRect(0, 0, W, H);
    const m = maskImg.data, n = cols * rows, S = LEVELS - 1;
    for (let k = 0; k < LEVELS; k++) {
      let any = false;
      for (let i = 0; i < n; i++) {
        const w = 1 - Math.abs(clarity[i] * S - k); // tent weights, sum to 1
        const a = w > 0 ? w : 0;
        m[i * 4 + 3] = a * 255;
        if (a > 0) any = true;
      }
      if (!any) continue;
      mctx.putImageData(maskImg, 0, 0);
      tctx.globalCompositeOperation = "copy";
      tctx.drawImage(layers[k], 0, 0);
      tctx.globalCompositeOperation = "destination-in";
      tctx.imageSmoothingEnabled = true;
      tctx.drawImage(maskC, 0, 0, W, H);
      ctx.globalCompositeOperation = k === 0 ? "source-over" : "lighter";
      ctx.drawImage(tmp, 0, 0);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  const DECODE_MS = reduce ? 0 : 1800;
  let lastDraw = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!heroVisible || !base) { last = now; return; }
    const dt = last ? Math.min(now - last, 64) : 16;
    last = now;

    const p = DECODE_MS ? (now - t0) / DECODE_MS : 2;
    const decoding = p < 1.05;
    clarityLive = updateClarity(dt);
    if (!clarityLive && now - lastDraw < 33 && !decoding) return; // ~30fps ambient
    lastDraw = now;

    if (!reduce && !decoding && now > glitch.next) {
      glitch.row = (Math.random() * rows) | 0;
      glitch.h = 1 + ((Math.random() * 4) | 0);
      glitch.shift = (Math.random() < 0.5 ? -1 : 1) * (1 + ((Math.random() * 4) | 0));
      glitch.until = now + 140;
      glitch.next = now + 2500 + Math.random() * 3000;
    }

    // light: follow the pointer, otherwise drift slowly around the face
    const tx = pointer.active ? pointer.x : 0.5 + 0.22 * Math.sin(now / 2600);
    const ty = pointer.active ? pointer.y : 0.32 + 0.12 * Math.cos(now / 3400);
    const k = reduce ? 1 : pointer.active ? 0.25 : 0.05;
    light.x += (tx - light.x) * k;
    light.y += (ty - light.y) * k;

    if (decoding) { drawBase(p, now); base._final = false; }
    else if (!base._final) { drawBase(2, now); base._final = true; }
    renderLit(now, now < glitch.until);
    composite();
  }

  /* ---------- pointer ---------- */
  let releaseTimer;
  const onMove = (e) => {
    const r = cv.getBoundingClientRect();
    pointer.x = (e.clientX - r.left) / r.width;
    pointer.y = (e.clientY - r.top) / r.height;
    pointer.active = pointer.x >= 0 && pointer.x <= 1 && pointer.y >= 0 && pointer.y <= 1;
    if (e.pointerType !== "mouse") {
      clearTimeout(releaseTimer);
      releaseTimer = setTimeout(() => (pointer.active = false), 900);
    }
  };
  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerdown", onMove);
  cv.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && (pointer.active = false));

  /* ---------- headline scramble (monospace → no layout shift) ---------- */
  const h1 = hero.querySelector("h1[data-scramble]");
  function scramble(el, dur = 950) {
    if (reduce || el._scrambling) return;
    el._scrambling = true;
    const nodes = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) nodes.push(walk.currentNode);
    const finals = el._finals || (el._finals = nodes.map((nd) => nd.nodeValue));
    const total = finals.join("").length;
    let idx = 0;
    const when = finals.map((s) => [...s].map(() => (idx++ / total) * 0.6 + Math.random() * 0.4));
    const start = performance.now();
    (function step(now) {
      const q = (now - start) / dur;
      let done = true;
      nodes.forEach((nd, k) => {
        nd.nodeValue = [...finals[k]]
          .map((c, i) => {
            if (c === " " || c === "," || q >= when[k][i]) return c;
            done = false;
            return NOISE[(Math.random() * NOISE.length) | 0];
          })
          .join("");
      });
      if (!done) requestAnimationFrame(step);
      else el._scrambling = false;
    })(start);
  }
  if (h1) {
    setTimeout(() => scramble(h1), 250);
    if (!coarse) h1.addEventListener("pointerenter", () => scramble(h1, 600));
  }

  /* ---------- boot ---------- */
  let rz;
  addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => { layout(); base && (base._final = true); }, 150);
  });
  new MutationObserver(() => W && buildLevels()).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  Promise.all([
    src.decode ? src.decode().catch(() => {}) : new Promise((r) => (src.onload = r)),
    document.fonts ? document.fonts.ready : Promise.resolve(),
  ]).then(() => {
    t0 = performance.now();
    layout();
    requestAnimationFrame(frame);
  });
})();
