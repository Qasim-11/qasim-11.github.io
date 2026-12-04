/* ============================================================
   Education — 3D raymarched ASCII graduation cap (mortarboard)
   - True 3D signed-distance-field geometry: gently cambered
     square mortarboard with crisp two-tone beveled rim & cloth
     twill, sculpted fitted 6-panel hollow skullcap with arched
     brow hem & soft drape folds, raised center button, braided
     tassel cord draping cleanly over the front-right lip,
     clasp bead, ribbed barrel collar, and fluted silky fringe.
   - 85mm studio telephoto perspective + 3-point lighting: raking
     upper-left key light casts a sharp penumbra overhang shadow
     from the mortarboard onto the upper skullcap while wrapping
     smoothly around the curved lower crown, plus button & cord
     contact shadows, 4-tap ambient occlusion in the under-brim
     crease, velvet Fresnel rim light, and satin tassel sheen.
   - 4x4 Bayer-dithered ASCII tonal mapping calibrated separately
     for dark mode (luminous silver on obsidian) and light mode
     (deep charcoal engraving on paper).
   - Interactive: subtle idle poise & tassel breeze; hover tilts
     the cap in 3D, shifts the studio key light, and drives the
     hanging tassel with damped pendulum physics.
   Perf: tight bounding sphere culls empty cells, zero allocations
   in the hot raymarch loop, pre-baked DPR glyph atlas, 30fps cap,
   paused off-screen, static crisp frame for reduced motion.
   ============================================================ */
(() => {
  const cv = document.getElementById("edu-cap-ascii");
  if (!cv) return;

  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  const ctx = cv.getContext("2d");

  // Smooth perceptually-ordered density ramp harmonized with #edu-ascii
  const RAMP = " .,:;-~=+*?%S#8W@";
  const N_RAMP = RAMP.length - 1;

  // 4x4 ordered Bayer matrix in [-0.5, +0.5] for smooth mezzotint ASCII shading
  const BAYER = [
     0,  8,  2, 10,
    12,  4, 14,  6,
     3, 11,  1,  9,
    15,  7, 13,  5,
  ].map((v) => (v + 0.5) / 16 - 0.5);

  const isLight = () =>
    root.dataset.theme === "light" ||
    (!root.dataset.theme && matchMedia("(prefers-color-scheme: light)").matches);
  const readInk = () => getComputedStyle(root).getPropertyValue("--text").trim() || "#ededf0";
  const mk = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

  // Material IDs
  const MAT_BOARD = 1;
  const MAT_BEVEL = 2;
  const MAT_CROWN = 3;
  const MAT_BUTTON = 4;
  const MAT_CORD = 5;
  const MAT_TASSEL = 6;
  const MAT_CHARM = 7;

  // Dynamic tassel spline control points (updated once per frame)
  const CORD_N = 9;
  const cxArr = new Float32Array(CORD_N);
  const cyArr = new Float32Array(CORD_N);
  const czArr = new Float32Array(CORD_N);

  // Tassel hanging frame (updated once per frame)
  let tBaseX = 0, tBaseY = 0, tBaseZ = 0;
  let tDirX = 0, tDirY = -1, tDirZ = 0;
  let tRightX = 1, tRightY = 0, tRightZ = 0;
  let tFwdX = 0, tFwdY = 0, tFwdZ = 1;
  let tSwayVel = 0;

  // Mortarboard constants (stately, taller classic academic mortarboard proportions)
  const BOARD_Y = 0.34;
  const BOARD_HALF = 1.00;
  const BOARD_THICK = 0.062;
  const BOARD_BEVEL = 0.015;

  // Allocation-free scalar helpers
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const smin = (a, b, k) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  };
  const smax = (a, b, k) => -smin(-a, -b, k);

  function sdSegment(px, py, pz, ax, ay, az, bx, by, bz) {
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const denom = bax * bax + bay * bay + baz * baz;
    const h = denom > 1e-8 ? clamp((pax * bax + pay * bay + paz * baz) / denom, 0, 1) : 0;
    const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  // Subtle natural cloth camber on the mortarboard
  function boardCamber(x, z) {
    return -0.018 * (x * x + z * z);
  }

  // Update tassel curve from current pendulum sway angles
  function updateTassel(swX, swZ, velX) {
    tSwayVel = velX;
    // Cord drapes from center button toward the front-right edge at (x = 0.60, z = BOARD_HALF)
    const ex = 0.60;
    const ez = BOARD_HALF;
    const topOff = BOARD_THICK + 0.025;

    // 0..3: graceful natural curve across top of mortarboard
    cxArr[0] = 0.03;             cyArr[0] = BOARD_Y + topOff + 0.008;                                czArr[0] = 0.03;
    cxArr[1] = ex * 0.34 + 0.04; cyArr[1] = BOARD_Y + boardCamber(ex * 0.34, ez * 0.34) + topOff;    czArr[1] = ez * 0.34 - 0.05;
    cxArr[2] = ex * 0.68 + 0.03; cyArr[2] = BOARD_Y + boardCamber(ex * 0.68, ez * 0.68) + topOff;    czArr[2] = ez * 0.68 - 0.03;
    cxArr[3] = ex * 0.97;        cyArr[3] = BOARD_Y + boardCamber(ex * 0.97, ez * 0.97) + topOff;    czArr[3] = ez * 0.97;

    const yEdge = BOARD_Y + boardCamber(ex, ez) + BOARD_THICK;
    // 4: wraps cleanly over the front-right beveled lip
    cxArr[4] = ex + 0.026;       cyArr[4] = yEdge - 0.032;                                           czArr[4] = ez + 0.044;
    // 5: hanging pivot just below lip
    const pivX = ex + 0.048;
    const pivY = yEdge - 0.135;
    const pivZ = ez + 0.068;
    cxArr[5] = pivX; cyArr[5] = pivY; czArr[5] = pivZ;

    // Hanging direction with pendulum swing
    const dx = Math.sin(swX);
    const dz = Math.sin(swZ);
    const dy = -Math.sqrt(Math.max(0.25, 1 - dx * dx - dz * dz));
    const dl = Math.hypot(dx, dy, dz);
    tDirX = dx / dl; tDirY = dy / dl; tDirZ = dz / dl;

    // Orthonormal frame around tassel axis
    let rx = -tDirY, ry = tDirX, rz = 0;
    const rl = Math.hypot(rx, ry, rz) || 1;
    tRightX = rx / rl; tRightY = ry / rl; tRightZ = rz / rl;
    tFwdX = tDirY * tRightZ - tDirZ * tRightY;
    tFwdY = tDirZ * tRightX - tDirX * tRightZ;
    tFwdZ = tDirX * tRightY - tDirY * tRightX;

    // 6..8: longer vertical hanging cord down to collar matching taller crown
    const hangLen = 0.46;
    for (let k = 1; k <= 3; k++) {
      const f = k / 3;
      const lag = f * f * 0.038 * clamp(velX, -1.5, 1.5);
      cxArr[5 + k] = pivX + tDirX * hangLen * f + lag;
      cyArr[5 + k] = pivY + tDirY * hangLen * f;
      czArr[5 + k] = pivZ + tDirZ * hangLen * f;
    }

    tBaseX = cxArr[8];
    tBaseY = cyArr[8];
    tBaseZ = czArr[8];
  }

  // Primary 3D SDF — returns signed distance and sets hitMat when wantMat=true
  let hitMat = 0;
  function mapSDF(px, py, pz, wantMat) {
    // ----------------------------------------------------------
    // 1. Square Mortarboard with gentle camber & crisp beveled lip
    // ----------------------------------------------------------
    const camber = boardCamber(px, pz);
    const by = py - (BOARD_Y + camber);
    const bEx = BOARD_HALF - BOARD_BEVEL - 0.016;
    const bEy = BOARD_THICK - BOARD_BEVEL;
    const qx = Math.abs(px) - bEx;
    const qy = Math.abs(by) - bEy;
    const qz = Math.abs(pz) - bEx;
    const dXZ = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 0.016;
    const dBoard = Math.hypot(Math.max(dXZ, 0), Math.max(qy, 0)) + Math.min(Math.max(dXZ, qy), 0) - BOARD_BEVEL;

    let dMin = dBoard;
    let mat = MAT_BOARD;
    if (wantMat && dXZ > -0.040 && Math.abs(by) < BOARD_THICK + 0.020) {
      mat = MAT_BEVEL;
    }

    // ----------------------------------------------------------
    // 2. Sculpted Fitted Skullcap / Crown (smooth continuous velvet curve)
    // ----------------------------------------------------------
    const u = (-px + pz) * 0.70710678;
    const v = (px + pz) * 0.70710678;
    const eu = u / 1.04;
    const ev = v / 0.97;
    const rHoriz = Math.hypot(eu, ev);
    const ang = Math.atan2(ev, eu);

    const yNorm = clamp((0.31 - py) / 1.12, 0, 1);
    let rTarget = 0.61 + 0.092 * Math.sin(yNorm * 2.05) - 0.018 * yNorm * yNorm;
    // Gentle tailored 6-panel seams + subtle organic cloth drape (smooth, never streaky)
    const drape = 0.0055 * Math.cos(6 * ang) + 0.009 * Math.sin(3 * ang + py * 2.2);
    // Tall, stately arched brow contour along the lower rim
    const sAng = Math.sin(ang);
    const yRim = -0.78 - 0.045 * Math.cos(ang) + 0.068 * sAng * sAng;
    // Refined stitched headband lip along the bottom edge
    const hemBand = Math.exp(-Math.pow((py - (yRim + 0.062)) / 0.036, 2)) * 0.011;
    rTarget += drape + hemBand;

    const dOuter = (rHoriz - rTarget) * 0.94;
    const dShell = Math.abs(dOuter + 0.034) - 0.034; // hollow interior cavity
    const dTopCut = py - 0.33;
    const dBotCut = yRim - py;
    let dCrown = smax(dShell, dTopCut, 0.018);
    dCrown = smax(dCrown, dBotCut, 0.024);

    const dBoardCrown = smin(dBoard, dCrown, 0.020);
    if (dCrown < dMin) {
      mat = MAT_CROWN;
    }
    dMin = dBoardCrown;

    // ----------------------------------------------------------
    // 3. Raised Cloth-Covered Center Button
    // ----------------------------------------------------------
    const btnY = py - (BOARD_Y + BOARD_THICK + 0.016);
    const bdx = px / 0.125, bdy = btnY / 0.062, bdz = pz / 0.125;
    const dBtn = (Math.sqrt(bdx * bdx + bdy * bdy + bdz * bdz) - 1.0) * 0.060;
    if (dBtn < dMin) {
      dMin = dBtn;
      mat = MAT_BUTTON;
    }

    // ----------------------------------------------------------
    // 4. Braided Tassel Cord (crisp bold cord across board & over lip)
    // ----------------------------------------------------------
    if (px > -0.18 && pz > -0.18 && py > tBaseY - 0.18 && py < BOARD_Y + 0.26) {
      let dCord = 1e6;
      for (let i = 0; i < CORD_N - 1; i++) {
        const ds = sdSegment(
          px, py, pz,
          cxArr[i], cyArr[i], czArr[i],
          cxArr[i + 1], cyArr[i + 1], czArr[i + 1]
        );
        if (ds < dCord) dCord = ds;
      }
      const braid = 0.0042 * Math.sin((px + py + pz) * 48);
      dCord -= (0.034 + braid);
      if (dCord < dMin) {
        dMin = dCord;
        mat = MAT_CORD;
      }
    }

    // ----------------------------------------------------------
    // 5. Tassel Clasp Bead, Ribbed Barrel Collar, & Fluted Silky Fringe
    // ----------------------------------------------------------
    const rx = px - tBaseX, ry = py - tBaseY, rz = pz - tBaseZ;
    if (rx * rx + ry * ry + rz * rz < 1.08) {
      const h = rx * tDirX + ry * tDirY + rz * tDirZ;
      const lx = rx * tRightX + ry * tRightY + rz * tRightZ;
      const lz = rx * tFwdX + ry * tFwdY + rz * tFwdZ;
      const bend = h > 0.12 ? (h - 0.12) * (h - 0.12) * 0.16 * clamp(tSwayVel, -1.8, 1.8) : 0;
      const blx = lx - bend;
      const tr = Math.hypot(blx, lz);
      const tang = Math.atan2(lz, blx);

      // 5a. Small bright metallic clasp bead above collar
      const dBead = Math.hypot(blx, h + 0.028, lz) - 0.048;
      if (dBead < dMin) {
        dMin = dBead;
        mat = MAT_CHARM;
      }

      // 5b. Ribbed wrapped barrel collar (h in [0.0, 0.14])
      const hc = h - 0.070;
      const collarRib = 0.006 * Math.sin(h * 105);
      const collarR = 0.074 + 0.008 * Math.cos(hc * 20) + collarRib;
      const dCollar = Math.hypot(Math.max(tr - collarR, 0), Math.max(Math.abs(hc) - 0.064, 0))
        + Math.min(Math.max(tr - collarR, Math.abs(hc) - 0.064), 0) - 0.009;
      if (dCollar < dMin) {
        dMin = dCollar;
        mat = MAT_CORD;
      }

      // 5c. Fluted silky tassel fringe (h in [0.13, 0.70])
      const fLen = 0.56;
      const hf = clamp((h - 0.13) / fLen, 0, 1);
      const baseR = 0.064 + 0.098 * Math.pow(hf, 0.72) + 0.016 * Math.sin(hf * Math.PI);
      const flutes = (0.020 * Math.cos(9 * tang + hf * 0.8) + 0.009 * Math.sin(15 * tang - hf * 0.4)) * smoothstep(0.0, 0.22, hf);
      const tipJitter = 0.036 * Math.sin(7 * tang) + 0.020 * Math.cos(13 * tang + 1.0);
      const hEnd = 0.13 + fLen + tipJitter;
      const hMid = (0.13 + hEnd) * 0.5;
      const hHalf = (hEnd - 0.13) * 0.5;
      const dh = Math.abs(h - hMid) - hHalf;
      const dr = tr - (baseR + flutes);
      const dFringe = (Math.hypot(Math.max(dr, 0), Math.max(dh, 0)) + Math.min(Math.max(dr, dh), 0)) * 0.76;
      if (dFringe < dMin) {
        dMin = dFringe;
        mat = MAT_TASSEL;
      }
    }

    if (wantMat) hitMat = mat;
    return dMin;
  }

  // 4-tap tetrahedron surface normal
  let nx = 0, ny = 1, nz = 0;
  function calcNormal(px, py, pz) {
    const e = 0.0028;
    const d1 = mapSDF(px + e, py - e, pz - e, false);
    const d2 = mapSDF(px - e, py - e, pz + e, false);
    const d3 = mapSDF(px - e, py + e, pz - e, false);
    const d4 = mapSDF(px + e, py + e, pz + e, false);
    let x = d1 - d2 - d3 + d4;
    let y = -d1 - d2 + d3 + d4;
    let z = -d1 + d2 - d3 + d4;
    const inv = 1 / (Math.hypot(x, y, z) || 1);
    nx = x * inv; ny = y * inv; nz = z * inv;
  }

  // Soft raymarched penumbra shadow (delivers realistic overhang shadow from board onto skullcap!)
  function softShadow(ox, oy, oz, lx, ly, lz, tMin, tMax, k) {
    let res = 1.0;
    let t = tMin;
    for (let i = 0; i < 20; i++) {
      const h = mapSDF(ox + lx * t, oy + ly * t, oz + lz * t, false);
      if (h < 0.0014) return 0.0;
      const s = (k * h) / t;
      if (s < res) res = s;
      t += clamp(h * 0.78, 0.018, 0.16);
      if (t > tMax) break;
    }
    return clamp(res, 0.0, 1.0);
  }

  // 4-tap SDF Ambient Occlusion (carves velvety dark crease beneath mortarboard brim)
  function calcAO(px, py, pz, vx, vy, vz) {
    let occ = 0.0;
    let sca = 1.0;
    for (let i = 1; i <= 4; i++) {
      const h = 0.025 + 0.075 * i;
      const d = mapSDF(px + vx * h, py + vy * h, pz + vz * h, false);
      occ += (h - d) * sca;
      sca *= 0.62;
    }
    return clamp(1.0 - 2.35 * occ, 0.12, 1.0);
  }

  // Canvas & atlas state
  let W = 0, H = 0, cols = 0, rows = 0, cw = 3.0, ch = 5.0;
  let atlas = null, gw = 0, gh = 0;
  let visible = false, started = false, t0 = 0, last = 0, raf = 0;

  // Interactive camera / light / pendulum state (85mm portrait telephoto studio framing)
  const ptr = { x: 0.5, y: 0.5, on: false, prevX: 0.5, prevY: 0.5 };
  let yaw = 0.76;      // ~43.5° iconic crisp diamond 3/4 view
  let pitch = 0.39;    // ~22.3° taller diamond view + bold stately skullcap underneath
  let roll = 0.0;      // level horizon so back peak rises symmetrically above left & right wings
  let lightAz = -0.80; // upper-left-front studio key light
  let lightEl = 0.36;  // raking key light -> sharp overhang shadow on upper crown + smooth lit lower crown
  let swX = 0, swVelX = 0;
  let swZ = 0, swVelZ = 0;

  function buildAtlas() {
    const color = readInk();
    gw = Math.ceil(cw * DPR);
    gh = Math.ceil(ch * DPR);
    atlas = mk(gw * RAMP.length, gh);
    const ax = atlas.getContext("2d");
    ax.fillStyle = color;
    ax.font = `500 ${ch * DPR}px "JetBrains Mono", monospace`;
    ax.textAlign = "center";
    ax.textBaseline = "middle";
    for (let i = 0; i < RAMP.length; i++) {
      ax.fillText(RAMP[i], i * gw + gw * 0.5, gh * 0.52);
    }
  }

  function layout() {
    const r = cv.getBoundingClientRect();
    if (!r.width) return false;
    // Crisp glyph grid (~102 cols × ~49 rows on desktop) harmonized with #edu-ascii
    const fs = r.width < 270 ? 5.0 : 5.5;
    cw = fs * 0.6;
    ch = fs;
    cols = Math.max(50, Math.floor(r.width / cw));
    rows = Math.max(38, Math.floor((r.width * 0.80) / ch));
    W = Math.round(cols * cw * DPR);
    H = Math.round(rows * ch * DPR);
    cv.width = W;
    cv.height = H;
    cv.style.height = rows * ch + "px";
    buildAtlas();
    return true;
  }

  function render(now, dt) {
    if (!atlas || !cols) return;
    const sec = now * 0.001;
    const lightTheme = isLight();

    // Smooth interactive targets
    const targetYaw = 0.76 + (ptr.on ? (ptr.x - 0.5) * 0.44 : Math.sin(sec * 0.52) * 0.065);
    const targetPitch = 0.39 + (ptr.on ? (0.5 - ptr.y) * 0.24 : Math.cos(sec * 0.41) * 0.025);
    const targetRoll = (ptr.on ? (ptr.x - 0.5) * 0.045 : Math.sin(sec * 0.35) * 0.012);
    const targetLAz = -0.80 + (ptr.on ? (ptr.x - 0.5) * 0.90 : Math.sin(sec * 0.40) * 0.20);
    const targetLEl = 0.36 + (ptr.on ? (0.5 - ptr.y) * 0.26 : Math.cos(sec * 0.33) * 0.05);

    const kFollow = reduce ? 1 : ptr.on ? 0.14 : 0.06;
    yaw += (targetYaw - yaw) * kFollow;
    pitch += (targetPitch - pitch) * kFollow;
    roll += (targetRoll - roll) * kFollow;
    lightAz += (targetLAz - lightAz) * kFollow;
    lightEl += (targetLEl - lightEl) * kFollow;

    // Damped pendulum physics for tassel sway
    const dtSec = Math.min(dt * 0.001, 0.05);
    if (!reduce) {
      const breezeX = Math.sin(sec * 1.42) * 0.042 + Math.sin(sec * 2.3) * 0.015;
      const breezeZ = Math.cos(sec * 1.12) * 0.022;
      const accX = -15.5 * (swX - breezeX) - 2.6 * swVelX;
      const accZ = -15.5 * (swZ - breezeZ) - 2.8 * swVelZ;
      swVelX += accX * dtSec;
      swVelZ += accZ * dtSec;
      swX = clamp(swX + swVelX * dtSec, -0.40, 0.40);
      swZ = clamp(swZ + swVelZ * dtSec, -0.30, 0.30);
    } else {
      swX = 0.024;
      swZ = 0.01;
      swVelX = 0;
    }

    updateTassel(swX, swZ, swVelX);

    // 85mm studio telephoto camera basis in cap-local coordinates
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);

    const camDist = 5.40;
    const lookX = 0.02, lookY = -0.17, lookZ = 0.02;
    const camX = lookX - Math.sin(yaw) * cp * camDist;
    const camY = lookY + sp * camDist;
    const camZ = lookZ + Math.cos(yaw) * cp * camDist;

    let fdx = lookX - camX, fdy = lookY - camY, fdz = lookZ - camZ;
    const fl = Math.hypot(fdx, fdy, fdz);
    fdx /= fl; fdy /= fl; fdz /= fl;

    let rdx = -fdz, rdy = 0, rdz = fdx;
    const rl = Math.hypot(rdx, rdy, rdz);
    rdx /= rl; rdy /= rl; rdz /= rl;

    const udx = rdy * fdz - rdz * fdy;
    const udy = rdz * fdx - rdx * fdz;
    const udz = rdx * fdy - rdy * fdx;

    const rrX = rdx * cr - udx * sr, rrY = rdy * cr - udy * sr, rrZ = rdz * cr - udz * sr;
    const uuX = rdx * sr + udx * cr, uuY = rdy * sr + udy * cr, uuZ = rdz * sr + udz * cr;

    // 3-Point Studio Lighting in cap-local space (anchored relative to viewer)
    const kwX = Math.sin(lightAz) * Math.cos(lightEl);
    const kwY = Math.sin(lightEl);
    const kwZ = Math.cos(lightAz) * Math.cos(lightEl);
    let l1x = rrX * kwX + uuX * kwY - fdx * kwZ;
    let l1y = rrY * kwX + uuY * kwY - fdy * kwZ;
    let l1z = rrZ * kwX + uuZ * kwY - fdz * kwZ;
    const l1n = 1 / (Math.hypot(l1x, l1y, l1z) || 1);
    l1x *= l1n; l1y *= l1n; l1z *= l1n;

    // Soft side-front fill from right-front -> sculpts shadow side of crown & silk tassel
    let l2x = rrX * 0.78 + uuX * 0.14 - fdx * 0.60;
    let l2y = rrY * 0.78 + uuY * 0.14 - fdy * 0.60;
    let l2z = rrZ * 0.78 + uuZ * 0.14 - fdz * 0.60;
    const l2n = 1 / (Math.hypot(l2x, l2y, l2z) || 1);
    l2x *= l2n; l2y *= l2n; l2z *= l2n;

    // Crisp studio rim light from upper-right-back
    let l3x = rrX * 0.68 + uuX * 0.50 + fdx * 0.54;
    let l3y = rrY * 0.68 + uuY * 0.50 + fdy * 0.54;
    let l3z = rrZ * 0.68 + uuZ * 0.50 + fdz * 0.54;
    const l3n = 1 / (Math.hypot(l3x, l3y, l3z) || 1);
    l3x *= l3n; l3y *= l3n; l3z *= l3n;

    // Intro scanline reveal
    const intro = reduce || !started ? 1 : Math.min(1, (now - t0) / 1050);
    const maxRow = Math.ceil(rows * intro);

    ctx.clearRect(0, 0, W, H);

    const aspect = (cols * cw) / (rows * ch);
    const fovScale = 0.245; // crisp editorial framing filling ~86% of width & height cleanly
    const bobY = reduce ? 0 : Math.sin(sec * 1.05) * 0.016;

    for (let y = 0; y < maxRow; y++) {
      const syNDC = 1.0 - ((y + 0.5) / rows) * 2.0;
      const pyGrid = Math.round(y * ch * DPR);
      const byRow = (y & 3) << 2;

      for (let x = 0; x < cols; x++) {
        const sxNDC = (((x + 0.5) / cols) * 2.0 - 1.0) * aspect;

        let rX = fdx + (rrX * sxNDC + uuX * syNDC) * fovScale;
        let rY = fdy + (rrY * sxNDC + uuY * syNDC) * fovScale;
        let rZ = fdz + (rrZ * sxNDC + uuZ * syNDC) * fovScale;
        const rInv = 1 / Math.hypot(rX, rY, rZ);
        rX *= rInv; rY *= rInv; rZ *= rInv;

        const roX = camX;
        const roY = camY - bobY;
        const roZ = camZ;

        // Tight bounding sphere around entire cap + taller crown + long tassel (R = 2.40)
        const ocX = roX - 0.10, ocY = roY + 0.18, ocZ = roZ - 0.10;
        const bDot = ocX * rX + ocY * rY + ocZ * rZ;
        const cVal = ocX * ocX + ocY * ocY + ocZ * ocZ - 2.40 * 2.40;
        const disc = bDot * bDot - cVal;
        if (disc < 0) continue;

        const sq = Math.sqrt(disc);
        let t = Math.max(0.2, -bDot - sq);
        const tEnd = -bDot + sq;

        let hit = false;
        let hx = 0, hy = 0, hz = 0;

        for (let step = 0; step < 48; step++) {
          hx = roX + rX * t;
          hy = roY + rY * t;
          hz = roZ + rZ * t;
          const d = mapSDF(hx, hy, hz, false);
          if (d < 0.0020) {
            hit = true;
            break;
          }
          t += d * 0.72;
          if (t > tEnd) break;
        }
        if (!hit) continue;

        mapSDF(hx, hy, hz, true);
        calcNormal(hx, hy, hz);

        // Micro-fabric normal texture
        if (hitMat === MAT_BOARD) {
          const tw = Math.sin((hx + hz) * 44) * 0.022 + Math.sin((hx - hz) * 44) * 0.014;
          nx += tw; nz -= tw * 0.65;
          const nl = 1 / Math.hypot(nx, ny, nz);
          nx *= nl; ny *= nl; nz *= nl;
        } else if (hitMat === MAT_CROWN) {
          const ang = Math.atan2(hx + hz, -hx + hz);
          const fold = Math.cos(6 * ang) * 0.016;
          nx += fold * 0.35; nz += fold * 0.35;
          const nl = 1 / Math.hypot(nx, ny, nz);
          nx *= nl; ny *= nl; nz *= nl;
        }

        const vx = -rX, vy = -rY, vz = -rZ;
        const ndv = Math.max(0, nx * vx + ny * vy + nz * vz);

        // Raymarched soft penumbra shadow from key light
        let sh = softShadow(hx + nx * 0.014, hy + ny * 0.014, hz + nz * 0.014, l1x, l1y, l1z, 0.025, 2.8, 5.8);
        // 4-tap ambient occlusion in tight crevices
        const ao = calcAO(hx, hy, hz, nx, ny, nz);

        // Wrap-softened diffuse on curved velvet cloth for silky tonal roll-off across the crown
        const rawNdl1 = nx * l1x + ny * l1y + nz * l1z;
        const ndl1 = Math.max(0, rawNdl1);
        const wrap1 = clamp((rawNdl1 + 0.32) / 1.32, 0, 1);
        const ndl2 = Math.max(0, nx * l2x + ny * l2y + nz * l2z);
        const ndl3 = Math.max(0, nx * l3x + ny * l3y + nz * l3z);

        // Softbox studio light falloff across the flat mortarboard diamond
        const boardGrad = clamp(0.56 + (-hx * 0.34 - hz * 0.24), 0.16, 1.04);

        let albedo = 0.60;
        let specStr = 0.26;
        let specPow = 20;
        let fresnelStr = 0.24;
        let fillMult = 0.22;
        let diff = ndl1;

        if (hitMat === MAT_BOARD) {
          albedo = 0.56 * boardGrad;
          specStr = 0.30;
          specPow = 16;
          fresnelStr = 0.16;
          diff = ndl1;
        } else if (hitMat === MAT_BEVEL) {
          albedo = 0.78 * (0.44 + 0.62 * boardGrad);
          specStr = 0.48;
          specPow = 26;
          fresnelStr = 0.28;
          diff = ndl1;
        } else if (hitMat === MAT_CROWN) {
          albedo = 0.72;
          specStr = 0.22;
          specPow = 14;
          fresnelStr = 0.38;
          fillMult = 0.22;
          diff = ndl1 * 0.68 + wrap1 * 0.32;
        } else if (hitMat === MAT_BUTTON) {
          albedo = 0.88;
          specStr = 0.60;
          specPow = 32;
          fresnelStr = 0.26;
        } else if (hitMat === MAT_CORD) {
          // Cylindrical 3D sheen: crisp highlight ridge + distinct shaded lower side of rope
          albedo = 0.84;
          specStr = 0.54;
          specPow = 30;
          fresnelStr = 0.30;
          fillMult = 0.36;
          sh = Math.max(sh, 0.28);
        } else if (hitMat === MAT_TASSEL) {
          const hT = (hx - tBaseX) * tDirX + (hy - tBaseY) * tDirY + (hz - tBaseZ) * tDirZ;
          const silkBand = Math.exp(-Math.pow((hT - 0.34) / 0.14, 2)) * 0.26;
          albedo = 0.88 + silkBand;
          specStr = 0.60;
          specPow = 28;
          fresnelStr = 0.36;
          fillMult = 0.50;
          sh = Math.max(sh, 0.46);
        } else if (hitMat === MAT_CHARM) {
          albedo = 0.98;
          specStr = 0.84;
          specPow = 54;
          fresnelStr = 0.40;
          fillMult = 0.54;
          sh = Math.max(sh, 0.55);
        }

        // Blinn-Phong specular highlights
        let h1x = l1x + vx, h1y = l1y + vy, h1z = l1z + vz;
        const h1l = 1 / (Math.hypot(h1x, h1y, h1z) || 1);
        const spec1 = Math.pow(Math.max(0, nx * h1x * h1l + ny * h1y * h1l + nz * h1z * h1l), specPow) * specStr * sh;

        let h2x = l2x + vx, h2y = l2y + vy, h2z = l2z + vz;
        const h2l = 1 / (Math.hypot(h2x, h2y, h2z) || 1);
        const spec2 = Math.pow(Math.max(0, nx * h2x * h2l + ny * h2y * h2l + nz * h2z * h2l), specPow * 0.8) * specStr * 0.44 * fillMult;

        // Grazing Fresnel rim light
        const fres = Math.pow(1 - ndv, 2.4);
        const rim = (0.28 + 0.72 * ndl3) * fres * (fresnelStr + 0.36) * (0.45 + 0.55 * ao);

        // Hemisphere ambient
        const amb = (0.10 + 0.08 * (ny * 0.5 + 0.5)) * ao;

        // Combined luminance [0..1]
        let lum = albedo * (amb + 1.08 * diff * sh + fillMult * ndl2 * (0.42 + 0.58 * ao)) + spec1 + spec2 + rim;
        lum = clamp(lum, 0, 1);

        // Subtle mezzotint Bayer dither for silky continuous ASCII gradients
        const dither = BAYER[byRow + (x & 3)] * (0.68 / N_RAMP);

        let v, alpha;
        if (lightTheme) {
          // Light mode: crisp charcoal-on-paper engraving harmonized with #edu-ascii above
          const inv = 1.0 - lum;
          const edgeTint = fres > 0.48 ? (fres - 0.48) * 0.58 : 0;
          const floor = hitMat === MAT_BEVEL ? 0.22 : 0.16;
          v = clamp(floor + (1 - floor) * Math.pow(inv, 0.82) + edgeTint + dither, 0.10, 1.0);
          alpha = clamp(0.30 + 0.70 * Math.pow(v, 0.76), 0.28, 1.0);
        } else {
          // Dark mode: crisp luminous silver sculpture on obsidian
          v = clamp(0.12 + 0.88 * Math.pow(lum, 0.94) + dither, 0.08, 1.0);
          alpha = clamp(0.18 + 0.82 * Math.pow(v, 1.05), 0.16, 1.0);
        }

        const k = Math.max(1, Math.min(N_RAMP, Math.round(v * N_RAMP)));
        ctx.globalAlpha = alpha;
        ctx.drawImage(atlas, k * gw, 0, gw, gh, Math.round(x * cw * DPR), pyGrid, gw, gh);
      }
    }

    if (intro < 1) {
      ctx.fillStyle = readInk();
      ctx.globalAlpha = 0.42;
      ctx.fillRect(0, Math.round(maxRow * ch * DPR) - DPR, W, DPR);
    }
    ctx.globalAlpha = 1;
  }

  function loop(now) {
    raf = 0;
    if (!visible || !atlas) return;
    raf = requestAnimationFrame(loop);
    if (now - last < 33) return;
    const dt = last ? Math.min(now - last, 64) : 33;
    last = now;
    render(now, dt);
  }
  const kick = () => {
    if (!raf && visible && !reduce) raf = requestAnimationFrame(loop);
  };

  // Interactive pointer tracking + tassel swing impulse
  let rel;
  const onMove = (e) => {
    const r = cv.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top) / r.height;
    if (ptr.on) {
      const vx = nx - ptr.prevX;
      const vy = ny - ptr.prevY;
      swVelX = clamp(swVelX - vx * 5.4, -3.2, 3.2);
      swVelZ = clamp(swVelZ - vy * 3.0, -2.2, 2.2);
    }
    ptr.prevX = ptr.x = nx;
    ptr.prevY = ptr.y = ny;
    ptr.on = nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1;
    if (e.pointerType !== "mouse") {
      clearTimeout(rel);
      rel = setTimeout(() => (ptr.on = false), 900);
    }
  };
  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerdown", onMove);
  cv.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse") ptr.on = false;
  });

  new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting;
      if (visible && atlas && !started && !reduce) {
        started = true;
        t0 = performance.now();
      }
      if (visible && reduce && atlas) render(performance.now(), 33);
      kick();
    },
    { threshold: 0.15 }
  ).observe(cv);

  const rebuild = () => {
    if (layout()) {
      render(performance.now(), 33);
      kick();
    }
  };
  new MutationObserver(rebuild).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  let rz, lastW = 0;
  addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      const w = cv.getBoundingClientRect().width;
      if (w && w !== lastW) {
        lastW = w;
        rebuild();
      }
    }, 150);
  });

  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    if (!layout()) return;
    lastW = cv.getBoundingClientRect().width;
    if (visible && !started && !reduce) {
      started = true;
      t0 = performance.now();
    }
    render(performance.now(), 33);
    kick();
  });
})();
