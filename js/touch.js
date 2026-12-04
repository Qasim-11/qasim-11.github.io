/* ============================================================
   Contact — "The Final Touch"
   The dotted (AI) hand is rebuilt from 834 particles extracted from the
   artwork; the human hand is the original drawing.
   - first view: the human hand fades in, the dots assemble wrist → fingers
   - idle: dots twinkle, the AI hand slowly "breathes" toward the human
     hand, and glyphs flicker across the gap between the fingertips
   - hover (or tap): the AI hand stretches the rest of the way and the
     fingertips touch, with a small burst of glyphs at the contact point
   - the cursor nudges nearby dots aside
   Perf: ~850 sprite draws per frame at 30fps, paused off-screen.
   ============================================================ */
(() => {
  const cv = document.getElementById("touch");
  if (!cv) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  const ctx = cv.getContext("2d");
  const root = document.documentElement;
  const isLight = () =>
    root.dataset.theme === "light" ||
    (!root.dataset.theme && matchMedia("(prefers-color-scheme: light)").matches);
  // dark theme: light dots on the black-background artwork; light theme: ink on paper
  const dotRGB = () => (isLight() ? [24, 24, 27] : [237, 237, 240]);
  const dotColor = () => `rgb(${dotRGB()})`;
  const GLYPHS = "·.-~=+*";
  const MAIL_Y = 0.665; // centre of the empty pocket under the contact point (measured from the artwork)
  const fig = cv.parentElement;
  const mail = fig.querySelector(".touch-mail");
  const mailText = mail && mail.querySelector(".touch-mail-text");
  let mailInside = false; // false when the screen is too narrow and the email sits under the artwork

  const handDark = new Image();
  handDark.src = "assets/img/touch-hand.webp";
  const handLight = new Image(); // ink-on-paper version, outlined with SAM 3
  handLight.src = "assets/img/touch-hand-light.webp";
  let data = null;

  let Wc = 0, Hc = 0, n = 0;
  let tx, ty, rr, bb, sx, sy, ox, oy, delay, phase, weight;
  let ai = [0, 0], human = [0, 0], sprite = null;
  let visible = false, started = false, t0 = 0, raf = 0, last = 0;
  let reach = 0, touching = false;
  const ptr = { x: 0, y: 0, on: false };
  const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

  function build() {
    const r = cv.getBoundingClientRect();
    if (!r.width || !data) return false;
    Wc = r.width;
    Hc = (r.width * data.h) / data.w;
    cv.width = Math.round(Wc * DPR);
    cv.height = Math.round(Hc * DPR);
    const d = data.dots;
    n = d.length;
    tx = new Float32Array(n); ty = new Float32Array(n); rr = new Float32Array(n); bb = new Float32Array(n);
    sx = new Float32Array(n); sy = new Float32Array(n); ox = new Float32Array(n); oy = new Float32Array(n);
    delay = new Float32Array(n); phase = new Float32Array(n); weight = new Float32Array(n);
    ai = [data.ai_tip[0] * Wc, data.ai_tip[1] * Hc];
    human = [data.human_tip[0] * Wc, data.human_tip[1] * Hc];
    // the email hangs straight under the point where the fingertips meet
    fig.style.setProperty("--mx", data.human_tip[0]);
    fig.style.setProperty("--my", MAIL_Y);
    mailInside = !!mail && getComputedStyle(mail).position === "absolute";
    let minX = Infinity;
    for (let k = 0; k < n; k++) minX = Math.min(minX, d[k][0] * Wc);
    for (let k = 0; k < n; k++) {
      tx[k] = d[k][0] * Wc; ty[k] = d[k][1] * Hc;
      rr[k] = Math.max(0.7, d[k][2] * Wc); bb[k] = d[k][3];
      // start as a loose cloud drifting in from the left
      sx[k] = tx[k] - Wc * (0.15 + rand() * 0.35);
      sy[k] = ty[k] + (rand() - 0.5) * Hc * 0.6;
      const u = (tx[k] - minX) / (ai[0] - minX || 1);
      delay[k] = u * 700 + rand() * 350; // wrist first, fingers last
      phase[k] = rand() * Math.PI * 2;
      weight[k] = Math.pow(Math.min(1, Math.max(0, u)), 1.6); // fingers stretch more than the wrist
    }
    // one soft dot sprite, scaled per particle
    const s = 32, c = document.createElement("canvas");
    c.width = c.height = s;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    const c0 = dotColor(), c1 = `rgba(${dotRGB()},0)`;
    g.addColorStop(0, c0); g.addColorStop(0.55, c0); g.addColorStop(1, c1);
    x.fillStyle = g;
    x.fillRect(0, 0, s, s);
    sprite = c;
    return true;
  }

  const easeOut = (p) => 1 - Math.pow(1 - p, 3);

  function draw(now) {
    const el = started ? now - t0 : 1e9;
    const t = now / 1000;
    // reach: breathe a little when idle, go all the way when touching
    const target = touching ? 1 : 0.18 + 0.12 * Math.sin(t * 0.9);
    reach = reduce ? target : reach + (target - reach) * (touching ? 0.09 : 0.05);
    const gapX = human[0] - ai[0] - 3, gapY = human[1] - ai[1];

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, Wc, Hc);

    // human hand
    ctx.globalAlpha = Math.min(1, el / 900) * (0.88 + 0.12 * reach);
    ctx.drawImage(isLight() ? handLight : handDark, 0, 0, Wc, Hc);

    // AI hand
    const R = coarse ? 55 : 42, R2 = R * R;
    for (let k = 0; k < n; k++) {
      const p = (el - 300 - delay[k]) / 1300;
      if (p <= 0) continue;
      let x = tx[k] + gapX * reach * weight[k], y = ty[k] + gapY * reach * weight[k];
      if (p < 1) { const e = easeOut(p); x = sx[k] + (x - sx[k]) * e; y = sy[k] + (y - sy[k]) * e; }
      // cursor push
      let gx = 0, gy = 0;
      if (ptr.on) {
        const dx = x - ptr.x, dy = y - ptr.y, d2 = dx * dx + dy * dy;
        if (d2 < R2 && d2 > 0.01) { const dd = Math.sqrt(d2), f = (1 - dd / R) * 14; gx = (dx / dd) * f; gy = (dy / dd) * f; }
      }
      ox[k] += (gx - ox[k]) * 0.2; oy[k] += (gy - oy[k]) * 0.2;
      const tw = 0.72 + 0.28 * Math.sin(t * 2.2 + phase[k]);
      const edge = Math.min(1, tx[k] / (Wc * 0.08)); // soft fade where the artwork is cut at the left edge
      ctx.globalAlpha = Math.min(1, p * 2) * bb[k] * tw * (0.85 + 0.15 * reach) * edge * edge;
      const s = rr[k] * 2.4;
      ctx.drawImage(sprite, x + ox[k] - s / 2, y + oy[k] - s / 2, s, s);
    }

    // glyphs across the gap / burst at contact
    if (el > 1500) {
      const ax = ai[0] + gapX * reach, ay = ai[1] + gapY * reach;
      ctx.font = `500 ${Math.max(9, Wc * 0.013)}px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = dotColor();
      if (reach < 0.92) {
        const steps = Math.max(2, Math.round(Math.hypot(human[0] - ax, human[1] - ay) / (Wc * 0.012)));
        for (let i = 1; i < steps; i++) {
          const u = i / steps, wave = (Math.sin(u * 9 - t * 6) + 1) / 2;
          ctx.globalAlpha = 0.15 + 0.6 * wave * wave;
          ctx.fillText(GLYPHS[(i + ((t * 8) | 0)) % GLYPHS.length], ax + (human[0] - ax) * u, ay + (human[1] - ay) * u);
        }
      } else {
        for (let i = 0; i < 10; i++) {
          const a = phase[i * 37 % n] + t * 3, d = (Wc * 0.012) * (1 + ((t * 2 + i) % 2));
          ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(t * 5 + i));
          ctx.fillText(GLYPHS[(i + ((t * 10) | 0)) % GLYPHS.length], human[0] + Math.cos(a) * d, human[1] + Math.sin(a) * d);
        }
      }
      // thread: a column of glyphs from the touch point down to the email.
      // faint while idle; when the fingers touch, brightness pulses flow down it.
      if (mailInside) {
        const y0 = human[1] + Wc * 0.022;
        const y1 = MAIL_Y * Hc - Wc * 0.024; // stop just above the email line
        const steps = Math.max(2, Math.round((y1 - y0) / (Wc * 0.012)));
        for (let i = 0; i <= steps; i++) {
          const u = i / steps, wave = (Math.sin(u * 8 - t * 7) + 1) / 2;
          ctx.globalAlpha = (0.08 + 0.55 * reach) * (0.35 + 0.65 * wave);
          ctx.fillText(i % 2 ? ":" : "·", human[0], y0 + (y1 - y0) * u);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- the email "sparks" into place when the fingertips touch ---------- */
  const MAIL = mailText ? mailText.textContent : "";
  let scrambling = false;
  function sparkMail() {
    if (!mailText || reduce || scrambling) return;
    scrambling = true;
    const chars = [...MAIL], mid = (chars.length - 1) / 2, start = performance.now(), dur = 700;
    // characters resolve outward from the centre, where the thread lands
    const when = chars.map((_, i) => (Math.abs(i - mid) / mid) * 0.75 + Math.random() * 0.25);
    (function step(now) {
      const p = (now - start) / dur;
      let done = true;
      mailText.textContent = chars
        .map((c, i) => {
          if (p >= when[i]) return c;
          done = false;
          return GLYPHS[(Math.random() * GLYPHS.length) | 0];
        })
        .join("");
      if (!done) requestAnimationFrame(step);
      else { mailText.textContent = MAIL; scrambling = false; }
    })(start);
  }

  function setTouching(v) {
    if (v === touching) return;
    touching = v;
    fig.classList.toggle("is-touching", v);
    if (v) sparkMail();
    if (reduce && n) draw(performance.now());
  }

  function loop(now) {
    raf = 0;
    if (!visible || !n) return;
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return;
    last = now;
    draw(now);
  }
  const kick = () => { if (!raf && visible) raf = requestAnimationFrame(loop); };

  // interaction — on the whole figure, so moving onto the email keeps the fingers touching
  fig.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") setTouching(true); });
  fig.addEventListener("pointerleave", () => { setTouching(false); ptr.on = false; });
  if (!reduce) {
    fig.addEventListener("pointermove", (e) => {
      const r = cv.getBoundingClientRect();
      ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top;
      ptr.on = e.pointerType === "mouse" && ptr.y >= 0 && ptr.y <= r.height;
    });
  }
  cv.addEventListener("click", () => { if (coarse) setTouching(!touching); });
  // keyboard: focusing the email makes the hands touch too
  if (mail) {
    mail.addEventListener("focus", () => setTouching(true));
    mail.addEventListener("blur", () => setTouching(fig.matches(":hover")));
  }

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && n && !started) { started = !reduce; t0 = performance.now(); }
    // phones: reach and touch on their own once the image is well in view
    if (coarse) setTouching(e.intersectionRatio > 0.7);
    if (reduce && visible && n) draw(performance.now());
    kick();
  }, { threshold: [0, 0.25, 0.7] }).observe(cv);

  let rz;
  addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (build()) { draw(performance.now()); kick(); } }, 150); });
  // theme switch: rebuild the dot sprite in the new ink colour and redraw
  new MutationObserver(() => { if (build()) { draw(performance.now()); kick(); } })
    .observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  Promise.all([
    fetch("assets/img/touch-dots.json").then((r) => r.json()).then((j) => (data = j)),
    ...[handDark, handLight].map((im) => (im.decode ? im.decode().catch(() => {}) : new Promise((r) => (im.onload = r)))),
  ]).then(() => {
    if (!build()) return;
    if (reduce) { started = false; draw(performance.now()); return; }
    if (visible && !started) { started = true; t0 = performance.now(); }
    kick();
  });
})();
