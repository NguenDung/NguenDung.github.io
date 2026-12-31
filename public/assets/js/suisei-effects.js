/**
 * SuiiKawaii — Next-Gen Hoshimachi Suisei Prism Visual & Audio Effects
 * Persists smoothly across Astro ClientRouter SPA page transitions!
 * 1. Ambient Cosmic Starfield + Graceful Multi-Tone Shooting Comets (#suisei-sky-canvas)
 * 2. Prism Diamond Starlight Cursor Trail + Supernova Click Rings (#suisei-cursor-canvas)
 * 3. Click SFX (click.mp3, rare click-rare.mp3) + Spam-click Easter Egg
 * 4. Public hooks: window.triggerCometShower(), window.burstSparklesAt(x, y, count)
 */
(() => {
  if (window.__suiseiEffectsLoaded) return;
  window.__suiseiEffectsLoaded = true;

  const STORAGE_KEY = 'suisei-fx-v3';

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved.enabled === 'boolean') return saved;
    } catch {}
    return { enabled: true };
  }

  function savePrefs(p) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch {}
  }

  const prefs = loadPrefs();

  function syncToggleUI() {
    const btn = document.getElementById('fx-toggle');
    if (!btn) return;
    btn.classList.toggle('is-active', prefs.enabled);
    btn.setAttribute('aria-pressed', String(prefs.enabled));
    btn.title = prefs.enabled
      ? 'Star Trail & Click SFX: ON (click to toggle)'
      : 'Star Trail & Click SFX: OFF (click to toggle)';
  }

  function bindToggle() {
    syncToggleUI();
    const btn = document.getElementById('fx-toggle');
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        prefs.enabled = !prefs.enabled;
        savePrefs(prefs);
        syncToggleUI();
        if (!prefs.enabled) {
          ribbon.length = 0;
          particles.length = 0;
          rings.length = 0;
          cCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        }
      });
    }
  }

  document.addEventListener('astro:page-load', bindToggle);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindToggle, { once: true });
  } else {
    bindToggle();
  }

  const now = () => performance.now();
  const rng = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  /* Draw a crisp concave 4-point Hoshimachi Suisei diamond star (✦) */
  function drawDiamondStar(ctx, x, y, r, rot, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    const inner = r * 0.24;
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(inner, -inner, r, 0);
    ctx.quadraticCurveTo(inner, inner, 0, r);
    ctx.quadraticCurveTo(-inner, inner, -r, 0);
    ctx.quadraticCurveTo(-inner, -inner, 0, -r);
    ctx.closePath();

    ctx.shadowBlur = r * 1.45;
    ctx.shadowColor = `rgba(${color}, ${alpha})`;
    ctx.fillStyle = `rgba(${color}, ${alpha})`;
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, alpha * 1.15)})`;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(0.8, r * 0.22), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ==================== 1. AMBIENT COSMIC STARFIELD CANVAS ==================== */
  let skyCanvas = document.getElementById('suisei-sky-canvas');
  if (!skyCanvas) {
    skyCanvas = document.createElement('canvas');
    skyCanvas.id = 'suisei-sky-canvas';
    skyCanvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(skyCanvas);
  }
  Object.assign(skyCanvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '0',
  });
  const sCtx = skyCanvas.getContext('2d');

  let sW = window.innerWidth;
  let sH = window.innerHeight;
  let mouseNX = 0;
  let mouseNY = 0;
  let smoothNX = 0;
  let smoothNY = 0;

  const skyStars = [];
  const skyComets = [];

  function initSkyStars() {
    skyStars.length = 0;
    const count = Math.min(140, Math.max(60, Math.floor((sW * sH) / 13000)));
    const palette = ['248,250,252', '125,211,252', '253,224,71', '244,114,182', '167,139,250'];
    for (let i = 0; i < count; i++) {
      skyStars.push({
        x: Math.random() * sW,
        y: Math.random() * sH,
        r: rng(0.6, 2.3),
        diamond: Math.random() < 0.25,
        depth: rng(0.3, 1.0),
        phase: Math.random() * Math.PI * 2,
        speed: rng(0.7, 2.6),
        color: pick(palette),
      });
    }
  }

  function resizeSky() {
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    sW = window.innerWidth;
    sH = window.innerHeight;
    skyCanvas.width = Math.floor(sW * dpr);
    skyCanvas.height = Math.floor(sH * dpr);
    sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initSkyStars();
  }
  resizeSky();

  function spawnSkyComet(startX, startY) {
    const x = startX ?? rng(sW * 0.2, sW * 1.02);
    const y = startY ?? rng(10, sH * 0.3);
    const ang = rng(Math.PI * 0.68, Math.PI * 0.82);
    const spd = rng(0.55, 1.15);
    skyComets.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      born: now(),
      life: rng(950, 1750),
      size: rng(6, 10),
      color: pick(['125,211,252', '253,224,71', '244,114,182', '167,139,250']),
      trail: [],
    });
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastSkyTime = now();

  function skyLoop() {
    const t = now();
    const dt = Math.min(50, t - lastSkyTime);
    lastSkyTime = t;

    sCtx.clearRect(0, 0, sW, sH);

    if (!reducedMotion) {
      smoothNX += (mouseNX - smoothNX) * 0.04;
      smoothNY += (mouseNY - smoothNY) * 0.04;
      const sec = t / 1000;

      for (const st of skyStars) {
        const twinkle = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(sec * st.speed + st.phase));
        const px = st.x - smoothNX * 11 * st.depth;
        const py = st.y - smoothNY * 9 * st.depth;
        if (st.diamond) {
          drawDiamondStar(sCtx, px, py, st.r * 2.6, 0, st.color, twinkle * 0.85);
        } else {
          sCtx.fillStyle = `rgba(${st.color}, ${twinkle * 0.76})`;
          sCtx.beginPath();
          sCtx.arc(px, py, st.r, 0, Math.PI * 2);
          sCtx.fill();
        }
      }

      sCtx.save();
      sCtx.globalCompositeOperation = 'lighter';
      for (let i = skyComets.length - 1; i >= 0; i--) {
        const c = skyComets[i];
        const k = 1 - (t - c.born) / c.life;
        if (k <= 0) {
          skyComets.splice(i, 1);
          continue;
        }
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.trail.unshift({ x: c.x, y: c.y });
        if (c.trail.length > 28) c.trail.pop();

        for (let j = 1; j < c.trail.length; j++) {
          const p0 = c.trail[j - 1];
          const p1 = c.trail[j];
          const f = 1 - j / c.trail.length;
          sCtx.strokeStyle = `rgba(${c.color}, ${f * k * 0.68})`;
          sCtx.lineWidth = Math.max(0.6, f * 3.4 * k);
          sCtx.lineCap = 'round';
          sCtx.beginPath();
          sCtx.moveTo(p0.x, p0.y);
          sCtx.lineTo(p1.x, p1.y);
          sCtx.stroke();
        }
        drawDiamondStar(sCtx, c.x, c.y, c.size * k, (t * 0.003) % Math.PI, c.color, k);
      }
      sCtx.restore();
    }

    requestAnimationFrame(skyLoop);
  }
  if (!reducedMotion) {
    requestAnimationFrame(skyLoop);
    setInterval(() => {
      if (!document.hidden && prefs.enabled) spawnSkyComet();
    }, 7000);
  }

  /* ==================== 2. PRISM DIAMOND STAR CURSOR TRAIL ==================== */
  let curCanvas = document.getElementById('suisei-cursor-canvas');
  if (!curCanvas) {
    curCanvas = document.createElement('canvas');
    curCanvas.id = 'suisei-cursor-canvas';
    curCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(curCanvas);
  }
  Object.assign(curCanvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '2500',
  });
  const cCtx = curCanvas.getContext('2d');

  function resizeCur() {
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    curCanvas.width = Math.floor(window.innerWidth * dpr);
    curCanvas.height = Math.floor(window.innerHeight * dpr);
    cCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeCur();
  window.addEventListener('resize', () => { resizeSky(); resizeCur(); }, { passive: true });

  const STAR_PALETTE = ['186,230,253', '56,189,248', '253,224,71', '244,114,182', '167,139,250', '255,255,255'];
  const COMET_PALETTE = ['253,224,71', '56,189,248', '244,114,182', '167,139,250'];

  const ribbon = [];
  const particles = [];
  const rings = [];

  let curRaf = false;
  let lastCurTime = now();

  function kickCur() {
    if (curRaf) return;
    curRaf = true;
    lastCurTime = now();
    requestAnimationFrame(curFrame);
  }

  function curFrame() {
    const t = now();
    const dt = Math.min(45, t - lastCurTime);
    lastCurTime = t;

    while (ribbon.length && t - ribbon[ribbon.length - 1].born > 220) {
      ribbon.pop();
    }

    if (!ribbon.length && !particles.length && !rings.length) {
      cCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      curRaf = false;
      return;
    }

    cCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    cCtx.globalCompositeOperation = 'lighter';

    if (ribbon.length > 2) {
      for (let i = 1; i < ribbon.length; i++) {
        const p0 = ribbon[i - 1];
        const p1 = ribbon[i];
        const ageK = 1 - (t - p1.born) / 220;
        const posK = 1 - i / ribbon.length;
        const k = Math.max(0, ageK * posK);
        if (k <= 0.01) continue;

        cCtx.strokeStyle = i % 2 === 0
          ? `rgba(125, 211, 252, ${k * 0.56})`
          : `rgba(244, 114, 182, ${k * 0.40})`;
        cCtx.lineWidth = Math.max(0.6, k * 4.2);
        cCtx.lineCap = 'round';
        cCtx.beginPath();
        cCtx.moveTo(p0.x, p0.y);
        cCtx.lineTo(p1.x, p1.y);
        cCtx.stroke();
      }
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i];
      const prog = (t - rg.born) / rg.life;
      if (prog < 0) continue;
      if (prog >= 1) {
        rings.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - prog, 3);
      const radius = Math.max(0.5, 6 + ease * rg.maxR);
      const alpha = (1 - prog) * 0.72;
      cCtx.save();
      cCtx.strokeStyle = `rgba(${rg.color}, ${alpha})`;
      cCtx.lineWidth = Math.max(0.7, (1 - prog) * 2.2);
      cCtx.shadowBlur = 10;
      cCtx.shadowColor = `rgba(${rg.color}, ${alpha})`;
      cCtx.beginPath();
      cCtx.arc(rg.x, rg.y, radius, 0, Math.PI * 2);
      cCtx.stroke();
      cCtx.restore();
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      const prog = (t - p.born) / p.life;
      if (prog >= 1) {
        particles.splice(i, 1);
        continue;
      }
      const k = 1 - prog;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity || 0) * dt;
      p.vx *= 0.988;
      p.vy *= 0.988;
      p.rot += (p.spin || 0) * (dt / 1000);

      if (p.kind === 'comet') {
        p.tail.unshift({ x: p.x, y: p.y });
        if (p.tail.length > 16) p.tail.pop();
        for (let j = 1; j < p.tail.length; j++) {
          const a = p.tail[j - 1];
          const b = p.tail[j];
          const f = 1 - j / p.tail.length;
          cCtx.strokeStyle = `rgba(${p.color}, ${f * k * 0.65})`;
          cCtx.lineWidth = Math.max(0.6, f * p.size * 0.45 * k);
          cCtx.lineCap = 'round';
          cCtx.beginPath();
          cCtx.moveTo(a.x, a.y);
          cCtx.lineTo(b.x, b.y);
          cCtx.stroke();
        }
        drawDiamondStar(cCtx, p.x, p.y, p.size * (0.45 + 0.55 * k), p.rot, p.color, k * 0.95);
      } else if (p.kind === 'diamond') {
        const twinkle = 0.6 + 0.4 * Math.sin((t - p.born) * 0.022 + p.phase);
        const scale = Math.sin(Math.min(1, prog * 5) * (Math.PI / 2)) * k;
        drawDiamondStar(cCtx, p.x, p.y, p.size * scale, p.rot, p.color, twinkle * k * 0.95);
      } else {
        cCtx.fillStyle = `rgba(${p.color}, ${k * 0.85})`;
        cCtx.beginPath();
        cCtx.arc(p.x, p.y, Math.max(0.6, p.size * k), 0, Math.PI * 2);
        cCtx.fill();
      }
    }

    requestAnimationFrame(curFrame);
  }

  function burstSparklesAt(x, y, count = 16) {
    const t = now();
    rings.push({ x, y, born: t, life: 520, maxR: 56, color: '253,224,71' });
    rings.push({ x, y, born: t + 50, life: 600, maxR: 40, color: '244,114,182' });
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + rng(-0.22, 0.22);
      const spd = rng(0.26, 0.88);
      particles.push({
        kind: 'comet',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        gravity: 0.00022,
        size: rng(7, 13),
        born: t,
        life: rng(620, 1120),
        color: pick(COMET_PALETTE),
        rot: rng(0, Math.PI),
        spin: rng(-2.4, 2.4),
        tail: [],
      });
    }
    if (particles.length > 340) particles.splice(0, particles.length - 340);
    kickCur();
  }

  window.burstSparklesAt = burstSparklesAt;

  /* Full-Screen Multi-Wave Cosmic Fireworks (used on Email Subscribe, SSR, & Celebrations!) */
  window.launchSuiseiFireworks = (originX, originY, waves = 6) => {
    const fwPalettes = [
      ['253,224,71', '255,255,255', '251,191,36'],
      ['56,189,248', '186,230,253', '255,255,255'],
      ['244,114,182', '251,207,232', '253,224,71'],
      ['167,139,250', '125,211,252', '244,114,182'],
    ];

    const explodeAt = (x, y, idx) => {
      const t = now();
      const pal = fwPalettes[idx % fwPalettes.length];
      rings.push({ x, y, born: t, life: 680, maxR: 115, color: pal[0] });
      rings.push({ x, y, born: t + 75, life: 740, maxR: 82, color: pal[2] });
      const count = 26;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + rng(-0.14, 0.14);
        const spd = rng(0.32, 1.15);
        particles.push({
          kind: i % 3 === 0 ? 'diamond' : 'comet',
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.12,
          gravity: 0.00048,
          size: rng(7.5, 14.5),
          born: t,
          life: rng(900, 1550),
          color: pick(pal),
          rot: rng(0, Math.PI),
          spin: rng(-3.2, 3.2),
          phase: Math.random() * Math.PI * 2,
          tail: [],
        });
      }
      if (particles.length > 520) particles.splice(0, particles.length - 520);
      kickCur();
    };

    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < waves; i++) {
      setTimeout(() => {
        const fx = i === 0 && originX ? originX : rng(w * 0.16, w * 0.84);
        const fy = i === 0 && originY ? originY : rng(h * 0.16, h * 0.54);
        explodeAt(fx, fy, i);
      }, i * 240);
    }
    window.triggerCometShower?.();
  };

  /* Gentle Twilight Falling Stardust (used on Email Unsubscribe farewell) */
  window.launchFarewellStars = () => {
    const t = now();
    const w = window.innerWidth;
    for (let i = 0; i < 32; i++) {
      particles.push({
        kind: i % 2 === 0 ? 'diamond' : 'dust',
        x: rng(w * 0.12, w * 0.88),
        y: rng(-20, window.innerHeight * 0.35),
        vx: rng(-0.03, 0.03),
        vy: rng(0.05, 0.14),
        gravity: 0.00004,
        size: rng(5, 10),
        born: t + i * 35,
        life: rng(1400, 2200),
        color: pick(['186,230,253', '125,211,252', '167,139,250']),
        rot: rng(0, Math.PI),
        spin: rng(-0.7, 0.7),
        phase: Math.random() * Math.PI * 2,
      });
    }
    kickCur();
  };

  window.triggerCometShower = () => {
    for (let i = 0; i < 28; i++) {
      setTimeout(() => {
        spawnSkyComet(rng(sW * 0.08, sW * 1.05), rng(-10, sH * 0.4));
      }, i * 90);
    }
  };

  let lastMove = 0;
  let lastX = null;
  let lastY = null;

  document.addEventListener(
    'pointermove',
    (e) => {
      mouseNX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      mouseNY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;

      if (!prefs.enabled || e.pointerType === 'touch' || window.innerWidth < 600) return;
      const t = now();
      if (t - lastMove < 14) return;
      lastMove = t;

      const dx = lastX === null ? 0 : e.clientX - lastX;
      const dy = lastY === null ? 0 : e.clientY - lastY;
      const speed = Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;

      ribbon.unshift({ x: e.clientX, y: e.clientY, born: t });
      if (ribbon.length > 18) ribbon.pop();

      const spawnDiamonds = speed > 18 ? 2 : 1;
      for (let i = 0; i < spawnDiamonds; i++) {
        particles.push({
          kind: 'diamond',
          x: e.clientX + rng(-6, 6),
          y: e.clientY + rng(-6, 6),
          vx: rng(-0.04, 0.04) - dx * 0.0025,
          vy: rng(-0.03, 0.03) - dy * 0.0025,
          gravity: 0.00018,
          size: rng(5.5, 10.5),
          born: t,
          life: rng(520, 980),
          color: pick(STAR_PALETTE),
          rot: rng(-0.35, 0.35),
          spin: rng(-1.1, 1.1),
          phase: Math.random() * Math.PI * 2,
        });
      }

      if (Math.random() < 0.75) {
        particles.push({
          kind: 'dust',
          x: e.clientX + rng(-8, 8),
          y: e.clientY + rng(-8, 8),
          vx: rng(-0.05, 0.05),
          vy: rng(0.01, 0.06),
          gravity: 0.00012,
          size: rng(1.2, 2.5),
          born: t,
          life: rng(400, 750),
          color: pick(['253,224,71', '186,230,253', '244,114,182']),
          rot: 0,
        });
      }

      if (particles.length > 260) particles.splice(0, particles.length - 260);
      kickCur();
    },
    { passive: true }
  );

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!prefs.enabled || e.pointerType === 'touch' || window.innerWidth < 600) return;
      if (e.button !== undefined && e.button !== 0) return;
      burstSparklesAt(e.clientX, e.clientY, 14);
    },
    { passive: true }
  );

  /* ==================== 3. CLICK SFX + SPAM EASTER EGG ==================== */
  let audioCtx = null;
  const buffers = {};
  let soundsLoading = false;

  async function ensureSounds() {
    if (soundsLoading) return;
    soundsLoading = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      const urls = {
        click: '/assets/audio/click.mp3',
        rare: '/assets/audio/click-rare.mp3',
        warn: '/assets/audio/warn.mp3',
        welcome: '/assets/audio/welcome.mp3',
        hiHoney: '/assets/audio/hi-honey.mp3',
        neNe: '/assets/audio/ne-ne.mp3',
        suisui: '/assets/audio/suisui.mp3',
        laugh: '/assets/audio/laugh.mp3',
        tskr: '/assets/audio/tskr.mp3',
        appearing: '/assets/audio/appearing.mp3',
      };
      await Promise.all(
        Object.entries(urls).map(async ([k, u]) => {
          try {
            const res = await fetch(u);
            if (!res.ok) return;
            buffers[k] = await audioCtx.decodeAudioData(await res.arrayBuffer());
          } catch {}
        })
      );
    } catch {}
  }

  function playBuf(name, vol = 0.28) {
    if (!audioCtx || !buffers[name]) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const src = audioCtx.createBufferSource();
    const gain = audioCtx.createGain();
    gain.gain.value = vol;
    src.buffer = buffers[name];
    src.connect(gain).connect(audioCtx.destination);
    src.start();
  }

  /* Cute Suisei Starlight Crystal Music-Box & Idol Chime Synth */
  function synthTone(freq, delay, dur, vol = 0.09, type = 'sine', slideTo = null) {
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const t0 = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  let cheerSfxCount = 0;
  let modelTapCount = 0;
  const MODEL_VOICE_CYCLE = ['hiHoney', 'neNe', 'suisui', 'laugh', 'tskr', 'rare'];

  window.suiseiSfx = {
    play(kind = 'chime') {
      if (!prefs.enabled) return;
      ensureSounds();
      if (!audioCtx) return;
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      switch (kind) {
        case 'hiHoney':
        case 'neNe':
        case 'suisui':
        case 'laugh':
        case 'tskr':
        case 'appearing':
          if (buffers[kind]) playBuf(kind, 0.52);
          else synthTone(1046.5, 0, 0.16, 0.07, 'triangle');
          break;
        case 'model': { // Cycles real Hoshimachi Suisei voice clips when tapping Suisei model or Shimeji!
          const clip = MODEL_VOICE_CYCLE[modelTapCount++ % MODEL_VOICE_CYCLE.length];
          if (buffers[clip]) {
            playBuf(clip, 0.50);
          } else {
            if (buffers.click) playBuf('click', 0.34);
            [1046.5, 1318.5, 1567.98].forEach((f, i) => synthTone(f, i * 0.04, 0.2, 0.07, 'triangle'));
          }
          break;
        }
        case 'farewell': // Soft descending music-box lullaby on Unsubscribe
          [1046.5, 987.77, 783.99, 659.25, 523.25].forEach((f, i) => synthTone(f, i * 0.11, 0.42, 0.06, 'sine'));
          break;
        case 'pop': // Cute rising bubble-star reaction ON
          synthTone(659.25, 0, 0.11, 0.08, 'sine', 987.77);
          synthTone(1318.5, 0.055, 0.16, 0.06, 'triangle');
          break;
        case 'unpop': // Soft downward bloop reaction OFF
          synthTone(622.25, 0, 0.12, 0.06, 'sine', 415.3);
          break;
        case 'tab': // Crisp crystal tick for tabs/filters
          synthTone(1046.5, 0, 0.07, 0.055, 'triangle', 1318.5);
          break;
        case 'modal': // Delicate starlight glass bell
          synthTone(880, 0, 0.18, 0.065, 'sine');
          synthTone(1318.5, 0.07, 0.24, 0.055, 'triangle');
          break;
        case 'outfit': // Magical idol transformation sparkle arpeggio
          [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => synthTone(f, i * 0.048, 0.24, 0.07, 'triangle'));
          break;
        case 'cheer': // Cheerful chime + rare real Suisei SFX every 5th cheer!
          cheerSfxCount++;
          if (cheerSfxCount % 5 === 0 && buffers.rare) {
            playBuf('rare', 0.42);
          } else {
            synthTone(880 + (cheerSfxCount % 4) * 90, 0, 0.12, 0.075, 'triangle');
            synthTone(1318.5 + (cheerSfxCount % 3) * 110, 0.06, 0.18, 0.065, 'sine');
          }
          break;
        case 'penlight': // Bright concert glow chord
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => synthTone(f, i * 0.035, 0.28, 0.06, 'sine'));
          break;
        case 'meteor': // Shimmering cascading stardust bells
          [1760, 1567.98, 1318.5, 1174.66, 1046.5, 880].forEach((f, i) => synthTone(f, i * 0.055, 0.3, 0.055, 'sine'));
          break;
        case 'gacha': // Sparkly omikuji glissando
          [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) => synthTone(f, i * 0.05, 0.22, 0.065, 'triangle'));
          break;
        case 'ssr': // Grand SSR pull fanfare + rare Suisei sound!
          [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => synthTone(f, i * 0.055, 0.42, 0.08, 'triangle'));
          if (buffers.rare) setTimeout(() => playBuf('rare', 0.45), 140);
          break;
        case 'enter': // Welcome enter sparkling chord
          [659.25, 880, 1174.66, 1318.5].forEach((f, i) => synthTone(f, i * 0.045, 0.28, 0.07, 'sine'));
          if (buffers.welcome) playBuf('welcome', 0.34);
          break;
        case 'celebrate': // Subscribe fireworks fanfare + real Suisei "Hi Honey / TSKR" voice!
          [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093].forEach((f, i) =>
            synthTone(f, i * 0.065, 0.45, 0.085, 'triangle')
          );
          [0.18, 0.46, 0.74, 1.02].forEach((d) => synthTone(1400 + Math.random() * 500, d, 0.14, 0.05, 'sine', 2400));
          if (buffers.hiHoney) setTimeout(() => playBuf('hiHoney', 0.54), 120);
          else if (buffers.rare) setTimeout(() => playBuf('rare', 0.48), 120);
          break;
        default:
          synthTone(1046.5, 0, 0.14, 0.06, 'sine');
      }
    },
  };

  let warnModal = document.getElementById('warning-modal');
  let warnImg = document.getElementById('warning-modal-img');
  if (!warnModal) {
    warnModal = document.createElement('div');
    warnModal.id = 'warning-modal';
    warnImg = document.createElement('img');
    warnImg.id = 'warning-modal-img';
    warnImg.alt = 'Suisei warning';
    warnModal.appendChild(warnImg);
    document.body.appendChild(warnModal);
  }

  let softTimer = null;
  let hardTimer = null;

  function showWarn(type) {
    clearTimeout(softTimer);
    if (warnImg) warnImg.src = type === 'soft' ? '/assets/images/warn/warn-soft.jpg' : '/assets/images/warn/warn.jpg';
    warnModal.classList.add('open');
    if (type === 'soft') softTimer = setTimeout(() => warnModal.classList.remove('open'), 3200);
  }

  function hideWarn() {
    clearTimeout(softTimer);
    clearTimeout(hardTimer);
    warnModal.classList.remove('open');
  }

  warnModal.addEventListener('click', hideWarn);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hideWarn();
      document.getElementById('easter-egg-video')?.remove();
    }
  });

  function launchEasterEggVideo() {
    const wrap = document.createElement('div');
    wrap.id = 'easter-egg-video';
    Object.assign(wrap.style, { position: 'fixed', inset: '0', zIndex: '3000', background: '#000' });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '× Close';
    Object.assign(closeBtn.style, {
      position: 'fixed', top: '16px', right: '16px', zIndex: '3001',
      padding: '8px 14px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.35)',
      background: 'rgba(0,0,0,0.75)', color: '#fff', cursor: 'pointer', fontSize: '14px',
    });
    closeBtn.addEventListener('click', () => wrap.remove());
    const iframe = document.createElement('iframe');
    Object.assign(iframe.style, { width: '100%', height: '100%', border: '0' });
    iframe.src = 'https://www.youtube.com/embed/TscaT-2aIKc?autoplay=1';
    iframe.allow = 'autoplay; fullscreen';
    iframe.setAttribute('allowfullscreen', '');
    wrap.appendChild(iframe);
    wrap.appendChild(closeBtn);
    document.body.appendChild(wrap);
  }

  let rareCounter = 0;
  let clicks = [];
  let softShown = false;

  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!prefs.enabled) return;
      if (e.target && e.target.closest('#fx-toggle, input, textarea, select')) return;

      ensureSounds();
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      const anchor = e.target && e.target.closest('a');
      if (anchor) {
        clicks = [];
        softShown = false;
        playBuf('click', 0.22);
        return;
      }

      if (warnModal.classList.contains('open')) return;

      rareCounter++;
      playBuf(rareCounter % 50 === 0 ? 'rare' : 'click', rareCounter % 50 === 0 ? 0.4 : 0.26);

      const tnow = Date.now();
      clicks.push(tnow);
      clicks = clicks.filter((t) => tnow - t <= 8000);

      if (clicks.length >= 48) {
        clicks = [];
        softShown = false;
        showWarn('hard');
        playBuf('warn', 0.75);
        const dur = (buffers.warn?.duration || 6.5) * 1000 + 200;
        hardTimer = setTimeout(() => { hideWarn(); launchEasterEggVideo(); }, dur);
      } else if (!softShown && clicks.length >= 28) {
        softShown = true;
        showWarn('soft');
      }
    },
    { passive: true }
  );

  /* ==================== 4. NEXT-GEN SUISEI SHIMEJI 2.0 (PHYSICS + DANCE + FEED + CEILING + CLONES + PET MENU) ==================== */
  const SHIMEJI_KEY = 'suisei-shimeji-v3';
  const AFFECTION_KEY = 'suisei-shimeji-affection-v1';
  const SHIMEJI_SPRITES = {
    walk1:  '/assets/images/shimeji/walk1.png',
    walk2:  '/assets/images/shimeji/walk2.png',
    climb:  '/assets/images/shimeji/climb.png',
    sit:    '/assets/images/shimeji/sit.png',
    dangle: '/assets/images/shimeji/dangle.png',
    cheer:  '/assets/images/shimeji/cheer.png',
  };
  const SHIMEJI_QUOTES = [
    'Sui-chan wa~ kyou mo kawaii!! ☄️',
    'Hi Honey~! 💙',
    'Time to solve a CTF flag~ 🚩',
    'Stellar Stellar~ ♪',
    'Otsumachi!! ✨',
    'Climbing to the top of the scoreboard!! ⭐',
    'Have you had apple juice today? 🍎',
    'Right-click me for toys & clones!! ✦',
  ];
  const DRAG_QUOTES = [
    'Waaah!! Put me down~ ><',
    'Hey!! Don’t drop Sui-chan!! ☄️',
    'Whoa— I’m flying!! ✨',
    'Ceiling cruise incoming?! ⭐',
  ];
  const AFFECTION_TIERS = [
    { min: 0,  lv: 1, title: 'New Stargazer' },
    { min: 5,  lv: 2, title: 'Comet Buddy' },
    { min: 15, lv: 3, title: 'Ringo Partner' },
    { min: 30, lv: 4, title: 'Budokan Bestie' },
    { min: 55, lv: 5, title: 'True Hoshiyomi S+' },
  ];

  function getAffection() {
    try { return Math.max(0, Number(localStorage.getItem(AFFECTION_KEY) || 0) || 0); } catch { return 0; }
  }
  function addAffection(delta = 1) {
    const next = getAffection() + delta;
    try { localStorage.setItem(AFFECTION_KEY, String(next)); } catch {}
    return next;
  }
  function getAffectionTier(pts) {
    let cur = AFFECTION_TIERS[0];
    for (const t of AFFECTION_TIERS) if (pts >= t.min) cur = t;
    return cur;
  }

  function initSuiseiShimeji() {
    let enabled = true;
    try {
      const saved = localStorage.getItem(SHIMEJI_KEY);
      if (saved === '0') enabled = false;
    } catch {}

    Object.values(SHIMEJI_SPRITES).forEach((src) => { const im = new Image(); im.src = src; });

    const PET_W = 64;
    const PET_H = 92;
    let musicPlaying = Boolean(window.suiseiDeck?.isPlaying?.());
    let chaseMode = false;
    let mouseClientX = window.innerWidth * 0.5;
    let activeSnacks = []; // [{ el, x, y }]
    let clones = [];       // Extra autonomous Mini-Sui instances (max 2 -> 3 total!)

    window.addEventListener('pointermove', (e) => {
      mouseClientX = e.clientX;
    }, { passive: true });

    /* Shared Pet Context Menu (#shm-pet-menu) */
    let petMenu = document.getElementById('shm-pet-menu');
    if (!petMenu) {
      petMenu = document.createElement('div');
      petMenu.id = 'shm-pet-menu';
      petMenu.className = 'shm-pet-menu';
      petMenu.setAttribute('role', 'menu');
      petMenu.hidden = true;
      petMenu.innerHTML = `
        <div class="shm-menu-head">
          <strong id="shm-aff-title">Lv.1 New Stargazer</strong>
          <span class="shm-aff-pts" id="shm-aff-pts">💖 0</span>
        </div>
        <button type="button" class="shm-menu-btn" data-shm-act="pat">💖 Headpat Sui-chan</button>
        <button type="button" class="shm-menu-btn" data-shm-act="feed">🍎 Feed Apple Juice</button>
        <button type="button" class="shm-menu-btn" data-shm-act="dance">💃 Idol Stage Dance</button>
        <button type="button" class="shm-menu-btn" data-shm-act="chase" id="shm-chase-btn">🏃 Chase Cursor: OFF</button>
        <button type="button" class="shm-menu-btn" data-shm-act="clone" id="shm-clone-btn">👯 Clone Mini-Sui (1/3)</button>
        <button type="button" class="shm-menu-btn" data-shm-act="clear-clones" id="shm-clear-clones-btn" hidden>🧹 Dismiss Clones</button>
        <div class="shm-menu-sep"></div>
        <button type="button" class="shm-menu-btn danger" data-shm-act="sleep">😴 Tuck to Sleep</button>
      `;
      document.body.appendChild(petMenu);
    }

    function refreshPetMenuUI() {
      const pts = getAffection();
      const tier = getAffectionTier(pts);
      const tEl = document.getElementById('shm-aff-title');
      const pEl = document.getElementById('shm-aff-pts');
      const chBtn = document.getElementById('shm-chase-btn');
      const clBtn = document.getElementById('shm-clone-btn');
      const clrBtn = document.getElementById('shm-clear-clones-btn');
      if (tEl) tEl.textContent = `Lv.${tier.lv} ${tier.title}`;
      if (pEl) pEl.textContent = `💖 ${pts}`;
      if (chBtn) chBtn.textContent = `🏃 Chase Cursor: ${chaseMode ? 'ON' : 'OFF'}`;
      if (clBtn) {
        const total = 1 + clones.length;
        clBtn.textContent = total >= 3 ? '👯 Max 3 Suiseis Active!' : `👯 Clone Mini-Sui (${total}/3)`;
        clBtn.disabled = total >= 3;
      }
      if (clrBtn) clrBtn.hidden = clones.length === 0;
    }

    function openPetMenuAt(clientX, clientY) {
      if (!petMenu) return;
      if (!petMenu.isConnected) document.body.appendChild(petMenu);
      refreshPetMenuUI();
      petMenu.hidden = false;
      const mw = 212;
      const mh = 265;
      const lx = Math.max(10, Math.min(window.innerWidth - mw - 10, clientX - mw / 2));
      const ly = Math.max(10, Math.min(window.innerHeight - mh - 10, clientY - mh - 14));
      petMenu.style.left = `${lx}px`;
      petMenu.style.top = `${ly}px`;
      window.suiseiSfx?.play('modal');
    }

    function closePetMenu() {
      if (petMenu) petMenu.hidden = true;
    }

    document.addEventListener('pointerdown', (e) => {
      if (petMenu && !petMenu.hidden && !petMenu.contains(e.target) && !e.target.closest('.shm-menu-trigger')) {
        closePetMenu();
      }
    });

    function spawnFloatingHeart(x, y, glyph = '💖') {
      const el = document.createElement('span');
      el.className = 'shm-float-em';
      el.textContent = glyph;
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1100);
    }

    /* Factory for Main Suisei + Up to 2 Autonomous Clones */
    function createShimejiUnit(isMain, initX, initY) {
      let el = isMain ? document.getElementById('suisei-shimeji') : null;
      if (!el) {
        el = document.createElement('div');
        el.id = isMain ? 'suisei-shimeji' : `suisei-shimeji-clone-${Date.now()}-${Math.floor(Math.random() * 999)}`;
        el.className = isMain ? 'shm-unit is-main' : 'shm-unit is-clone';
        el.innerHTML = `
          <div class="shm-stage-glow" aria-hidden="true"></div>
          <div class="shm-bubble"></div>
          <div class="shm-prop" aria-hidden="true"></div>
          <div class="shm-zzz" aria-hidden="true">♪</div>
          <button type="button" class="shm-menu-trigger" title="Pet Menu (Right-click)" aria-label="Suisei Shimeji Menu">✦</button>
          <button type="button" class="shm-hide" title="${isMain ? 'Tuck Shimeji to sleep' : 'Dismiss clone'}" aria-label="Hide Shimeji">×</button>
          <img class="shm-sprite" src="${SHIMEJI_SPRITES.walk1}" alt="Suisei Shimeji" draggable="false" />
        `;
        document.body.appendChild(el);
      } else {
        el.classList.add('shm-unit', 'is-main');
      }

      const bubble = el.querySelector('.shm-bubble');
      const propEl = el.querySelector('.shm-prop');
      const zzzEl = el.querySelector('.shm-zzz');
      const spriteEl = el.querySelector('.shm-sprite');
      const hideBtn = el.querySelector('.shm-hide');
      const menuBtn = el.querySelector('.shm-menu-trigger');

      const u = {
        isMain,
        el,
        destroyed: false,
        x: initX,
        y: initY,
        vx: 0,
        vy: 0,
        dir: Math.random() < 0.5 ? 1 : -1,
        state: 'walk', // 'walk' | 'sit' | 'nap' | 'cheer' | 'dance' | 'eat' | 'climb_left' | 'climb_right' | 'ceiling' | 'fall' | 'drag'
        climbDir: -1,
        stateUntil: now() + 3400,
        danceForcedUntil: 0,
        frameTimer: 0,
        walkFrame: 0,
        curPose: 'walk1',
        dragging: false,
        moved: false,
        offX: 0,
        offY: 0,
        lastDragX: 0,
        lastDragY: 0,
        swayDeg: 0,
        bubbleTimer: null,
        qIdx: Math.floor(Math.random() * SHIMEJI_QUOTES.length),
        targetSnack: null,
      };

      u.setPose = (pose) => {
        if (u.curPose === pose || !spriteEl) return;
        u.curPose = pose;
        spriteEl.src = SHIMEJI_SPRITES[pose] || SHIMEJI_SPRITES.walk1;
      };

      u.setProp = (glyph) => {
        if (!propEl) return;
        propEl.textContent = glyph || '';
        propEl.classList.toggle('show', Boolean(glyph));
      };

      u.say = (txt, ms = 2500) => {
        if (!bubble) return;
        bubble.textContent = txt || SHIMEJI_QUOTES[u.qIdx++ % SHIMEJI_QUOTES.length];
        bubble.classList.add('show');
        clearTimeout(u.bubbleTimer);
        u.bubbleTimer = setTimeout(() => bubble.classList.remove('show'), ms);
      };

      u.squish = () => {
        el.classList.remove('squish');
        void el.offsetWidth;
        el.classList.add('squish');
      };

      u.headpat = (cx, cy, silent = false) => {
        u.state = 'cheer';
        u.vy = -0.52;
        u.vx = u.dir * 0.08;
        u.stateUntil = now() + 1350;
        u.setPose('cheer');
        u.setProp('💙');
        const pts = addAffection(1);
        window.suiseiAchievements?.unlock('shimeji-buddy');
        if (!silent) {
          u.say(pts % 5 === 0 ? `Affection Lv.${getAffectionTier(pts).lv}!! Love you Hoshiyomi!! 💖` : undefined, 2600);
          window.suiseiSfx?.play('model');
        }
        const px = cx ?? u.x + PET_W / 2;
        const py = cy ?? u.y + 18;
        spawnFloatingHeart(px, py - 10, pick(['💖', '💙', '☄️', '✨']));
        window.burstSparklesAt?.(px, py, 16);
        setTimeout(() => { if (u.state !== 'eat') u.setProp(''); }, 1400);
      };

      u.startDance = (durMs = 5200, announce = true) => {
        const floorY = Math.max(8, window.innerHeight - PET_H - 4);
        if (u.y < floorY - 30) {
          u.state = 'fall';
        } else {
          u.y = floorY;
          u.state = 'dance';
        }
        u.danceForcedUntil = now() + durMs;
        u.stateUntil = now() + durMs;
        u.setPose('cheer');
        u.setProp('🎤');
        if (announce) {
          u.say('♪ Stellar Stellar~ Idol Dance!! ☄️✨', 2600);
          window.suiseiSfx?.play('penlight');
        }
        window.burstSparklesAt?.(u.x + PET_W / 2, u.y + 24, 18);
      };

      u.destroy = () => {
        u.destroyed = true;
        el.remove();
      };

      hideBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        closePetMenu();
        if (isMain) {
          setShimejiEnabled(false, { toast: true });
        } else {
          window.burstSparklesAt?.(u.x + PET_W / 2, u.y + 30, 12);
          u.destroy();
          clones = clones.filter((c) => c !== u);
          refreshPetMenuUI();
        }
      });

      menuBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        openPetMenuAt(e.clientX, e.clientY);
      });

      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openPetMenuAt(e.clientX, e.clientY);
      });

      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.target.closest('.shm-hide, .shm-menu-trigger')) return;
        closePetMenu();
        u.dragging = true;
        u.moved = false;
        u.state = 'drag';
        u.vx = 0;
        u.vy = 0;
        u.setProp('');
        const r = el.getBoundingClientRect();
        u.offX = e.clientX - r.left;
        u.offY = e.clientY - r.top;
        u.lastDragX = e.clientX;
        u.lastDragY = e.clientY;
        el.classList.add('dragging');
        el.classList.remove('is-sitting', 'is-climbing', 'is-walking', 'is-dancing', 'is-ceiling', 'is-napping');
        u.setPose('dangle');
        el.setPointerCapture?.(e.pointerId);
      });

      window.addEventListener('pointermove', (e) => {
        if (!u.dragging || u.destroyed) return;
        const dx = e.clientX - u.lastDragX;
        const dy = e.clientY - u.lastDragY;
        if (Math.hypot(dx, dy) > 3) {
          if (!u.moved) u.say(pick(DRAG_QUOTES), 2000);
          u.moved = true;
        }
        u.vx = Math.max(-0.95, Math.min(0.95, dx * 0.036));
        u.vy = Math.max(-0.95, Math.min(0.95, dy * 0.036));
        u.swayDeg = Math.max(-26, Math.min(26, -dx * 1.45));
        u.lastDragX = e.clientX;
        u.lastDragY = e.clientY;
        u.x = Math.max(0, Math.min(window.innerWidth - PET_W, e.clientX - u.offX));
        u.y = Math.max(6, Math.min(window.innerHeight - PET_H, e.clientY - u.offY));
      });

      window.addEventListener('pointerup', (e) => {
        if (!u.dragging || u.destroyed) return;
        u.dragging = false;
        u.swayDeg = 0;
        el.classList.remove('dragging');
        if (!u.moved) {
          u.headpat(e.clientX, e.clientY, false);
        } else {
          const floorY = window.innerHeight - PET_H - 4;
          if (u.y <= 34) {
            u.y = 6;
            u.state = 'ceiling';
            u.stateUntil = now() + rng(3200, 6000);
            u.say('Hanging from the ceiling!! ⭐', 2000);
          } else if (u.y < floorY - 12) {
            u.state = 'fall';
            u.setPose('dangle');
          } else {
            u.y = floorY;
            u.state = 'walk';
            u.stateUntil = now() + 2600;
            u.squish();
          }
        }
      });

      u.tick = (t, dt) => {
        if (u.destroyed) return;
        const floorY = Math.max(8, window.innerHeight - PET_H - 4);
        const maxRightX = Math.max(2, window.innerWidth - PET_W - 2);
        const minLeftX = 2;
        if (u.x > maxRightX) u.x = maxRightX;
        if (u.y > floorY) u.y = floorY;

        const wantMusicDance = (musicPlaying || t < u.danceForcedUntil) && u.y >= floorY - 6 && !u.dragging && u.state !== 'eat' && u.state !== 'cheer' && !chaseMode && !activeSnacks.length;

        if (u.state === 'drag') {
          u.swayDeg *= 0.86;
        } else if (u.state === 'fall') {
          u.vy += 0.0018 * dt;
          u.x += u.vx * dt;
          u.y += u.vy * dt;
          u.vx *= 0.992;
          u.setPose('dangle');

          if (u.y <= 6 && u.vy < 0) {
            u.y = 6; u.vy = 0; u.vx = 0;
            u.state = 'ceiling';
            u.stateUntil = t + rng(3000, 5600);
            u.say('Grabbed the ceiling!! ☄️', 1800);
          } else if (u.x <= minLeftX && u.y < floorY - 50) {
            u.x = minLeftX;
            if (Math.abs(u.vx) > 0.42) {
              u.vx = Math.abs(u.vx) * 0.65; // Fun elastic wall bounce!
              window.burstSparklesAt?.(minLeftX + 10, u.y + 40, 8);
            } else {
              u.vx = 0; u.vy = 0; u.state = 'climb_left'; u.climbDir = -1; u.stateUntil = t + rng(3000, 5600);
              u.say('Caught the wall!! ☄️', 1700);
            }
          } else if (u.x >= maxRightX && u.y < floorY - 50) {
            u.x = maxRightX;
            if (Math.abs(u.vx) > 0.42) {
              u.vx = -Math.abs(u.vx) * 0.65;
              window.burstSparklesAt?.(maxRightX + PET_W - 10, u.y + 40, 8);
            } else {
              u.vx = 0; u.vy = 0; u.state = 'climb_right'; u.climbDir = -1; u.stateUntil = t + rng(3000, 5600);
              u.say('Caught the wall!! ☄️', 1700);
            }
          } else if (u.y >= floorY) {
            u.y = floorY; u.vx = 0; u.vy = 0;
            u.squish();
            window.burstSparklesAt?.(u.x + PET_W / 2, floorY + PET_H - 8, 8);
            u.state = wantMusicDance ? 'dance' : 'sit';
            u.setPose(wantMusicDance ? 'cheer' : 'sit');
            u.stateUntil = t + rng(1800, 3200);
          }
        } else if (u.state === 'ceiling') {
          u.y = 6;
          u.x += u.dir * 0.056 * dt;
          u.setPose('dangle');
          if (u.x <= minLeftX) {
            u.x = minLeftX;
            u.state = 'climb_left'; u.climbDir = 1; u.stateUntil = t + rng(2600, 4800);
          } else if (u.x >= maxRightX) {
            u.x = maxRightX;
            u.state = 'climb_right'; u.climbDir = 1; u.stateUntil = t + rng(2600, 4800);
          } else if (t >= u.stateUntil) {
            u.state = 'fall';
            u.vx = u.dir * 0.12;
            u.vy = 0.05;
            u.say('Parachute drop~ ☄️✨', 1700);
            window.burstSparklesAt?.(u.x + PET_W / 2, 24, 12);
          }
        } else if (u.state === 'cheer') {
          u.vy += 0.0016 * dt;
          u.x = Math.max(minLeftX, Math.min(maxRightX, u.x + u.vx * dt));
          u.y += u.vy * dt;
          if (u.y >= floorY) {
            u.y = floorY; u.vy = 0; u.vx = 0;
            u.squish();
          }
          u.setPose('cheer');
          if (t >= u.stateUntil && u.y >= floorY) {
            u.state = wantMusicDance ? 'dance' : 'walk';
            u.stateUntil = t + rng(3200, 6000);
          }
        } else if (u.state === 'eat') {
          u.y = floorY;
          u.setPose('sit');
          u.setProp('🧃');
          if (t >= u.stateUntil) {
            u.setProp('');
            u.state = 'walk';
            u.stateUntil = t + rng(3000, 5500);
          }
        } else if (u.state === 'dance') {
          u.y = floorY;
          u.frameTimer += dt;
          if (u.frameTimer >= 360) {
            u.frameTimer = 0;
            u.walkFrame = 1 - u.walkFrame;
            u.setPose(u.walkFrame === 0 ? 'cheer' : 'walk2');
            if (Math.random() < 0.25) u.dir *= -1;
            if (Math.random() < 0.35) spawnFloatingHeart(u.x + PET_W / 2, u.y + 6, pick(['♪', '♫', '★', '☄️']));
          }
          if (!musicPlaying && t >= u.danceForcedUntil) {
            u.setProp('');
            u.state = 'walk';
            u.stateUntil = t + rng(3200, 6000);
          }
        } else if (u.state === 'climb_left' || u.state === 'climb_right') {
          const isLeft = u.state === 'climb_left';
          u.x = isLeft ? minLeftX : maxRightX;
          u.dir = isLeft ? -1 : 1;
          u.y += u.climbDir * 0.056 * dt;
          u.setPose('climb');

          if (u.y <= 14) {
            u.y = 6;
            if (Math.random() < 0.58) {
              // Transition smoothly onto the CEILING bar!
              u.state = 'ceiling';
              u.dir = isLeft ? 1 : -1;
              u.stateUntil = t + rng(3200, 6400);
              u.say('Ceiling patrol~ ⭐', 1800);
            } else {
              u.state = 'fall';
              u.vx = isLeft ? rng(0.18, 0.32) : -rng(0.18, 0.32);
              u.vy = -0.32;
              u.dir = isLeft ? 1 : -1;
              u.say('Weeeee~ ☄️✨', 1700);
              window.burstSparklesAt?.(u.x + PET_W / 2, u.y + 30, 12);
            }
          } else if (u.y >= floorY) {
            u.y = floorY;
            u.dir = isLeft ? 1 : -1;
            u.state = 'walk';
            u.stateUntil = t + rng(3000, 6000);
          } else if (t >= u.stateUntil) {
            if (Math.random() < 0.52) {
              u.state = 'fall';
              u.vx = isLeft ? rng(0.14, 0.28) : -rng(0.14, 0.28);
              u.vy = -0.28;
              u.dir = isLeft ? 1 : -1;
            } else {
              u.climbDir *= -1;
              u.stateUntil = t + rng(2200, 4200);
            }
          }
        } else if (u.state === 'sit' || u.state === 'nap') {
          u.y = floorY;
          u.setPose('sit');
          if (zzzEl) zzzEl.textContent = u.state === 'nap' ? 'Zzz' : '♪';
          if (wantMusicDance) {
            u.state = 'dance';
            u.setProp('🎤');
          } else if (activeSnacks.length || chaseMode) {
            u.state = 'walk';
          } else if (t >= u.stateUntil) {
            const roll = Math.random();
            if (u.state === 'sit' && roll < 0.24) {
              u.state = 'nap';
              u.stateUntil = t + rng(3800, 6800);
              u.say('Zzz… dreaming of Budokan… 💤', 2200);
            } else if (roll < 0.34) {
              // Rare funny Suicopath golden-axe easter egg!
              u.setProp('🪓');
              u.say('Hi Honey~ Finish that write-up! 🪓💙', 2800);
              u.state = 'cheer';
              u.vy = -0.36;
              u.stateUntil = t + 1400;
              setTimeout(() => { if (u.state !== 'eat') u.setProp(''); }, 2500);
            } else {
              u.state = 'walk';
              if (Math.random() < 0.5) u.dir *= -1;
              u.stateUntil = t + rng(3400, 7200);
            }
          }
        } else {
          // Floor walking (with Apple Juice seeking & Cursor-Chase priority!)
          u.y = floorY;
          if (activeSnacks.length) {
            const snack = activeSnacks[0];
            const dist = snack.x - (u.x + PET_W / 2);
            u.dir = dist >= 0 ? 1 : -1;
            if (Math.abs(dist) < 28) {
              // Reached Apple Juice! Drink happily!
              snack.el.remove();
              activeSnacks.shift();
              u.state = 'eat';
              u.stateUntil = t + 3200;
              u.setPose('sit');
              u.setProp('🧃');
              addAffection(2);
              window.suiseiAchievements?.unlock('shimeji-buddy');
              u.say('Yum!! Ringo juice is the best!! 🍎💖', 2800);
              spawnFloatingHeart(u.x + PET_W / 2, u.y - 6, '💖');
              window.suiseiSfx?.play('pop');
              window.burstSparklesAt?.(u.x + PET_W / 2, u.y + 30, 14);
            } else {
              u.x += u.dir * 0.14 * dt; // Excited sprint toward apple juice!
            }
          } else if (chaseMode) {
            const dist = mouseClientX - (u.x + PET_W / 2);
            if (Math.abs(dist) > 36) {
              u.dir = dist >= 0 ? 1 : -1;
              u.x += u.dir * 0.135 * dt;
            } else {
              u.setPose('cheer');
            }
          } else if (wantMusicDance) {
            u.state = 'dance';
            u.setProp('🎤');
          } else {
            u.x += u.dir * 0.068 * dt;
          }

          u.frameTimer += dt;
          const stepRate = (activeSnacks.length || chaseMode) ? 130 : 220;
          if (u.frameTimer >= stepRate && u.state === 'walk') {
            u.frameTimer = 0;
            u.walkFrame = 1 - u.walkFrame;
            u.setPose(u.walkFrame === 0 ? 'walk1' : 'walk2');
          }

          if (!activeSnacks.length && !chaseMode) {
            if (u.x <= minLeftX) {
              u.x = minLeftX;
              if (Math.random() < 0.72) {
                u.state = 'climb_left'; u.climbDir = -1; u.stateUntil = t + rng(3600, 7000);
                u.say('Climbing up~ ☄️', 1700);
              } else u.dir = 1;
            } else if (u.x >= maxRightX) {
              u.x = maxRightX;
              if (Math.random() < 0.72) {
                u.state = 'climb_right'; u.climbDir = -1; u.stateUntil = t + rng(3600, 7000);
                u.say('Climbing up~ ☄️', 1700);
              } else u.dir = -1;
            } else if (t >= u.stateUntil) {
              const roll = Math.random();
              if (roll < 0.48) {
                u.state = 'sit'; u.setPose('sit'); u.stateUntil = t + rng(2600, 5600);
              } else if (roll < 0.68) {
                u.headpat(u.x + PET_W / 2, u.y + 20, true);
              } else {
                u.dir *= -1; u.stateUntil = t + rng(2800, 6200);
              }
            }
          }
        }

        el.classList.toggle('is-walking', u.state === 'walk');
        el.classList.toggle('is-climbing', u.state === 'climb_left' || u.state === 'climb_right');
        el.classList.toggle('is-ceiling', u.state === 'ceiling');
        el.classList.toggle('is-sitting', u.state === 'sit' || u.state === 'eat');
        el.classList.toggle('is-napping', u.state === 'nap');
        el.classList.toggle('is-dancing', u.state === 'dance');
        el.classList.toggle('facing-left', u.dir < 0);
        el.style.transform = `translate3d(${u.x.toFixed(1)}px, ${u.y.toFixed(1)}px, 0) rotate(${u.swayDeg.toFixed(1)}deg)`;
      };

      el.style.transform = `translate3d(${u.x.toFixed(1)}px, ${u.y.toFixed(1)}px, 0)`;
      return u;
    }

    const mainPet = createShimejiUnit(
      true,
      Math.max(40, Math.min(window.innerWidth - 160, window.innerWidth * 0.25)),
      window.innerHeight - PET_H - 4
    );

    const showShimejiSleepToast = () => {
      let el = document.getElementById('shm-sleep-toast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'shm-sleep-toast';
        el.className = 'shm-sleep-toast';
        document.body.appendChild(el);
      }
      el.textContent = '🐾 Suisei Shimeji sleeping — click 🐾 in header or footer anytime to wake her!';
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 3600);
    };

    const syncShimejiVis = () => {
      if (mainPet.el && !mainPet.el.isConnected && document.body) document.body.appendChild(mainPet.el);
      mainPet.el.classList.toggle('is-hidden', !enabled);
      clones.forEach((c) => {
        if (c.el && !c.el.isConnected && document.body) document.body.appendChild(c.el);
        c.el.classList.toggle('is-hidden', !enabled);
      });
      const footBtn = document.getElementById('toggle-shimeji-btn');
      if (footBtn) {
        footBtn.classList.toggle('is-on', enabled);
        footBtn.setAttribute('aria-pressed', String(enabled));
      }
      const hdrBtn = document.getElementById('header-shimeji-btn');
      if (hdrBtn) {
        hdrBtn.classList.toggle('is-active', enabled);
        hdrBtn.setAttribute('aria-pressed', String(enabled));
        hdrBtn.title = enabled ? 'Suisei Shimeji: ON (right-click her for Pet Menu!)' : 'Suisei Shimeji: OFF (click to summon!)';
      }
    };

    const summonDrop = () => {
      mainPet.x = Math.max(24, Math.min(window.innerWidth - PET_W - 24, window.innerWidth * 0.35));
      mainPet.y = Math.max(60, window.innerHeight - PET_H - 160);
      mainPet.vx = 0.08;
      mainPet.vy = -0.18;
      mainPet.state = 'fall';
      mainPet.setPose('dangle');
      mainPet.say('Sui-chan wa~ kyou mo kawaii!! ☄️', 2400);
    };

    const setShimejiEnabled = (next, opts = {}) => {
      enabled = Boolean(next);
      try { localStorage.setItem(SHIMEJI_KEY, enabled ? '1' : '0'); } catch {}
      syncShimejiVis();
      if (enabled) {
        if (opts.summon !== false) summonDrop();
        window.suiseiSfx?.play('pop');
      } else {
        closePetMenu();
        if (opts.toast) {
          showShimejiSleepToast();
          window.suiseiSfx?.play('unpop');
        }
      }
    };

    function feedAppleJuice() {
      if (!enabled) setShimejiEnabled(true, { summon: false });
      const sx = Math.max(48, Math.min(window.innerWidth - 70, rng(90, window.innerWidth - 110)));
      const sy = window.innerHeight - 42;
      const el = document.createElement('div');
      el.className = 'shm-snack';
      el.textContent = '🧃';
      el.title = 'Suisei’s Apple Juice!';
      el.style.left = `${sx}px`;
      el.style.top = `${sy}px`;
      document.body.appendChild(el);
      activeSnacks.push({ el, x: sx + 14, y: sy });
      mainPet.say('Ringo juice spotted!! 🍎✨', 2200);
      window.suiseiSfx?.play('pop');
      window.burstSparklesAt?.(sx + 14, sy + 10, 12);
    }

    function spawnClone() {
      if (!enabled) setShimejiEnabled(true, { summon: false });
      if (clones.length >= 2) {
        mainPet.say('3 Suiseis is full Budokan power!! ☄️', 2200);
        return;
      }
      const cx = Math.max(36, Math.min(window.innerWidth - PET_W - 36, mainPet.x + (clones.length === 0 ? 72 : -72)));
      const cy = Math.max(80, mainPet.y - 110);
      const c = createShimejiUnit(false, cx, cy);
      c.state = 'fall';
      c.vy = -0.22;
      c.vx = clones.length === 0 ? 0.14 : -0.14;
      c.say(clones.length === 0 ? 'Mini-Sui #2 reporting!! ✨' : 'Trio Comet Idol Unit!! ☄️💙', 2400);
      clones.push(c);
      window.burstSparklesAt?.(cx + PET_W / 2, cy + 30, 18);
      window.suiseiSfx?.play('outfit');
      refreshPetMenuUI();
    }

    function clearClones() {
      clones.forEach((c) => {
        window.burstSparklesAt?.(c.x + PET_W / 2, c.y + 30, 10);
        c.destroy();
      });
      clones = [];
      refreshPetMenuUI();
    }

    /* Wire Pet Menu buttons */
    petMenu?.querySelectorAll('[data-shm-act]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.getAttribute('data-shm-act');
        if (act === 'pat') {
          mainPet.headpat();
          clones.forEach((c) => c.headpat(undefined, undefined, true));
          refreshPetMenuUI();
        } else if (act === 'feed') {
          feedAppleJuice();
          closePetMenu();
        } else if (act === 'dance') {
          mainPet.startDance(5600, true);
          clones.forEach((c) => c.startDance(5600, false));
          closePetMenu();
        } else if (act === 'chase') {
          chaseMode = !chaseMode;
          mainPet.say(chaseMode ? 'Chasing your cursor!! Catch me~ 🏃✨' : 'Back to strolling~ 💙', 2200);
          refreshPetMenuUI();
          window.suiseiSfx?.play(chaseMode ? 'pop' : 'unpop');
        } else if (act === 'clone') {
          spawnClone();
        } else if (act === 'clear-clones') {
          clearClones();
          closePetMenu();
        } else if (act === 'sleep') {
          setShimejiEnabled(false, { toast: true });
        }
      });
    });

    /* Listen to Music Deck play/pause so Shimeji dances automatically to Suisei songs! */
    window.addEventListener('suisei:music-state', (ev) => {
      const next = Boolean(ev?.detail?.playing);
      if (next && !musicPlaying && enabled) {
        mainPet.say('♪ Ooh, my song is on!! Let’s dance!! ☄️', 2500);
      }
      musicPlaying = next;
    });

    window.toggleSuiseiShimeji = () => setShimejiEnabled(!enabled, { summon: true });
    window.setSuiseiShimeji = setShimejiEnabled;
    window.suiseiShimeji = {
      headpat: () => { if (!enabled) setShimejiEnabled(true, { summon: false }); mainPet.headpat(); },
      dance: () => { if (!enabled) setShimejiEnabled(true, { summon: false }); mainPet.startDance(5800, true); clones.forEach((c) => c.startDance(5800, false)); },
      feed: feedAppleJuice,
      clone: spawnClone,
      clearClones,
      toggleChase: () => { chaseMode = !chaseMode; mainPet.say(chaseMode ? 'Cursor chase ON!! 🏃' : 'Cursor chase OFF 💙', 2000); },
      getAffection,
    };

    syncShimejiVis();

    const bindToggleBtns = () => {
      syncShimejiVis();
      ['toggle-shimeji-btn', 'header-shimeji-btn'].forEach((id) => {
        const btn = document.getElementById(id);
        if (btn && !btn.dataset.shmBound) {
          btn.dataset.shmBound = '1';
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            setShimejiEnabled(!enabled, { summon: true });
          });
        }
      });
    };
    document.addEventListener('astro:after-swap', syncShimejiVis);
    document.addEventListener('astro:page-load', bindToggleBtns);
    bindToggleBtns();

    window.addEventListener('resize', () => {
      [mainPet, ...clones].forEach((u) => {
        u.x = Math.max(2, Math.min(Math.max(2, window.innerWidth - PET_W - 2), u.x));
        u.y = Math.max(6, Math.min(Math.max(6, window.innerHeight - PET_H - 4), u.y));
      });
    });

    let lastStep = now();
    function tickAllShimeji() {
      const t = now();
      const dt = Math.min(40, t - lastStep);
      lastStep = t;
      if (enabled && !document.body.classList.contains('modal-open')) {
        mainPet.tick(t, dt);
        for (const c of clones) c.tick(t, dt);
      }
      requestAnimationFrame(tickAllShimeji);
    }
    requestAnimationFrame(tickAllShimeji);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSuiseiShimeji, { once: true });
  } else {
    initSuiseiShimeji();
  }
})();
