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

  window.suiseiSfx = {
    play(kind = 'chime') {
      if (!prefs.enabled) return;
      ensureSounds();
      if (!audioCtx) return;
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      switch (kind) {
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
        case 'celebrate': // Subscribe fireworks fanfare + cute Suisei rare voice!
          [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093].forEach((f, i) =>
            synthTone(f, i * 0.065, 0.45, 0.085, 'triangle')
          );
          [0.18, 0.46, 0.74, 1.02].forEach((d) => synthTone(1400 + Math.random() * 500, d, 0.14, 0.05, 'sine', 2400));
          if (buffers.rare) setTimeout(() => playBuf('rare', 0.48), 120);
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
})();
