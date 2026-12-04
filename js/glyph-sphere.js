/* ============================================================
   Glyph sphere — a rotating sphere of digits (from the hero v1).
   Not linked yet; parked for a later section.

   Usage:  GlyphSphere(canvasEl, { count, radius, center })
   - canvasEl should be absolutely positioned over its section
   - radius / center are functions returning CSS px, so they can
     follow layout changes
   ============================================================ */
window.GlyphSphere = function GlyphSphere(canvas, opts = {}) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const N = opts.count || (coarse || innerWidth < 768 ? 190 : 360);
  const host = canvas.parentElement;
  const fx = canvas.getContext("2d");
  const G = 48;
  const atlas = document.createElement("canvas");
  const pts = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), th = i * 2.39996323;
    pts.push({ x: Math.cos(th) * r, y, z: Math.sin(th) * r, d: (Math.random() * 10) | 0 });
  }
  const buildAtlas = () => {
    const ink = getComputedStyle(document.documentElement).getPropertyValue("--text").trim() || "#fff";
    atlas.width = G * 10;
    atlas.height = G;
    const a = atlas.getContext("2d");
    a.fillStyle = ink;
    a.font = `500 ${G * 0.78}px "JetBrains Mono", monospace`;
    a.textAlign = "center";
    a.textBaseline = "middle";
    for (let k = 0; k < 10; k++) a.fillText(String(k), k * G + G / 2, G / 2);
  };
  let cx = 0, cy = 0, R = 0, rot = 0, tilt = 0.35, tiltT = 0.35, yaw = 0, yawT = 0, last = 0, visible = true;
  const layout = () => {
    const r = host.getBoundingClientRect();
    canvas.width = r.width * DPR;
    canvas.height = r.height * DPR;
    const c = opts.center ? opts.center() : { x: r.width / 2, y: r.height / 2 };
    cx = c.x * DPR;
    cy = c.y * DPR;
    R = (opts.radius ? opts.radius() : Math.min(r.width, r.height) * 0.4) * DPR;
  };
  const draw = (now) => {
    if (now - last < 33) return;
    const dt = last ? Math.min(now - last, 100) : 16;
    last = now;
    rot += dt * 0.00016;
    tilt += (tiltT - tilt) * 0.06;
    yaw += (yawT - yaw) * 0.06;
    const c1 = Math.cos(rot + yaw), s1 = Math.sin(rot + yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    fx.clearRect(0, 0, canvas.width, canvas.height);
    if (!reduce) for (let k = 0; k < 2; k++) pts[(Math.random() * N) | 0].d = (Math.random() * 10) | 0;
    for (const p of pts) {
      const x1 = p.x * c1 + p.z * s1, z1 = -p.x * s1 + p.z * c1;
      const y2 = p.y * ct - z1 * st, z2 = p.y * st + z1 * ct;
      const s = (z2 + 1.6) / 2.6, size = (5 + s * 15) * DPR;
      fx.globalAlpha = 0.04 + s * s * 0.42;
      fx.drawImage(atlas, p.d * G, 0, G, G, cx + x1 * R - size / 2, cy + y2 * R - size / 2, size, size);
    }
    fx.globalAlpha = 1;
  };
  if (!coarse && !reduce) {
    host.addEventListener("pointermove", (e) => {
      const r = host.getBoundingClientRect();
      tiltT = 0.35 + ((e.clientY - r.top) / r.height - 0.5) * 0.5;
      yawT = ((e.clientX - r.left) / r.width - 0.5) * 0.8;
    });
  }
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(host);
  new MutationObserver(buildAtlas).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  addEventListener("resize", layout);
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    buildAtlas();
    layout();
    if (reduce) return draw(performance.now());
    (function loop(now) {
      if (visible) draw(now);
      requestAnimationFrame(loop);
    })(performance.now());
  });
};
