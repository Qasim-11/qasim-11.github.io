/* ============================================================
   ASCII dolphin — swims on its own behind the Experience section.
   Look: dense glyph body (Bourke ramp, like the dolphin sample),
   lit side / shaded belly, drifting caustic light.

   How it works
   - Body = a chain of spine points that "follows the leader" behind
     the head, so turns bend the whole body naturally.
   - Each frame the silhouette is rasterised into a
     tiny canvas where 1 pixel = 1 character cell, lit with a
     gradient, then every covered cell becomes a glyph.
   - The canvas is viewport-sized and position:sticky inside the
     section, so the dolphin stays on screen while text scrolls over.
   Perf: ~200×80 cell raster, glyphs batched by alpha, 30fps cap,
   paused when the section is off screen.
   ============================================================ */
(() => {
  const sec = document.getElementById("experience");
  const cv = document.getElementById("xp-dolphin");
  if (!sec || !cv) return;

  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DPR = Math.min(1.5, window.devicePixelRatio || 1);
  const RAMP = " .'`^,:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";
  const ALPHA_MAX = 0.62; // keep the text on top readable
  const BUCKETS = 10;

  const ctx = cv.getContext("2d");
  const g = document.createElement("canvas");
  const gx = g.getContext("2d", { willReadFrequently: true });

  let ink = "237,237,240";
  const readInk = () => {
    let h = (getComputedStyle(root).getPropertyValue("--text").trim() || "#ededf0").replace("#", "");
    if (h.length === 3) h = h.replace(/./g, "$&$&");
    const n = parseInt(h, 16);
    ink = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  };
  readInk();

  let W = 0, H = 0, cw = 6, ch = 10, cols = 0, rows = 0, font = "";
  let visible = false;

  /* ---------- reading guard ----------
     Every frame we mark which glyph cells sit under text, with a soft
     1-cell edge. Glyphs there are drawn at a fraction of their alpha, so
     the dolphin turns into a faint ghost behind words instead of noise. */
  const TEXT_FADE = 0.88; // 0 = ignore text, 1 = fully hidden under text
  const textEls = [...sec.querySelectorAll(
    ".section-head > *, .xp-when, .xp-body h3, .xp-org, .xp-body p, .xp-sub"
  )];
  let shade = new Float32Array(0);
  function buildShade() {
    shade.fill(0);
    const cr = cv.getBoundingClientRect();
    const stamp = (l, tp, r, b, v) => {
      const x0 = Math.max(0, Math.floor(l / cw)), x1 = Math.min(cols - 1, Math.floor(r / cw));
      const y0 = Math.max(0, Math.floor(tp / ch)), y1 = Math.min(rows - 1, Math.floor(b / ch));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * cols + x;
        if (shade[i] < v) shade[i] = v;
      }
    };
    for (const el of textEls) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < cr.top || r.top > cr.bottom) continue;
      const l = r.left - cr.left, tp = r.top - cr.top, rt = r.right - cr.left, b = r.bottom - cr.top;
      stamp(l - cw, tp - ch, rt + cw, b + ch, 0.55); // soft halo
      stamp(l, tp, rt, b, 1);
    }
  }

  /* ---------- dolphin state ---------- */
  const N = 26;
  let L = 300;
  const spine = Array.from({ length: N }, () => ({ x: 0, y: 0 }));
  let heading = 0, wander = 0, side = -1, targetSide = -1, t = 0;

  function place() {
    L = Math.max(170, Math.min(380, W * 0.3));
    const b = bounds();
    const y = (b.top + b.bottom) / 2;
    heading = 0;
    spine.forEach((p, i) => { p.x = -L * 0.1 - (i * L) / (N - 1); p.y = y; }); // swims in from the left
  }

  function layout() {
    const r = cv.getBoundingClientRect();
    if (!r.width) return;
    W = r.width;
    H = r.height;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    const fs = W < 600 ? 9 : 10;
    cw = fs * 0.6;
    ch = fs;
    font = `500 ${fs}px "JetBrains Mono", monospace`;
    cols = Math.ceil(W / cw);
    rows = Math.ceil(H / ch);
    g.width = cols;
    g.height = rows;
    shade = new Float32Array(cols * rows);
  }

  // (re)spawn just off the left edge, inside the visible band, if the
  // dolphin has ended up far outside it (first view, big scroll jumps)
  function ensureInView() {
    const b = bounds(), h = spine[0];
    const lost = !placed || h.y < b.top - L || h.y > b.bottom + L || h.x < -L * 2 || h.x > W + L * 2;
    if (lost) { place(); placed = true; }
  }
  let placed = false;

  // the part of the canvas that is actually on screen and inside the section
  function bounds() {
    const r = cv.getBoundingClientRect(), s = sec.getBoundingClientRect();
    const nav = (document.getElementById("navbar") || {}).offsetHeight || 0; // fixed navbar covers the top
    const top = Math.max(nav, -r.top + nav, s.top - r.top);
    const bottom = Math.min(H, innerHeight - r.top, s.bottom - r.top);
    return { left: 0, right: W, top, bottom: Math.max(top + 1, bottom) };
  }

  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function update(dt) {
    const head = spine[0], b = bounds();
    const m = L * 0.45; // margin
    // random wander (smoothed noise on the turn rate)
    wander += (Math.random() - 0.5) * 3 * dt;
    wander *= Math.pow(0.35, dt);
    let turn = wander * 1.4;
    // stay inside the visible box: steer toward the centre when near an edge
    const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
    const depth = Math.max(
      (b.left + m - head.x) / m, (head.x - (b.right - m)) / m,
      (b.top + m * 0.6 - head.y) / (m * 0.6), (head.y - (b.bottom - m * 0.6)) / (m * 0.6), 0
    );
    if (depth > 0) turn += wrap(Math.atan2(cy - head.y, cx - head.x) - heading) * Math.min(3, depth * 2.2);
    // dolphins mostly cruise level: damp steep climbs/dives
    const s = Math.sin(heading);
    if (Math.abs(s) > 0.5) turn -= Math.sign(s) * Math.sign(Math.cos(heading)) * (Math.abs(s) - 0.5) * 2.5;
    heading = wrap(heading + turn * dt);

    const speed = L * (0.28 + 0.08 * Math.sin(t * 0.7));
    head.x += Math.cos(heading) * speed * dt;
    head.y += Math.sin(heading) * speed * dt;
    // follow-the-leader chain
    const seg = L / (N - 1);
    for (let i = 1; i < N; i++) {
      const a = spine[i - 1], p = spine[i];
      const dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy) || 1;
      p.x = a.x + (dx / d) * seg;
      p.y = a.y + (dy / d) * seg;
    }
    // dorsal fin should face screen-up. Only switch once the dolphin is clearly
    // heading the other way (dead zone ±~72°), then roll smoothly.
    const c = Math.cos(heading);
    if (c > 0.3) targetSide = -1;
    else if (c < -0.3) targetSide = 1;
    side += (targetSide - side) * Math.min(1, dt * 2.2);
  }

  // half-thickness of the body along the spine (u: 0 = beak tip, 1 = tail)
  function width(u) {
    if (u < 0.06) return 0.012 + (u / 0.06) * 0.016;           // rostrum
    if (u < 0.13) return 0.028 + ((u - 0.06) / 0.07) * 0.05;   // melon
    if (u < 0.32) return 0.078 + ((u - 0.13) / 0.19) * 0.017;  // chest
    if (u < 0.86) return 0.095 - ((u - 0.32) / 0.54) * 0.08;   // taper to peduncle
    return 0.015;
  }

  function shape() {
    const pts = spine.map((p, i) => {
      // tail beat: stronger toward the tail
      const u = i / (N - 1);
      return { x: p.x, y: p.y, u, beat: L * 0.035 * Math.pow(u, 1.6) * Math.sin(t * 6.5 - i * 0.38) };
    });
    // normals ("up" side = dorsal). Use only the SIGN of the roll here so the
    // body keeps its full thickness; the roll itself just folds the fins.
    const sgn = side >= 0 ? 1 : -1;
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)];
      const tx = b.x - a.x, ty = b.y - a.y, d = Math.hypot(tx, ty) || 1;
      p.tx = tx / d; p.ty = ty / d;
      p.nx = (-ty / d) * -sgn; p.ny = (tx / d) * -sgn;
      p.x += p.nx * p.beat; p.y += p.ny * p.beat;
    });
    const top = [], bot = [];
    pts.forEach((p) => {
      const w = width(p.u) * L;
      // near-symmetric profile so the side swap mid-roll is invisible
      top.push([p.x + p.nx * w, p.y + p.ny * w]);
      bot.push([p.x - p.nx * w * 0.94, p.y - p.ny * w * 0.94]);
    });
    const at = (u) => pts[Math.round(u * (N - 1))];
    const off = (p, along, normal) => [p.x + p.tx * along * L + p.nx * normal * L, p.y + p.ty * along * L + p.ny * normal * L];
    const roll = Math.abs(side); // fins shrink while the dolphin rolls over
    const dA = at(0.36), dB = at(0.5);
    const dorsal = [off(dA, 0, 0.085), off(dB, 0.06, 0.16 * roll), off(dB, 0.02, 0.05)];
    const pA = at(0.2);
    const flipper = [off(pA, 0, -0.06), off(pA, 0.1, -0.13 * roll), off(pA, 0.06, -0.04)];
    const tl = pts[N - 1], tp = pts[N - 3];
    const fluke = [off(tp, 0, 0.012), off(tl, 0.07, 0.13), off(tl, 0.02, 0), off(tl, 0.07, -0.13), off(tp, 0, -0.012)];
    return { outline: top.concat(bot.reverse()), fins: [dorsal, flipper, fluke], pts };
  }

  const poly = (c, arr) => {
    c.beginPath();
    c.moveTo(arr[0][0], arr[0][1]);
    for (let i = 1; i < arr.length; i++) c.lineTo(arr[i][0], arr[i][1]);
    c.closePath();
    c.fill();
  };

  function render() {
    const { outline, fins, pts } = shape();
    // 1) rasterise into the cell grid (1px = 1 glyph)
    gx.setTransform(1, 0, 0, 1, 0, 0);
    gx.clearRect(0, 0, cols, rows);
    gx.setTransform(1 / cw, 0, 0, 1 / ch, 0, 0);
    gx.globalCompositeOperation = "source-over";
    gx.fillStyle = "#fff";
    poly(gx, outline);
    fins.forEach((f) => poly(gx, f));
    // 2) lighting: a slowly swinging key light; the far side falls into shadow
    const mid = pts[Math.round(N * 0.3)];
    const la = -2.1 + 0.7 * Math.sin(t * 0.23); // light direction (from upper left, swinging)
    const lx = Math.cos(la), ly = Math.sin(la), R = L * 0.6;
    const grad = gx.createLinearGradient(mid.x + lx * R * 0.3, mid.y + ly * R * 0.3, mid.x - lx * R, mid.y - ly * R);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.78)");
    gx.globalCompositeOperation = "source-atop";
    gx.fillStyle = grad;
    gx.fillRect(mid.x - L * 2, mid.y - L * 2, L * 4, L * 4);

    // 3) cells → glyphs, batched by alpha bucket
    const d = gx.getImageData(0, 0, cols, rows).data;
    buildShade();
    const buckets = Array.from({ length: BUCKETS }, () => []);
    const tick = (t * 8) | 0, nR = RAMP.length - 1;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4, cov = d[i + 3] / 255;
        if (cov < 0.06) continue;
        // drifting underwater caustics
        const caustic = 0.82 + 0.18 * Math.sin(x * 0.31 + t * 1.3) * Math.sin(y * 0.47 - t * 0.9);
        const v = Math.min(1, cov * (d[i] / 255) * caustic * 1.08);
        if (v < 0.04) continue;
        let k = Math.round(v * nR);
        if (((x * 7 + y * 13 + tick) % 9) === 0) k = Math.max(1, Math.min(nR, k + ((x + tick) % 3) - 1)); // shimmer
        // glyph choice keeps the body's shape; only its alpha drops under text
        const a = v * (1 - TEXT_FADE * shade[y * cols + x]);
        if (a < 0.02) continue;
        buckets[Math.min(BUCKETS - 1, (a * BUCKETS) | 0)].push(x, y, k);
      }
    }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.font = font;
    ctx.textBaseline = "top";
    buckets.forEach((b, bi) => {
      if (!b.length) return;
      ctx.fillStyle = `rgba(${ink},${(0.05 + (ALPHA_MAX - 0.05) * ((bi + 0.5) / BUCKETS)).toFixed(3)})`;
      for (let j = 0; j < b.length; j += 3) ctx.fillText(RAMP[b[j + 2]], b[j] * cw, b[j + 1] * ch);
    });
  }

  /* ---------- loop ---------- */
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible || now - last < 33) return;
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0.033;
    last = now;
    t += dt;
    ensureInView();
    update(dt);
    render();
  }

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    last = 0;
    if (visible && W) ensureInView();
  }).observe(sec);
  new MutationObserver(readInk).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  let rz;
  addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(layout, 150);
  });

  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    layout();
    if (reduce) {
      // a single still frame
      place();
      for (let i = 0; i < 90; i++) update(0.033);
      render();
      return;
    }
    requestAnimationFrame(frame);
  });
})();
