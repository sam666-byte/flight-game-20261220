'use strict';
/* Skybound Rings — an original offline canvas flight game.
   Fly through every glowing ring in order, then land on the runway. */
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 720;
const params = new URLSearchParams(location.search);
const shot = params.get('shot') || '';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }
function seeded(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

/* World: x east, z north (metres-ish), y altitude in feet for HUD. */
const RINGS = [
  { x: 0,    z: 900,  alt: 950,  r: 95 },
  { x: -260, z: 1750, alt: 1150, r: 90 },
  { x: 240,  z: 2600, alt: 1350, r: 88 },
  { x: 620,  z: 3450, alt: 1100, r: 85 },
  { x: 180,  z: 4350, alt: 1500, r: 84 },
  { x: -420, z: 5200, alt: 1250, r: 82 },
  { x: -120, z: 6100, alt: 1050, r: 80 },
  { x: 120,  z: 7000, alt: 900,  r: 80 },
];
const RUNWAY = { x: 120, z: 8100, len: 1500, wid: 90, heading: 0 };

const S = {
  mode: 'menu',           // menu | fly | pause | over | win
  t: 0, last: 0,
  x: 0, z: -600, alt: 820,
  heading: 0,             // radians, 0 = north
  pitch: 0, roll: 0,      // -1..1 visual/control
  speed: 118,             // knots
  throttle: 0.62,
  fuel: 100, score: 0,
  ring: 0, msg: '', msgT: 0,
  keys: {}, mouseX: 0.5, mouseY: 0.5, mouseOn: false,
  muted: false, shake: 0, trail: [],
};

function resetFlight() {
  S.x = 0; S.z = -600; S.alt = 820; S.heading = 0;
  S.pitch = 0; S.roll = 0; S.speed = 118; S.throttle = 0.62;
  S.fuel = 100; S.score = 0; S.ring = 0; S.msg = ''; S.msgT = 0;
  S.trail = []; S.shake = 0;
}

/* Screenshot poses: a good-looking scene with no input needed. */
function applyShot() {
  if (!shot) return;
  resetFlight();
  if (shot === 'menu') { S.mode = 'menu'; S.z = 150; S.alt = 900; S.roll = -0.18; }
  else if (shot === 'cockpit') {
    S.mode = 'fly'; S.x = -90; S.z = 1180; S.alt = 1080; S.heading = -0.24;
    S.roll = -0.42; S.pitch = 0.12; S.speed = 136; S.throttle = 0.74; S.ring = 1; S.score = 1000;
    S.msg = 'RING 2 — FOLLOW THE GOLD ARROW'; S.msgT = 99;
  } else if (shot === 'rings') {
    S.mode = 'fly'; S.x = 30; S.z = 2050; S.alt = 1280; S.heading = 0.16;
    S.roll = 0.30; S.pitch = 0.05; S.speed = 142; S.throttle = 0.78; S.ring = 2; S.score = 2000;
    S.msg = 'RING CLEARED  +1000'; S.msgT = 99;
  } else { /* chase — the cover pose */
    S.mode = 'fly'; S.x = -40; S.z = 260; S.alt = 930; S.heading = 0.05;
    S.roll = -0.22; S.pitch = 0.08; S.speed = 128; S.throttle = 0.7; S.ring = 0; S.score = 0;
    S.msg = 'FLY THROUGH THE GOLD RING'; S.msgT = 99;
  }
}

/* ---------- WebAudio: engine hum + ring chime (starts on first input) ---------- */
let AC = null, engineOsc = null, engineGain = null;
function audioStart() {
  if (AC || shot) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth';
    const filt = AC.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 420;
    engineGain = AC.createGain(); engineGain.gain.value = 0.0;
    engineOsc.connect(filt); filt.connect(engineGain); engineGain.connect(AC.destination);
    engineOsc.start();
  } catch (e) { AC = null; }
}
function chime(good) {
  if (!AC || S.muted) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = 'sine'; o.frequency.value = good ? 880 : 196;
  g.gain.setValueAtTime(0.14, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + 0.55);
  o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + 0.6);
  if (good) setTimeout(() => { if (AC && !S.muted) { o.frequency.value = 1320; } }, 10);
}

/* ---------- Input ---------- */
addEventListener('keydown', e => {
  audioStart();
  const k = e.key.toLowerCase();
  S.keys[k] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === 'm') S.muted = !S.muted;
  if (k === 'p' || k === 'escape') {
    if (S.mode === 'fly') S.mode = 'pause';
    else if (S.mode === 'pause') S.mode = 'fly';
  }
  if ((k === 'enter' || k === ' ') && (S.mode === 'menu' || S.mode === 'over' || S.mode === 'win')) {
    resetFlight(); S.mode = 'fly';
    S.msg = 'FLY THROUGH THE GOLD RING'; S.msgT = 4;
  }
  if (k === '+' || k === '=') S.throttle = clamp(S.throttle + 0.06, 0, 1);
  if (k === '-' || k === '_') S.throttle = clamp(S.throttle - 0.06, 0, 1);
});
addEventListener('keyup', e => { S.keys[e.key.toLowerCase()] = false; });
cv.addEventListener('mousemove', e => {
  const r = cv.getBoundingClientRect();
  S.mouseX = (e.clientX - r.left) / r.width;
  S.mouseY = (e.clientY - r.top) / r.height;
  S.mouseOn = true;
});
cv.addEventListener('click', () => {
  audioStart();
  if (S.mode === 'menu' || S.mode === 'over' || S.mode === 'win') {
    resetFlight(); S.mode = 'fly'; S.msg = 'FLY THROUGH THE GOLD RING'; S.msgT = 4;
  } else if (S.mode === 'pause') S.mode = 'fly';
});

/* ---------- Simulation ---------- */
function update(dt) {
  S.t += dt;
  if (S.msgT > 0 && S.msgT < 90) S.msgT -= dt;
  if (S.mode !== 'fly') { updateEngineSound(); return; }

  const k = S.keys;
  let pitchIn = 0, rollIn = 0;
  if (k['arrowup'] || k['w']) pitchIn -= 1;      // push nose down
  if (k['arrowdown'] || k['s']) pitchIn += 1;    // pull nose up
  if (k['arrowleft'] || k['a']) rollIn -= 1;
  if (k['arrowright'] || k['d']) rollIn += 1;
  if (S.mouseOn && !pitchIn && !rollIn) {
    rollIn = clamp((S.mouseX - 0.5) * 2.4, -1, 1);
    pitchIn = clamp((0.5 - S.mouseY) * 2.0, -1, 1) * -1;
    if (Math.abs(rollIn) < 0.08) rollIn = 0;
    if (Math.abs(pitchIn) < 0.08) pitchIn = 0;
  }
  if (k['shift']) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (k['control']) S.throttle = clamp(S.throttle - dt * 0.55, 0, 1);

  S.roll = lerp(S.roll, rollIn * 0.95, 1 - Math.pow(0.0015, dt));
  S.pitch = lerp(S.pitch, pitchIn * 0.8, 1 - Math.pow(0.002, dt));
  S.heading += S.roll * dt * 0.62;

  const targetSpeed = 42 + S.throttle * 128 - S.pitch * 26;
  S.speed = lerp(S.speed, targetSpeed, 1 - Math.pow(0.08, dt));
  S.alt += (S.pitch * 34 + (S.speed - 86) * 0.055) * dt * 9;
  S.alt = clamp(S.alt, 0, 4200);

  const v = S.speed * 1.55; // world units per second
  S.x += Math.sin(S.heading) * v * dt;
  S.z += Math.cos(S.heading) * v * dt;
  S.x = clamp(S.x, -2600, 2600);

  S.fuel = Math.max(0, S.fuel - dt * (0.35 + S.throttle * 0.85));
  if (S.fuel <= 0) { S.throttle = 0; S.msg = 'OUT OF FUEL — GLIDE TO THE RUNWAY'; S.msgT = 3; }

  /* Ring check: crossing the ring plane near its centre. */
  const ring = RINGS[S.ring];
  if (ring) {
    const dx = S.x - ring.x, dz = S.z - ring.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 120 && Math.abs(S.alt - ring.alt) < 150) {
      S.ring++; S.score += 1000; S.fuel = Math.min(100, S.fuel + 7);
      S.msg = S.ring >= RINGS.length ? 'ALL RINGS CLEAR — LAND ON THE RUNWAY' : 'RING CLEARED  +1000';
      S.msgT = 3.2; chime(true);
    }
  }

  /* Ground / landing. */
  if (S.alt <= 26) {
    const onRunway = Math.abs(S.x - RUNWAY.x) < RUNWAY.wid &&
      S.z > RUNWAY.z - RUNWAY.len / 2 && S.z < RUNWAY.z + RUNWAY.len / 2;
    if (onRunway && S.ring >= RINGS.length && S.speed < 150) {
      S.mode = 'win'; S.score += Math.round(S.fuel) * 10 + 2500; chime(true);
    } else if (onRunway && S.ring < RINGS.length) {
      S.msg = 'TOO EARLY — CLEAR EVERY RING FIRST'; S.msgT = 3; S.alt = 90; S.pitch = 0.4;
    } else {
      S.mode = 'over'; S.shake = 14; chime(false);
    }
  }
  if (S.z > 11500) { S.mode = 'over'; S.msg = 'YOU FLEW PAST THE VALLEY'; }

  S.trail.push({ x: S.x, z: S.z, alt: S.alt });
  if (S.trail.length > 42) S.trail.shift();
  updateEngineSound();
}
function updateEngineSound() {
  if (!AC || !engineOsc) return;
  const on = S.mode === 'fly' && !S.muted;
  engineOsc.frequency.value = 52 + S.throttle * 88 + S.speed * 0.18;
  engineGain.gain.value = on ? 0.028 + S.throttle * 0.03 : 0.0;
}

/* ---------- Projection ---------- */
const FOCAL = 760;
function horizonY() { return 336 + S.pitch * 96; }
function project(wx, wz, walt) {
  const dx = wx - S.x, dz = wz - S.z;
  const sh = Math.sin(S.heading), ch = Math.cos(S.heading);
  const f = dx * sh + dz * ch;
  const r = dx * ch - dz * sh;
  if (f < 30) return null;
  return {
    x: W / 2 + (r / f) * FOCAL,
    y: horizonY() - ((walt - S.alt) / f) * FOCAL,
    f, scale: FOCAL / f,
  };
}
function poly(pts, fill) {
  if (pts.some(p => !p)) return;
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/* ---------- Scenery ---------- */
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, horizonY() + 60);
  g.addColorStop(0, '#2f7fd0'); g.addColorStop(0.45, '#6db3e8');
  g.addColorStop(0.82, '#bfe3f7'); g.addColorStop(1, '#e8f6ff');
  ctx.fillStyle = g; ctx.fillRect(-80, -80, W + 160, horizonY() + 140);
  /* Sun with glow, upper right. */
  const sx = 1055 - S.heading * 160, sy = 96;
  const sg = ctx.createRadialGradient(sx, sy, 8, sx, sy, 150);
  sg.addColorStop(0, 'rgba(255,246,190,0.95)'); sg.addColorStop(0.25, 'rgba(255,232,150,0.55)');
  sg.addColorStop(1, 'rgba(255,232,150,0)');
  ctx.fillStyle = sg; ctx.fillRect(sx - 160, sy - 160, 320, 320);
  ctx.beginPath(); ctx.arc(sx, sy, 38, 0, TAU); ctx.fillStyle = '#fff3b0'; ctx.fill();
  ctx.beginPath(); ctx.arc(sx, sy, 30, 0, TAU); ctx.fillStyle = '#ffe873'; ctx.fill();
  /* Clouds: soft clustered ellipses drifting slowly. */
  for (let i = 0; i < 13; i++) {
    const seed = seeded(i * 3 + 1);
    let cx = ((seed * 1800 + S.t * (4 + seed * 7) - S.heading * 420) % 1700 + 1700) % 1700 - 210;
    const cy = 36 + seeded(i * 7) * 165, s = 0.38 + seeded(i * 11) * 0.72;
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    for (const [ox, oy, rx, ry] of [[0, 0, 62, 22], [-44, 7, 42, 16], [46, 6, 48, 18], [4, -14, 40, 18]]) {
      ctx.beginPath(); ctx.ellipse(cx + ox * s, cy + oy * s, rx * s, ry * s, 0, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(190,220,245,0.45)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 15 * s, 58 * s, 13 * s, 0, 0, TAU); ctx.fill();
  }
}
function drawMountains() {
  const hy = horizonY();
  const layers = [
    { base: hy + 6, amp: 128, col: '#7fa6c9', snow: '#eef7ff', off: S.heading * 260, seed: 5 },
    { base: hy + 22, amp: 92, col: '#527fa8', snow: '#dcefff', off: S.heading * 430, seed: 17 },
    { base: hy + 44, amp: 58, col: '#3d6b8c', snow: null, off: S.heading * 640, seed: 29 },
  ];
  for (const L of layers) {
    ctx.beginPath(); ctx.moveTo(-90, L.base + 70);
    const peaks = [];
    for (let x = -90; x <= W + 90; x += 46) {
      const n = seeded(Math.floor((x + L.off) / 46) + L.seed * 100);
      const y = L.base - 18 - n * L.amp;
      peaks.push([x, y]); ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 90, L.base + 70); ctx.closePath();
    ctx.fillStyle = L.col; ctx.fill();
    if (L.snow) {
      ctx.fillStyle = L.snow;
      for (const [x, y] of peaks) {
        if (y < L.base - L.amp * 0.62) {
          ctx.beginPath(); ctx.moveTo(x - 17, y + 21); ctx.lineTo(x, y); ctx.lineTo(x + 17, y + 21);
          ctx.lineTo(x + 6, y + 15); ctx.lineTo(x, y + 20); ctx.lineTo(x - 7, y + 14);
          ctx.closePath(); ctx.fill();
        }
      }
    }
  }
}
const FIELD_COLS = ['#69a84f', '#7fb95a', '#4f9147', '#a9c25e', '#d9c96a', '#5da05a', '#8fbf62', '#c8b45e'];
function drawGround() {
  const hy = horizonY();
  const g = ctx.createLinearGradient(0, hy, 0, H);
  g.addColorStop(0, '#8fbf72'); g.addColorStop(0.4, '#639e52'); g.addColorStop(1, '#3f7d3c');
  ctx.fillStyle = g; ctx.fillRect(-90, hy + 18, W + 180, H - hy + 80);
  /* Patchwork fields: world-grid quads, far rows first. */
  const cell = 430;
  const gx0 = Math.floor((S.x - 8400) / cell), gx1 = Math.floor((S.x + 8400) / cell);
  const gz0 = Math.floor((S.z + 200) / cell), gz1 = Math.floor((S.z + 14200) / cell);
  for (let gz = gz1; gz >= gz0; gz--) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const x0 = gx * cell, z0 = gz * cell;
      const pts = [project(x0, z0, 0), project(x0 + cell, z0, 0),
                   project(x0 + cell, z0 + cell, 0), project(x0, z0 + cell, 0)];
      if (pts.some(p => !p)) continue;
      if (pts.every(p => p.x < -160 || p.x > W + 160)) continue;
      const c = FIELD_COLS[Math.floor(seeded(gx * 31 + gz * 57) * FIELD_COLS.length)];
      poly(pts, c);
      if (pts[0].f < 6500) {
        ctx.strokeStyle = 'rgba(46,94,42,0.35)'; ctx.lineWidth = 1; ctx.stroke();
      }
    }
  }
}
function drawRiverLake() {
  /* Winding river down the valley, drawn as a world-width ribbon. */
  const left = [], right = [];
  for (let z = S.z + 9800; z >= S.z + 220; z -= 260) {
    const x = Math.sin(z / 1050) * 480 - 780;
    const a = project(x - 34, z, 4), b = project(x + 34, z, 4);
    if (a && b) { left.push(a); right.push(b); }
  }
  if (left.length > 1) {
    poly(left.concat(right.reverse()), '#3f9fd8');
    ctx.strokeStyle = 'rgba(220,245,255,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  /* Lake to the east. */
  const lake = [];
  for (let i = 0; i < 22; i++) {
    const a = i / 22 * TAU;
    lake.push(project(2550 + Math.cos(a) * 480, 8000 + Math.sin(a) * 660, 4));
  }
  if (lake.every(Boolean)) {
    poly(lake, '#45a8dd');
    ctx.strokeStyle = 'rgba(230,248,255,0.9)'; ctx.lineWidth = 3; ctx.stroke();
  }
}

function drawTownTrees() {
  /* Little town west of the flight path. */
  const houses = [];
  for (let i = 0; i < 46; i++) {
    const hx = -1080 + seeded(i * 13) * 640, hz = 2350 + seeded(i * 19) * 1750;
    const p = project(hx, hz, 0);
    if (p && p.f < 4200) houses.push({ p, i });
  }
  houses.sort((a, b) => b.p.f - a.p.f);
  const roofCols = ['#b5523c', '#8c4a3a', '#c96a45', '#6e7f8c'];
  for (const { p, i } of houses) {
    const w = clamp(46 * p.scale, 3, 54), h = w * (0.55 + seeded(i) * 0.5);
    ctx.fillStyle = i % 3 ? '#f2e6cf' : '#e8d9bd';
    ctx.fillRect(p.x - w / 2, p.y - h, w, h);
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.62, p.y - h); ctx.lineTo(p.x, p.y - h - w * 0.42);
    ctx.lineTo(p.x + w * 0.62, p.y - h); ctx.closePath();
    ctx.fillStyle = roofCols[i % roofCols.length]; ctx.fill();
    if (w > 15) { ctx.fillStyle = '#ffe9a3'; ctx.fillRect(p.x - w * 0.28, p.y - h * 0.62, w * 0.18, h * 0.3); }
  }
  /* Church tower landmark. */
  const cp = project(-760, 3200, 0);
  if (cp) {
    const w = clamp(30 * cp.scale, 4, 40), h = w * 4.4;
    ctx.fillStyle = '#f7efdb'; ctx.fillRect(cp.x - w / 2, cp.y - h, w, h);
    ctx.beginPath(); ctx.moveTo(cp.x - w * 0.7, cp.y - h); ctx.lineTo(cp.x, cp.y - h - w * 1.7);
    ctx.lineTo(cp.x + w * 0.7, cp.y - h); ctx.closePath(); ctx.fillStyle = '#54687c'; ctx.fill();
  }
  /* Trees scattered over the fields. */
  const trees = [];
  for (let i = 0; i < 130; i++) {
    const tx = -2200 + seeded(i * 23 + 4) * 4400;
    const tz = S.z + 260 + seeded(i * 29 + Math.floor(S.z / 900)) * 4300;
    const p = project(tx, tz, 0);
    if (p && p.f < 3800) trees.push(p);
  }
  trees.sort((a, b) => b.f - a.f);
  for (const p of trees) {
    const r = clamp(15 * p.scale, 1.4, 17);
    ctx.fillStyle = 'rgba(30,80,34,0.9)';
    ctx.beginPath(); ctx.arc(p.x, p.y - r, r, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(74,140,60,0.95)';
    ctx.beginPath(); ctx.arc(p.x - r * 0.3, p.y - r * 1.25, r * 0.68, 0, TAU); ctx.fill();
  }
}
function drawRunway() {
  const { x, z, len, wid } = RUNWAY;
  const c = [project(x - wid, z - len / 2, 2), project(x + wid, z - len / 2, 2),
             project(x + wid, z + len / 2, 2), project(x - wid, z + len / 2, 2)];
  if (c.some(p => !p)) return;
  /* Apron + asphalt. */
  poly([project(x - wid - 70, z - len / 2 - 60, 1), project(x + wid + 70, z - len / 2 - 60, 1),
        project(x + wid + 70, z + len / 2 + 60, 1), project(x - wid - 70, z + len / 2 + 60, 1)], '#9aa39b');
  poly(c, '#39424c');
  ctx.strokeStyle = '#f4f7f9'; ctx.lineWidth = 3; ctx.stroke();
  /* Threshold stripes + centreline dashes. */
  ctx.fillStyle = '#ffffff';
  for (let i = -3; i <= 3; i++) {
    const a = project(x + i * 22 - 7, z - len / 2 + 26, 3), b = project(x + i * 22 + 7, z - len / 2 + 26, 3);
    const d = project(x + i * 22 + 7, z - len / 2 + 150, 3), e = project(x + i * 22 - 7, z - len / 2 + 150, 3);
    if (a && b && d && e) poly([a, b, d, e], '#ffffff');
  }
  for (let zz = z - len / 2 + 260; zz < z + len / 2 - 120; zz += 190) {
    const a = project(x - 6, zz, 3), b = project(x + 6, zz, 3);
    const d = project(x + 6, zz + 105, 3), e = project(x - 6, zz + 105, 3);
    if (a && b && d && e) poly([a, b, d, e], '#ffe873');
  }
  /* Edge lights. */
  for (let zz = z - len / 2; zz <= z + len / 2; zz += 210) {
    for (const side of [-1, 1]) {
      const p = project(x + side * (wid + 14), zz, 10);
      if (!p) continue;
      const r = clamp(5 * p.scale, 1.2, 6);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fillStyle = '#7df0ff'; ctx.fill();
    }
  }
  /* Hangars beside the strip. */
  for (const [hx, hz] of [[x + 260, z - 260], [x + 300, z + 190], [x - 280, z + 40]]) {
    const p = project(hx, hz, 0);
    if (!p) continue;
    const w = clamp(120 * p.scale, 5, 120), h = w * 0.42;
    ctx.fillStyle = '#cfd8de'; ctx.fillRect(p.x - w / 2, p.y - h, w, h);
    ctx.beginPath(); ctx.ellipse(p.x, p.y - h, w / 2, h * 0.55, 0, Math.PI, TAU);
    ctx.fillStyle = '#7e97a8'; ctx.fill();
  }
}
function drawRings() {
  const order = RINGS.map((r, i) => ({ r, i, p: project(r.x, r.z, r.alt) }))
    .filter(o => o.p && o.p.f < 6500 && o.i >= S.ring && o.i <= S.ring + 2)
    .sort((a, b) => b.p.f - a.p.f);
  for (const { r, i, p } of order) {
    const rad = clamp(r.r * p.scale, 7, 330);
    const isNext = i === S.ring, done = i < S.ring;
    const col = done ? 'rgba(120,220,160,0.35)' : isNext ? '#ffd23e' : 'rgba(64,224,255,0.85)';
    ctx.save();
    ctx.shadowColor = col; ctx.shadowBlur = isNext ? 34 : 16;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, rad, rad * 0.94, 0, 0, TAU);
    ctx.strokeStyle = col; ctx.lineWidth = clamp(rad * 0.085, 2.5, 17); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, rad * 0.9, rad * 0.845, 0, 0, TAU);
    ctx.strokeStyle = done ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.85)';
    ctx.lineWidth = clamp(rad * 0.028, 1, 5); ctx.stroke();
    /* Sparkling nodes around the next ring. */
    if (isNext) {
      for (let n = 0; n < 10; n++) {
        const a = n / 10 * TAU + S.t * 1.6;
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(a) * rad, p.y + Math.sin(a) * rad * 0.94, clamp(rad * 0.045, 2, 8), 0, TAU);
        ctx.fillStyle = '#fff6c9'; ctx.fill();
      }
      if (rad > 34) {
        ctx.font = 'bold ' + clamp(rad * 0.34, 15, 44) + 'px Verdana';
        ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,246,201,0.95)';
        ctx.fillText(String(i + 1), p.x, p.y - rad - 14);
      }
    }
    ctx.restore();
  }
}

/* ---------- The aeroplane (chase view) ---------- */
let cockpitView = shot === 'cockpit';
addEventListener('keydown', e => { if (e.key.toLowerCase() === 'c') cockpitView = !cockpitView; });

function drawPlaneShadow() {
  const p = project(S.x + 60, S.z + 190, 3);
  if (!p) return;
  const a = clamp(0.42 - S.alt / 5200, 0.08, 0.4);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-S.roll * 0.4);
  ctx.fillStyle = 'rgba(18,44,24,' + a + ')';
  ctx.beginPath(); ctx.ellipse(0, 0, 128, 17, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 2, 26, 34, 0, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawPlane() {
  if (cockpitView) { drawCockpit(); return; }
  const inMenu = S.mode === 'menu';
  const cx = (inMenu ? W / 2 + 428 : W / 2) + S.roll * 26;
  const cy = (inMenu ? 428 : 452) - S.pitch * 34 + Math.sin(S.t * 2.1) * 3;
  /* Wingtip vapour trails. */
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineCap = 'round';
  const ts = inMenu ? 0.66 : 1;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * 218 * ts, cy + 16 * ts + side * S.roll * -34 * ts);
    ctx.quadraticCurveTo(cx + side * 238 * ts, cy + 88 * ts, cx + side * 196 * ts, cy + 148 * ts);
    ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 11; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  }
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(S.roll * 0.72);
  if (inMenu) ctx.scale(0.66, 0.66);
  /* Main wing. */
  const wingGrad = ctx.createLinearGradient(-235, 0, 235, 0);
  wingGrad.addColorStop(0, '#d8e2ea'); wingGrad.addColorStop(0.5, '#ffffff'); wingGrad.addColorStop(1, '#c4d2de');
  ctx.beginPath();
  ctx.moveTo(-238, 30); ctx.lineTo(-72, -6); ctx.lineTo(72, -6); ctx.lineTo(238, 30);
  ctx.lineTo(226, 52); ctx.lineTo(66, 30); ctx.lineTo(-66, 30); ctx.lineTo(-226, 52);
  ctx.closePath(); ctx.fillStyle = wingGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(70,95,115,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  /* Red wingtips + stripes. */
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 238, 30); ctx.lineTo(side * 196, 19); ctx.lineTo(side * 190, 43); ctx.lineTo(side * 226, 52);
    ctx.closePath(); ctx.fillStyle = '#d63a2f'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(side * 188, 17); ctx.lineTo(side * 172, 13); ctx.lineTo(side * 168, 38); ctx.lineTo(side * 184, 41);
    ctx.closePath(); ctx.fillStyle = '#1f6fb4'; ctx.fill();
    /* Aileron line + nav light. */
    ctx.beginPath(); ctx.moveTo(side * 120, 4); ctx.lineTo(side * 196, 22);
    ctx.strokeStyle = 'rgba(90,115,135,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(side * 234, 39, 6, 0, TAU);
    ctx.fillStyle = side < 0 ? '#ff4444' : '#37e07a';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0;
  }
  /* Twin engine nacelles with spinning propellers. */
  for (const side of [-1, 1]) {
    const ex = side * 118;
    ctx.beginPath(); ctx.ellipse(ex, 6, 20, 33, 0, 0, TAU);
    ctx.fillStyle = '#e9eff4'; ctx.fill(); ctx.strokeStyle = 'rgba(70,95,115,0.5)'; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(ex, -26, 17, 12, 0, 0, TAU); ctx.fillStyle = '#2c3e4e'; ctx.fill();
    ctx.save(); ctx.translate(ex, -34);
    ctx.beginPath(); ctx.ellipse(0, 0, 47, 13, 0, 0, TAU);
    ctx.fillStyle = 'rgba(220,238,250,0.30)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    const pa = S.t * 34 + side;
    ctx.strokeStyle = 'rgba(40,52,64,0.75)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(Math.cos(pa) * -44, Math.sin(pa) * -11); ctx.lineTo(Math.cos(pa) * 44, Math.sin(pa) * 11);
    ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.arc(ex, -34, 7, 0, TAU); ctx.fillStyle = '#d63a2f'; ctx.fill();
  }
  /* Fuselage: tail toward viewer, nose away. */
  const fus = ctx.createLinearGradient(-52, 0, 52, 0);
  fus.addColorStop(0, '#b9c9d6'); fus.addColorStop(0.32, '#ffffff');
  fus.addColorStop(0.62, '#f2f7fb'); fus.addColorStop(1, '#9fb4c4');
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.bezierCurveTo(30, -104, 44, -58, 46, -6);
  ctx.bezierCurveTo(47, 44, 34, 86, 17, 104);
  ctx.lineTo(-17, 104);
  ctx.bezierCurveTo(-34, 86, -47, 44, -46, -6);
  ctx.bezierCurveTo(-44, -58, -30, -104, 0, -118);
  ctx.closePath(); ctx.fillStyle = fus; ctx.fill();
  ctx.strokeStyle = 'rgba(70,95,115,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  /* Cheatline stripes. */
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 13, -96); ctx.bezierCurveTo(side * 34, -50, side * 36, 30, side * 20, 96);
    ctx.lineTo(side * 10, 96); ctx.bezierCurveTo(side * 24, 28, side * 23, -48, side * 5, -92);
    ctx.closePath(); ctx.fillStyle = side < 0 ? '#1f6fb4' : '#d63a2f'; ctx.fill();
  }
  /* Canopy glass with shine. */
  const can = ctx.createLinearGradient(-26, -96, 26, -40);
  can.addColorStop(0, '#bfe9ff'); can.addColorStop(0.45, '#2e7fb8'); can.addColorStop(1, '#123c5e');
  ctx.beginPath(); ctx.ellipse(0, -66, 25, 34, 0, 0, TAU); ctx.fillStyle = can; ctx.fill();
  ctx.strokeStyle = 'rgba(20,50,75,0.7)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-9, -80, 8, 17, -0.35, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -100); ctx.lineTo(0, -34);
  ctx.strokeStyle = 'rgba(20,50,75,0.55)'; ctx.lineWidth = 3; ctx.stroke();
  /* Vertical fin + rudder. */
  ctx.beginPath();
  ctx.moveTo(0, 34); ctx.lineTo(0, 118); ctx.lineTo(15, 104); ctx.lineTo(11, 48);
  ctx.closePath(); ctx.fillStyle = '#d63a2f'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 34); ctx.lineTo(0, 118); ctx.lineTo(-15, 104); ctx.lineTo(-11, 48);
  ctx.closePath(); ctx.fillStyle = '#b02a21'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 76, 8, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, 76, 4.5, 0, TAU); ctx.fillStyle = '#1f6fb4'; ctx.fill();
  /* Horizontal stabiliser. */
  ctx.beginPath();
  ctx.moveTo(-104, 96); ctx.lineTo(-16, 80); ctx.lineTo(16, 80); ctx.lineTo(104, 96);
  ctx.lineTo(96, 112); ctx.lineTo(14, 100); ctx.lineTo(-14, 100); ctx.lineTo(-96, 112);
  ctx.closePath(); ctx.fillStyle = '#e6eef5'; ctx.fill();
  ctx.strokeStyle = 'rgba(70,95,115,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 104, 96); ctx.lineTo(side * 80, 91); ctx.lineTo(side * 76, 105); ctx.lineTo(side * 96, 112);
    ctx.closePath(); ctx.fillStyle = '#d63a2f'; ctx.fill();
  }
  ctx.restore();
}
function drawCockpit() {
  /* Window pillars + glareshield over the same world. */
  ctx.fillStyle = '#17242f';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(148, 0); ctx.lineTo(66, 520); ctx.lineTo(0, 620); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W - 148, 0); ctx.lineTo(W - 66, 520); ctx.lineTo(W, 620); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, 26);
  ctx.beginPath(); ctx.moveTo(0, 620); ctx.quadraticCurveTo(W / 2, 520, W, 620);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fillStyle = '#1d2f3d'; ctx.fill();
  ctx.strokeStyle = 'rgba(140,200,240,0.35)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 620); ctx.quadraticCurveTo(W / 2, 520, W, 620); ctx.stroke();
  /* Yoke. */
  ctx.save(); ctx.translate(W / 2, 538); ctx.rotate(S.roll * 0.8); ctx.scale(0.82, 0.82);
  ctx.strokeStyle = '#0d151d'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-86, -34); ctx.quadraticCurveTo(0, 16, 86, -34); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, 66); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 2, 19, 0, TAU); ctx.fillStyle = '#d63a2f'; ctx.fill();
  ctx.restore();
}

/* ---------- HUD + instrument panel ---------- */
function headingDeg() { return ((Math.round(S.heading * 180 / Math.PI) % 360) + 360) % 360; }
function hudBox(x, y, w, label, value, unit) {
  rr(x, y, w, 58, 10);
  ctx.fillStyle = 'rgba(8,28,44,0.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(125,211,252,0.75)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = '#8fd8ff';
  ctx.font = 'bold 12px Verdana'; ctx.fillText(label, x + 13, y + 20);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 25px Verdana';
  ctx.fillText(value, x + 13, y + 48);
  const vw = ctx.measureText(value).width;
  ctx.fillStyle = '#bfe6ff'; ctx.font = 'bold 12px Verdana';
  ctx.fillText(unit, x + 18 + vw, y + 48);
}
function gauge(cx, cy, r, frac, label, value, col) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = '#0c1d2b'; ctx.fill();
  ctx.strokeStyle = '#5f87a3'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r - 5, 0, TAU);
  ctx.strokeStyle = 'rgba(125,211,252,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 11), cy + Math.sin(a) * (r - 11));
    ctx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
    ctx.strokeStyle = '#cfeaff'; ctx.lineWidth = i % 5 === 0 ? 3 : 1.6; ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 13), cy + Math.sin(na) * (r - 13));
  ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, TAU); ctx.fillStyle = '#eaf6ff'; ctx.fill();
  ctx.textAlign = 'center'; ctx.fillStyle = '#8fd8ff'; ctx.font = 'bold 9px Verdana';
  ctx.fillText(label, cx, cy - 24);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px Verdana';
  ctx.fillText(value, cx, cy + 30);
}
function drawPanel() {
  const y0 = H - 122;
  const g = ctx.createLinearGradient(0, y0, 0, H);
  g.addColorStop(0, '#24384a'); g.addColorStop(0.12, '#162736'); g.addColorStop(1, '#0b1826');
  ctx.fillStyle = g; ctx.fillRect(0, y0, W, 122);
  ctx.fillStyle = '#7dd3fc'; ctx.fillRect(0, y0, W, 3);
  ctx.fillStyle = 'rgba(255,210,62,0.9)'; ctx.fillRect(0, y0 + 3, W, 2);
  gauge(118, y0 + 62, 50, S.alt / 3000, 'ALTIMETER', String(Math.round(S.alt)), '#ffd23e');
  gauge(262, y0 + 62, 50, S.speed / 200, 'AIRSPEED', String(Math.round(S.speed)), '#7df0ff');
  /* Compass card. */
  const cx = 408, cy = y0 + 62;
  ctx.beginPath(); ctx.arc(cx, cy, 50, 0, TAU);
  ctx.fillStyle = '#0c1d2b'; ctx.fill(); ctx.strokeStyle = '#5f87a3'; ctx.lineWidth = 3; ctx.stroke();
  const hd = headingDeg();
  ctx.textAlign = 'center'; ctx.font = 'bold 15px Verdana';
  for (const [d, t] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']]) {
    const a = (d - hd - 90) * Math.PI / 180;
    ctx.fillStyle = t === 'N' ? '#ff6b5e' : '#cfeaff';
    ctx.fillText(t, cx + Math.cos(a) * 33, cy + Math.sin(a) * 33 + 5);
  }
  ctx.beginPath(); ctx.moveTo(cx, cy - 47); ctx.lineTo(cx - 6, cy - 37); ctx.lineTo(cx + 6, cy - 37);
  ctx.closePath(); ctx.fillStyle = '#ffd23e'; ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px Verdana';
  ctx.fillText(String(hd).padStart(3, '0') + '°', cx, cy + 2);
  ctx.fillStyle = '#8fd8ff'; ctx.font = 'bold 9px Verdana'; ctx.fillText('HEADING', cx, cy + 19);
  /* Attitude ball. */
  const ax = 552, ay = y0 + 62;
  ctx.save(); ctx.beginPath(); ctx.arc(ax, ay, 50, 0, TAU); ctx.clip();
  ctx.translate(ax, ay); ctx.rotate(-S.roll * 0.8);
  ctx.fillStyle = '#3f9fd8'; ctx.fillRect(-70, -70 + S.pitch * 26, 140, 70);
  ctx.fillStyle = '#7a5a36'; ctx.fillRect(-70, S.pitch * 26, 140, 70);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-70, S.pitch * 26 - 1.5, 140, 3);
  ctx.restore();
  ctx.beginPath(); ctx.arc(ax, ay, 50, 0, TAU); ctx.strokeStyle = '#5f87a3'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax - 30, ay); ctx.lineTo(ax - 10, ay); ctx.lineTo(ax, ay + 8);
  ctx.lineTo(ax + 10, ay); ctx.lineTo(ax + 30, ay); ctx.stroke();
  ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(234,246,255,0.92)'; ctx.font = 'bold 9px Verdana';
  ctx.fillText('ATTITUDE', ax, ay + 40);
  /* Throttle + fuel bars. */
  function bar(x, label, frac, col, text) {
    ctx.textAlign = 'left'; ctx.fillStyle = '#8fd8ff'; ctx.font = 'bold 11px Verdana';
    ctx.fillText(label, x, y0 + 34);
    rr(x, y0 + 42, 190, 17, 8); ctx.fillStyle = '#0c1d2b'; ctx.fill();
    ctx.strokeStyle = '#5f87a3'; ctx.lineWidth = 1.6; ctx.stroke();
    if (frac > 0.01) { rr(x + 2, y0 + 44, 186 * clamp(frac, 0, 1), 13, 6); ctx.fillStyle = col; ctx.fill(); }
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 12px Verdana'; ctx.fillText(text, x + 198, y0 + 56);
  }
  bar(650, 'THROTTLE  (Shift / Ctrl)', S.throttle, '#ffb02e', Math.round(S.throttle * 100) + '%');
  ctx.save(); ctx.translate(0, 40);
  bar(650, 'FUEL', S.fuel / 100, S.fuel < 25 ? '#ff5545' : '#37e07a', Math.round(S.fuel) + '%');
  ctx.restore();
  /* Mission / score block. */
  ctx.textAlign = 'left'; ctx.fillStyle = '#8fd8ff'; ctx.font = 'bold 11px Verdana';
  ctx.fillText('MISSION', 1036, y0 + 34);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 21px Verdana';
  ctx.fillText(S.ring >= RINGS.length ? 'LAND NOW' : 'RING ' + (S.ring + 1) + ' / ' + RINGS.length, 1036, y0 + 60);
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 19px Verdana';
  ctx.fillText('SCORE ' + S.score, 1036, y0 + 88);
  for (let i = 0; i < RINGS.length; i++) {
    ctx.beginPath(); ctx.arc(1046 + i * 24, y0 + 104, 8, 0, TAU);
    ctx.fillStyle = i < S.ring ? '#37e07a' : i === S.ring ? '#ffd23e' : '#33566e'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
}
function drawHUD() {
  hudBox(22, 20, 168, 'ALTITUDE', String(Math.round(S.alt)), 'FT');
  hudBox(202, 20, 158, 'SPEED', String(Math.round(S.speed)), 'KT');
  hudBox(372, 20, 168, 'HEADING', String(headingDeg()).padStart(3, '0') + '°', headingDeg() < 45 || headingDeg() >= 315 ? 'N' : headingDeg() < 135 ? 'E' : headingDeg() < 225 ? 'S' : 'W');
  /* Objective banner + direction arrow. */
  const target = S.ring < RINGS.length ? RINGS[S.ring] : { x: RUNWAY.x, z: RUNWAY.z, alt: 0 };
  const bearing = Math.atan2(target.x - S.x, target.z - S.z);
  const rel = angDiff(bearing, S.heading);
  const dist = Math.round(Math.hypot(target.x - S.x, target.z - S.z));
  rr(880, 20, 378, 58, 10);
  ctx.fillStyle = 'rgba(8,28,44,0.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,62,0.85)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.save(); ctx.translate(916, 49); ctx.rotate(rel);
  ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(11, 12); ctx.lineTo(0, 5); ctx.lineTo(-11, 12);
  ctx.closePath(); ctx.fillStyle = '#ffd23e'; ctx.fill(); ctx.restore();
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 12px Verdana';
  ctx.fillText(S.ring < RINGS.length ? 'NEXT RING' : 'RUNWAY', 944, 40);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px Verdana';
  ctx.fillText(dist + ' m', 944, 65);
  if (S.msg && S.msgT > 0) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 27px Verdana';
    const w = ctx.measureText(S.msg).width + 52;
    rr(W / 2 - w / 2, 96, w, 46, 12);
    ctx.fillStyle = 'rgba(8,28,44,0.66)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,62,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#fff3b0'; ctx.fillText(S.msg, W / 2, 128);
  }
}

/* ---------- Overlays ---------- */
function panelBox(w, h) {
  const x = W / 2 - w / 2, y = H / 2 - h / 2 - 34;
  ctx.fillStyle = 'rgba(5,20,34,0.45)'; ctx.fillRect(0, 0, W, H - 122);
  rr(x, y, w, h, 20);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(13,44,68,0.94)'); g.addColorStop(1, 'rgba(7,26,42,0.96)');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#ffd23e'; ctx.fillRect(x + 26, y + 4, w - 52, 4);
  return { x, y };
}
function drawMenu() {
  const { y } = panelBox(660, 408);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 17px Verdana';
  ctx.fillText('★  A  V A L L E Y  F L I G H T  A D V E N T U R E  ★', W / 2, y + 48);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 62px Verdana';
  ctx.fillText('SKYBOUND', W / 2, y + 114);
  ctx.fillStyle = '#7df0ff'; ctx.font = 'bold 62px Verdana';
  ctx.fillText('RINGS', W / 2, y + 176);
  ctx.fillStyle = '#d8efff'; ctx.font = '18px Verdana';
  ctx.fillText('Thread all 8 glowing rings over the valley,', W / 2, y + 216);
  ctx.fillText('then bring her home to the runway.', W / 2, y + 242);
  ctx.fillStyle = '#bfe6ff'; ctx.font = 'bold 15px Verdana';
  ctx.fillText('WASD / Arrows — pitch & roll      Mouse — steer', W / 2, y + 282);
  ctx.fillText('Shift / Ctrl — throttle      C — cockpit      P — pause', W / 2, y + 306);
  const pulse = 0.75 + Math.sin(S.t * 4) * 0.25;
  rr(W / 2 - 168, y + 328, 336, 52, 26);
  ctx.fillStyle = 'rgba(214,58,47,' + pulse + ')'; ctx.fill();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 22px Verdana';
  ctx.fillText('▶  PRESS ENTER TO FLY', W / 2, y + 362);
}
function drawEnd(win) {
  const { y } = panelBox(620, 330);
  ctx.textAlign = 'center';
  ctx.fillStyle = win ? '#37e07a' : '#ff6b5e'; ctx.font = 'bold 54px Verdana';
  ctx.fillText(win ? 'TOUCHDOWN!' : 'FLIGHT OVER', W / 2, y + 84);
  ctx.fillStyle = '#d8efff'; ctx.font = '19px Verdana';
  ctx.fillText(win ? 'Every ring cleared and a safe landing. Superb flying, pilot!'
                   : (S.msg || 'The valley wins this round. Shake it off and go again.'), W / 2, y + 128);
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 34px Verdana';
  ctx.fillText('SCORE  ' + S.score, W / 2, y + 186);
  ctx.fillStyle = '#bfe6ff'; ctx.font = 'bold 17px Verdana';
  ctx.fillText('Rings  ' + Math.min(S.ring, RINGS.length) + ' / ' + RINGS.length +
               '      Fuel left  ' + Math.round(S.fuel) + '%', W / 2, y + 224);
  rr(W / 2 - 168, y + 248, 336, 52, 26);
  ctx.fillStyle = '#d63a2f'; ctx.fill();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 22px Verdana';
  ctx.fillText('↻  PRESS ENTER TO RETRY', W / 2, y + 282);
}
function drawPause() {
  const { y } = panelBox(460, 220);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 48px Verdana';
  ctx.fillText('PAUSED', W / 2, y + 88);
  ctx.fillStyle = '#bfe6ff'; ctx.font = '18px Verdana';
  ctx.fillText('Press P or click to keep flying.', W / 2, y + 134);
  ctx.fillText('M — sound on/off', W / 2, y + 164);
}

/* ---------- Render ---------- */
function render() {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (S.shake > 0) {
    ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
    S.shake *= 0.88; if (S.shake < 0.4) S.shake = 0;
  }
  /* Bank the whole world a little for feel. */
  ctx.translate(W / 2, 340); ctx.rotate(-S.roll * 0.30); ctx.translate(-W / 2, -340);
  drawSky(); drawMountains(); drawGround();
  drawRiverLake(); drawTownTrees(); drawRunway(); drawRings();
  drawPlaneShadow();
  ctx.restore();
  drawPlane();
  drawPanel();
  drawHUD();
  if (S.mode === 'menu') drawMenu();
  else if (S.mode === 'pause') drawPause();
  else if (S.mode === 'win') drawEnd(true);
  else if (S.mode === 'over') drawEnd(false);
  /* Gentle vignette. */
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(4,18,30,0.28)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

/* ---------- Main loop ---------- */
applyShot();
let prev = performance.now();
function frame(now) {
  const dt = clamp((now - prev) / 1000, 0, 0.05);
  prev = now;
  if (!shot) update(dt); else S.t += dt; /* frozen pose for screenshots */
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
