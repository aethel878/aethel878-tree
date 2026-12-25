(() => {
  'use strict';
  const canvas = document.getElementById('old-intro');
  const hint = document.getElementById('old-intro-hint');
  if (!canvas || !hint) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const TAU = Math.PI * 2;
  const STAR_FRAMES = 6;
  const DPR = Math.min(window.devicePixelRatio || 1, 1);
  const JUMP_MS = 450;
  const FLIGHT_MS = 3000;
  const FINALE_MS = 600;
  const FADE_MS = 900;

  let W = 0, H = 0, cx = 0, cy = 0, baseY = 0, topY = 0, treeH = 0, baseR = 0, starR = 0;
  let stage = 'idle';
  let stageStart = 0;
  let lastNow = 0;
  let lastDraw = 0;
  let raf = 0;
  let finished = false;
  let ripples = [];
  let trail = [];
  let rings = [];
  let bursts = [];
  let snow = [];
  let nextRingTurn = 1;
  let burstsSpawned = 0;
  let arrivalStart = 0;
  let revealHalo = null;

  const bgStars = [];
  const codeColumns = [];
  const starPts = [];
  const glowSprites = {};
  let raySprite = null;
  const starSprites = [];
  let bgLayer = null;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function makeSprite(color) {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, color);
    grad.addColorStop(0.35, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return c;
  }

  function makeRaySprite() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, 'rgba(255,247,224,0.95)');
    grad.addColorStop(0.35, 'rgba(255,234,185,0.42)');
    grad.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, 32);
    g.lineTo(256, 0);
    g.lineTo(256, 64);
    g.closePath();
    g.fill();
    return c;
  }

  function initSprites() {
    glowSprites.warm = makeSprite('rgba(255,244,214,0.95)');
    glowSprites.gold = makeSprite('rgba(255,210,132,0.9)');
    glowSprites.ice = makeSprite('rgba(170,220,255,0.85)');
    glowSprites.snow = makeSprite('rgba(235,244,255,0.95)');
    raySprite = makeRaySprite();
  }

  function buildStarSprites() {
    starSprites.length = 0;
    const S = 560, C = S / 2, R = 100;
    const starScale = R / Math.max(1, starR);
    for (let f = 0; f < STAR_FRAMES; f++) {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      if (!g) continue;
      g.globalCompositeOperation = 'lighter';
      for (const q of starPts) {
        const tw = 0.62 + 0.38 * Math.sin((f / STAR_FRAMES) * TAU * q.speed + q.phase);
        const spr = glowSprites[q.sprite];
        const size = Math.max(2, q.size * 6.0 * starScale);
        g.globalAlpha = Math.min(1, tw);
        g.drawImage(spr, C + q.x * R - size / 2, C + q.y * R - size / 2, size, size);
      }
      const glow = g.createRadialGradient(C, C, 0, C, C, R * 2.4);
      glow.addColorStop(0, 'rgba(255,248,225,0.30)');
      glow.addColorStop(0.45, 'rgba(255,225,160,0.10)');
      glow.addColorStop(1, 'rgba(255,220,150,0)');
      g.globalAlpha = 1;
      g.fillStyle = glow;
      g.beginPath();
      g.arc(C, C, R * 2.4, 0, TAU);
      g.fill();
      starSprites.push(c);
    }
  }

  function pointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function initStarParticles() {
    const outer = 1, inner = 0.42;
    const poly = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 === 0 ? outer : inner;
      poly.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    starPts.length = 0;
    let guard = 0;
    while (starPts.length < 230 && guard++ < 20000) {
      const x = rand(-1, 1), y = rand(-1, 1);
      if (!pointInPoly(x, y, poly)) continue;
      const dist = Math.hypot(x, y);
      starPts.push({
        x, y,
        size: rand(0.7, 1.5),
        phase: rand(0, TAU),
        speed: rand(1.2, 3.2),
        sprite: Math.random() < 0.72 ? 'warm' : (Math.random() < 0.55 ? 'gold' : 'ice')
      });
    }
    // 少量环绕星尘
    for (let i = 0; i < 46; i++) {
      const a = rand(0, TAU);
      const r = rand(1.05, 1.45);
      starPts.push({
        x: Math.cos(a) * r, y: Math.sin(a) * r,
        size: rand(0.5, 1.0),
        phase: rand(0, TAU),
        speed: rand(1.0, 2.6),
        sprite: Math.random() < 0.6 ? 'ice' : 'gold'
      });
    }
  }

  function drawArrivalFlash(now) {
    if (!arrivalStart) return;
    const elapsed = now - arrivalStart;
    const dur = 1050;
    if (elapsed < 0 || elapsed > dur) return;
    const k = clamp01(elapsed / dur);
    const fade = Math.pow(1 - k, 1.35);
    const R = Math.min(W, H) * (0.16 + 0.55 * easeOut(k));
    ctx.globalCompositeOperation = 'lighter';
    const bloom = ctx.createRadialGradient(cx, topY, 0, cx, topY, R);
    bloom.addColorStop(0, 'rgba(255,249,226,' + (0.50 * fade).toFixed(3) + ')');
    bloom.addColorStop(0.28, 'rgba(255,227,165,' + (0.20 * fade).toFixed(3) + ')');
    bloom.addColorStop(1, 'rgba(255,205,120,0)');
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(cx, topY, R, 0, TAU);
    ctx.fill();

    if (raySprite) {
      const rayLen = Math.min(W, H) * (0.34 + 0.36 * easeOut(k));
      ctx.save();
      ctx.translate(cx, topY);
      ctx.rotate(k * 0.55);
      for (let i = 0; i < 12; i++) {
        ctx.save();
        ctx.rotate(i * TAU / 12 + (i % 2 ? 0.17 : -0.05));
        ctx.globalAlpha = fade * (0.10 + (i % 3) * 0.025);
        ctx.drawImage(raySprite, 0, -rayLen * 0.075, rayLen, rayLen * 0.15);
        ctx.restore();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  function showRevealHalo() {
    if (revealHalo) return;
    const el = document.createElement('div');
    el.className = 'reveal-halo';
    document.body.appendChild(el);
    revealHalo = el;
  }

  function hideRevealHalo() {
    if (!revealHalo) return;
    revealHalo.remove();
    revealHalo = null;
  }

  function initSnow() {
    snow.length = 0;
    const count = Math.round(Math.min(170, Math.max(80, W * H / 9000)));
    for (let i = 0; i < count; i++) {
      const depth = rand(0.35, 1);
      snow.push({
        x: rand(0, W),
        y: rand(-H, H),
        size: rand(1.0, 2.7) * (0.65 + depth * 0.55),
        vy: rand(16, 38) * (0.55 + depth),
        vx: rand(-8, 12),
        drift: rand(6, 22) * depth,
        sway: rand(0.35, 1.05),
        phase: rand(0, TAU),
        twinkle: rand(0.6, 1.6),
        alpha: rand(0.28, 0.72) * (0.65 + depth * 0.35),
        depth
      });
    }
  }

  function updateSnow(dt) {
    for (const s of snow) {
      s.y += s.vy * dt;
      s.x += s.vx * dt;
      if (s.y > H + 24) {
        s.y = rand(-40, -12);
        s.x = rand(0, W);
      }
      if (s.x < -24) s.x = W + 24;
      else if (s.x > W + 24) s.x = -24;
    }
  }

  function drawSnow(now) {
    if (!snow.length) return;
    ctx.globalCompositeOperation = 'lighter';
    const t = now / 1000;
    for (const s of snow) {
      const sway = Math.sin(t * s.sway + s.phase) * s.drift;
      const x = s.x + sway;
      const tw = 0.72 + 0.28 * Math.sin(t * s.twinkle + s.phase);
      const d = s.size * 6.4;
      ctx.globalAlpha = s.alpha * tw;
      ctx.drawImage(glowSprites.snow, x - d / 2, s.y - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
  }
  function buildBgLayer() {
    const layer = document.createElement('canvas');
    layer.width = canvas.width;
    layer.height = canvas.height;
    const g = layer.getContext('2d');
    if (!g) return;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const bg = g.createRadialGradient(cx, H * 0.48, 0, cx, H * 0.48, Math.max(W, H) * 0.78);
    bg.addColorStop(0, '#110b03');
    bg.addColorStop(0.35, '#090602');
    bg.addColorStop(1, '#020100');
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    for (const s of bgStars) {
      const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(s.phase));
      g.fillStyle = 'rgba(210,232,255,' + a.toFixed(3) + ')';
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, TAU);
      g.fill();
    }
    bgLayer = layer;
    initSnow();
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    bgLayer = null;

    cx = W / 2;
    cy = H * 0.46;
    baseY = H * 0.77;
    topY = H * 0.13;
    treeH = baseY - topY;
    baseR = Math.min(W * 0.115, H * 0.19);
    starR = Math.min(W, H) * 0.058;

    bgStars.length = 0;
    const count = Math.round(Math.min(360, Math.max(160, W * H / 5200)));
    for (let i = 0; i < count; i++) {
      bgStars.push({
        x: Math.random() * W,
        y: Math.random() * H * 0.72,
        r: rand(0.35, 1.25),
        phase: rand(0, TAU),
        speed: rand(0.5, 1.8)
      });
    }

    codeColumns.length = 0;
    const pitch = 30;
    const chars = '01{}[]()=>const tree = { star, light, memory }; // merry christmas 2026';
    for (let x = 8; x < W; x += pitch) {
      codeColumns.push({
        x,
        y: rand(-H, H),
        speed: rand(24, 62),
        text: Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]),
        alpha: rand(0.08, 0.22) * (x < W * 0.45 ? 1 : 0.55)
      });
    }
  }

  function drawBackground(now, dt) {
    const t = now / 1000;
    // 黑色背景中加入一点暖黄色
    if (!bgLayer) buildBgLayer();
    ctx.globalCompositeOperation = 'source-over';
    if (bgLayer) ctx.drawImage(bgLayer, 0, 0, W, H);

    // 星空

    // 极光
    ctx.globalCompositeOperation = 'lighter';
    const auroraY = H * 0.14;
    const auroraH = H * 0.42;
    for (let band = 0; band < 3; band++) {
      const grad = ctx.createLinearGradient(0, auroraY, 0, auroraY + auroraH);
      if (band === 0) {
        grad.addColorStop(0, 'rgba(60,255,170,0)');
        grad.addColorStop(0.35, 'rgba(60,255,170,0.11)');
        grad.addColorStop(1, 'rgba(60,255,170,0)');
      } else if (band === 1) {
        grad.addColorStop(0, 'rgba(130,108,255,0)');
        grad.addColorStop(0.42, 'rgba(130,108,255,0.11)');
        grad.addColorStop(1, 'rgba(130,108,255,0)');
      } else {
        grad.addColorStop(0, 'rgba(110,220,255,0)');
        grad.addColorStop(0.5, 'rgba(110,220,255,0.07)');
        grad.addColorStop(1, 'rgba(110,220,255,0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, auroraY + 20);
      const step = 26;
      for (let x = 0; x <= W + step; x += step) {
        const wave = Math.sin(x * 0.006 + t * 0.25 + band * 1.7) * 26 +
          Math.sin(x * 0.013 - t * 0.18 + band) * 13;
        ctx.lineTo(x, auroraY + auroraH * (0.36 + band * 0.12) + wave);
      }
      ctx.lineTo(W, auroraY + auroraH + 30);
      ctx.lineTo(0, auroraY + auroraH + 30);
      ctx.closePath();
      ctx.fill();
    }

    // 代码雨
    ctx.globalCompositeOperation = 'source-over';
    ctx.font = '12px Consolas, "Courier New", monospace';
    for (const col of codeColumns) {
      col.y += col.speed * dt;
      if (col.y > H + col.text.length * 13) {
        col.y = rand(-H * 0.5, -60);
        col.speed = rand(24, 62);
      }
      for (let i = 0; i < col.text.length; i++) {
        const yy = col.y - i * 13;
        if (yy < -20 || yy > H + 20) continue;
        const a = col.alpha * (1 - i / col.text.length);
        ctx.fillStyle = 'rgba(100,235,200,' + a.toFixed(3) + ')';
        ctx.fillText(col.text[i], col.x, yy);
      }
    }
  }

  function drawAuroraOverlay(t) {
    // 星星周围的柔光
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.45);
    g.addColorStop(0, 'rgba(255,196,96,0.06)');
    g.addColorStop(0.5, 'rgba(140,100,40,0.026)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function starPos(now) {
    if (stage === 'idle') {
      const t = now / 1000;
      return {
        x: cx + Math.sin(t * 0.8) * 10,
        y: cy + Math.sin(t * 1.35) * 8,
        scale: 1 + Math.sin(t * 1.8) * 0.035,
        rotate: -0.06 + Math.sin(t * 0.9) * 0.07,
        alpha: 1
      };
    }
    const elapsed = now - stageStart;
    if (stage === 'jump') {
      const u = clamp01(elapsed / JUMP_MS);
      const e = easeOut(u);
      return {
        x: cx + Math.min(W * 0.12, 120) * e,
        y: cy - Math.sin(Math.PI * u) * 34,
        scale: 1 - 0.06 * u,
        rotate: -0.06 + u * 0.7,
        alpha: 1
      };
    }
    if (stage === 'flight') {
      const u = clamp01(elapsed / FLIGHT_MS);
      const e = easeInOut(u);
      const jumpX = Math.min(W * 0.12, 120);
      const rx = W * 0.41;
      const ry = H * 0.37;
      const startR = jumpX / rx;
      let s;
      if (e < 0.25) {
        s = startR + (1 - startR) * easeInOut(e / 0.25);
      } else {
        s = Math.pow(clamp01(1 - (e - 0.25) / 0.75), 1.2);
      }
      const rise = easeInOut(clamp01((e - 0.5) / 0.5));
      const ocy = cy + (topY - cy) * rise;
      const angle = e * 1.8 * TAU;
      return {
        x: cx + Math.cos(angle) * rx * s,
        y: ocy + Math.sin(angle) * ry * s,
        scale: 0.94 - 0.46 * e,
        rotate: 0.64 + e * (TAU - 0.70),
        alpha: 1
      };
    }
    if (stage === 'finale') {
      const k = clamp01((now - stageStart) / FINALE_MS);
      return { x: cx, y: topY, scale: 0.48 + Math.sin(k * Math.PI) * 0.20, rotate: -0.06, alpha: 1 };
    }
    return { x: cx, y: topY, scale: 0.48, rotate: -0.06, alpha: 1 };
  }

  function updateFlight(now) {
    const elapsed = now - stageStart;
    const u = clamp01(elapsed / FLIGHT_MS);
    const pre = 0.18;
    if (u <= pre) return;
    const h = easeInOut((u - pre) / (1 - pre));
    const turns = 10.5;
    const angle = h * turns * TAU;
    const r = baseR * Math.pow(1 - h, 0.94);
    const x = cx + Math.cos(angle) * r;
    const y = baseY - h * treeH + Math.sin(angle) * r * 0.30;

    if (trail.length === 0 || Math.hypot(x - trail[trail.length - 1].x, y - trail[trail.length - 1].y) > 1.5) {
      trail.push({ x, y, a: 0.42, t: now });
      if (trail.length > 900) trail.shift();
    }

    // 每一圈留下一个横向光环
    const turn = angle / TAU;
    while (turn >= nextRingTurn) {
      const rh = nextRingTurn / turns;
      if (rh <= 1) {
        rings.push({
          y: baseY - rh * treeH,
          r: baseR * Math.pow(1 - rh, 0.94),
          alpha: 0,
          born: now
        });
      }
      nextRingTurn += 1;
    }
  }

  function drawRings(dt) {
    ctx.globalCompositeOperation = 'lighter';
    const now = performance.now();
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      const age = Math.max(0, now - (ring.born || now));
      const fadeIn = Math.min(1, age / 260);
      const decay = 0.16 + 0.84 * Math.exp(-Math.max(0, age - 420) / 1700);
      ring.alpha = fadeIn * decay;
      const shimmer = 0.88 + 0.12 * Math.sin(now / 900 + i * 0.8);
      const a = 0.34 * ring.alpha * shimmer;
      ctx.strokeStyle = 'rgba(255,236,190,' + a.toFixed(3) + ')';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(cx, ring.y, ring.r, ring.r * 0.30, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,210,140,' + (a * 0.38).toFixed(3) + ')';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(cx, ring.y, ring.r, ring.r * 0.30, 0, 0, TAU);
      ctx.stroke();
    }
  }

  function drawTrail(now) {
    const LIFE = 2400;
    while (trail.length && now - (trail[0].t || now) > LIFE) trail.shift();
    if (trail.length < 2) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const p = trail[i];
      const age = Math.max(0, now - (p.t || now));
      const k = clamp01(1 - age / LIFE);
      if (k <= 0) continue;
      ctx.strokeStyle = 'rgba(255,236,190,' + (0.26 * k * k).toFixed(3) + ')';
      ctx.lineWidth = 1.0 + 1.0 * k;
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    for (let i = 0; i < trail.length; i++) {
      const p = trail[i];
      const age = Math.max(0, now - (p.t || now));
      const k = clamp01(1 - age / LIFE);
      if (k <= 0) continue;
      ctx.fillStyle = 'rgba(255,240,205,' + (0.38 * k * k).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 0.8 + 1.2 * k, 0, TAU);
      ctx.fill();
    }
  }

  function drawStar(now, p) {
    if (!starSprites.length) return;
    const sc = starR * (p.scale || 1);
    const texSize = 560 * (sc / 100);
    const idx = Math.floor(now / 70) % STAR_FRAMES;
    const pulse = 0.94 + 0.06 * Math.sin(now / 380);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (p.alpha || 1) * pulse;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotate || 0);
    ctx.drawImage(starSprites[idx], -texSize / 2, -texSize / 2, texSize, texSize);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function updateRipples(now, dt) {
    if (stage === 'jump') {
      const elapsed = now - stageStart;
      const every = 150;
      if (elapsed > (ripples.length + 1) * every && ripples.length < 4) {
        ripples.push({ x: cx, y: cy, r: 12, age: 0, life: 1.0 });
      }
    }
    for (const rp of ripples) {
      rp.age += dt;
      rp.r += dt * 180;
    }
    ripples = ripples.filter(r => r.age < r.life);
  }

  function drawRipples() {
    ctx.globalCompositeOperation = 'lighter';
    for (const rp of ripples) {
      const k = 1 - rp.age / rp.life;
      ctx.strokeStyle = 'rgba(170,225,255,' + (k * 0.38).toFixed(3) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,235,195,' + (k * 0.18).toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r * 0.82, 0, TAU);
      ctx.stroke();
    }
  }

  function spawnBurst(x, y, color) {
    const n = 46 + Math.floor(Math.random() * 18);
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      const sp = rand(40, 190);
      bursts.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        age: 0,
        life: rand(0.8, 1.6),
        color,
        size: rand(1.0, 2.2)
      });
    }
  }

  function updateBursts(now, dt) {
    if (stage === 'finale') {
      const elapsed = now - stageStart;
      const schedule = [0, 200, 420];
      while (burstsSpawned < schedule.length && elapsed >= schedule[burstsSpawned]) {
        if (burstsSpawned === 0) {
          spawnBurst(cx, topY, 'rgba(255,246,220,');
          spawnBurst(cx, topY, 'rgba(255,214,130,');
        } else {
          const colors = ['rgba(160,225,255,', 'rgba(255,160,220,'];
          const x = cx + rand(-baseR * 0.8, baseR * 0.8);
          const y = rand(topY + treeH * 0.12, topY + treeH * 0.55);
          spawnBurst(x, y, colors[(burstsSpawned - 1) % colors.length]);
        }
        burstsSpawned++;
      }
    }
    for (const b of bursts) {
      b.age += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= 0.985;
      b.vy = b.vy * 0.985 + 26 * dt;
    }
    bursts = bursts.filter(b => b.age < b.life);
  }

  function drawBursts() {
    if (!bursts.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const b of bursts) {
      const k = 1 - b.age / b.life;
      ctx.fillStyle = b.color + (k * 0.85).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.size * (0.5 + k), 0, TAU);
      ctx.fill();
    }
  }

  function drawTreeGlow(now) {
    if (!rings.length) return;
    const strength = stage === 'flight' ? Math.min(1, rings.length / 10.5) : 1;
    const g = ctx.createLinearGradient(cx, topY, cx, baseY);
    g.addColorStop(0, 'rgba(255,235,185,' + (0.075 * strength).toFixed(3) + ')');
    g.addColorStop(0.6, 'rgba(255,220,160,' + (0.045 * strength).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx + baseR, baseY);
    ctx.lineTo(cx - baseR, baseY);
    ctx.closePath();
    ctx.fill();
    if (stage === 'finale' || stage === 'fading') {
      const elapsed = Math.min(1, (now - stageStart) / FINALE_MS);
      const r = Math.max(W, H) * (0.15 + 0.35 * easeOut(elapsed));
      const cyg = baseY - treeH * 0.55;
      const bloom = ctx.createRadialGradient(cx, cyg, 0, cx, cyg, r);
      bloom.addColorStop(0, 'rgba(255,200,110,' + (0.10 * (1 - elapsed)).toFixed(3) + ')');
      bloom.addColorStop(0.45, 'rgba(255,170,80,' + (0.04 * (1 - elapsed)).toFixed(3) + ')');
      bloom.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(cx, cyg, r, 0, TAU);
      ctx.fill();
    }
  }

  function beginClick(ev) {
    if (stage !== 'idle' || finished) return;
    if (ev) { ev.preventDefault(); }
    stage = 'jump';
    stageStart = performance.now();
    hint.classList.add('hide');
    ripples = [];
    trail = [];
    rings = [];
    bursts = [];
    nextRingTurn = 1;
    burstsSpawned = 0;
  }

  function frame(now) {
    if (finished) return;
    if (now - lastDraw < 13) {
      raf = requestAnimationFrame(frame);
      return;
    }
    lastDraw = now;
    if (!lastNow) lastNow = now;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;

    if (stage === 'jump' && now - stageStart >= JUMP_MS) {
      stage = 'flight';
      stageStart = now;
    }
    if (stage === 'flight') {
      if (now - stageStart >= FLIGHT_MS) {
        stage = 'finale';
        stageStart = now;
        burstsSpawned = 0;
        arrivalStart = now;
      }
    }
    if (stage === 'finale' && now - stageStart >= FINALE_MS) {
      stage = 'fading';
      stageStart = now;
      canvas.style.background = 'transparent';
      canvas.style.pointerEvents = 'none';
      hint.classList.add('hide');
      showRevealHalo();
    }
    if (stage === 'fading' && now - stageStart >= FADE_MS) {
      stage = 'done';
      finished = true;
      hideRevealHalo();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      if (hint && hint.parentNode) hint.parentNode.removeChild(hint);
      return;
    }

    const t = now / 1000;
    drawBackground(now, dt);
    drawAuroraOverlay(t);
    updateSnow(dt);
    drawSnow(now);
    drawArrivalFlash(now);
    updateRipples(now, dt);


    drawRipples();
    drawTreeGlow(now);
    const p = starPos(now);
    drawStar(now, p);
    updateBursts(now, dt);
    drawBursts();

    if (stage === 'fading') {
      const p = clamp01((now - stageStart) / FADE_MS);
      const e = easeInOut(p);
      const maxR = Math.hypot(Math.max(cx, W - cx), Math.max(topY, H - topY)) + 80;
      const r = e * maxR;
      const mask = 'radial-gradient(circle at ' + cx.toFixed(1) + 'px ' + topY.toFixed(1) + 'px, ' +
        'transparent 0, transparent ' + r.toFixed(1) + 'px, ' +
        'rgba(0,0,0,0.35) ' + (r + 40).toFixed(1) + 'px, #000 ' + (r + 80).toFixed(1) + 'px)';
      canvas.style.webkitMaskImage = mask;
      canvas.style.maskImage = mask;
      if (revealHalo) {
        const haloR = r + 40;
        revealHalo.style.width = (haloR * 2).toFixed(1) + 'px';
        revealHalo.style.height = (haloR * 2).toFixed(1) + 'px';
        revealHalo.style.left = cx.toFixed(1) + 'px';
        revealHalo.style.top = topY.toFixed(1) + 'px';
        revealHalo.style.opacity = Math.max(0, 1 - p * p).toFixed(3);
      }
    }

    // 星星轨迹跟随
    if (stage === 'jump' || stage === 'flight') {
      // 已在 updateFlight 里记录
    }
    raf = requestAnimationFrame(frame);
  }

  canvas.addEventListener('pointerdown', beginClick, { passive: false });
  window.addEventListener('resize', resize);
  initSprites();
  initStarParticles();
  resize();
  buildStarSprites();
  raf = requestAnimationFrame(frame);
})();
