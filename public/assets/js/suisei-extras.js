/* ============================================================================
 * SuiiKawaii Extras Engine:
 * - Spotlight Hover Borders (.holo-card)
 * - In-Browser CTF Swiss-Army Toolbox (Codec / JWT / WebCrypto Hash / XOR)
 * - Solved Progress Tracker across Posts, Home Tracks & Series Pages
 * - GitHub-Style Activity Heatmap Renderer
 * - Enhanced Code Blocks (Line Numbers + Wrap Toggle) + Font Size Comfort
 * - Hoshiyomi Achievement Badges (8 collectibles) + Konami Supernova Easter Egg
 * - Password-Manager-Friendly Author Sign-In Modal
 * ============================================================================ */
(() => {
  if (window.__suiseiExtrasLoaded) return;
  window.__suiseiExtrasLoaded = true;

  const SOLVED_KEY = 'sui-solved-posts-v1';
  const BOOKMARKS_KEY = 'sui-bookmarks-v1';
  const ACH_KEY = 'sui-achievements-v1';
  const FONT_KEY = 'sui-prose-scale-v1';
  const SYNC_CODE_KEY = 'sui-cloud-sync-code-v1';

  function getApiBase() {
    return (document.body?.getAttribute('data-community-api') || '').replace(/\/+$/, '');
  }

  /* ==================== 1. HOSHIYOMI ACHIEVEMENTS ==================== */
  const BADGES = [
    { id: 'comet-visitor', icon: '☄️', name: 'Starlight Arrival', desc: 'Step onto the SuiiKawaii stage' },
    { id: 'music-lover', icon: '🎧', name: 'Still Still Stellar', desc: 'Play a track on the Suisei Music Deck' },
    { id: 'shimeji-buddy', icon: '🐾', name: 'Shimeji Friend', desc: 'Pat Sui-chan or the mini Shimeji' },
    { id: 'flag-hunter', icon: '🚩', name: 'Flag Hunter', desc: 'Mark your first CTF write-up Solved' },
    { id: 'cyberchef-mage', icon: '🧰', name: 'CyberChef Mage', desc: 'Decode or hash inside the CTF Toolbox' },
    { id: 'fortune-seeker', icon: '🔮', name: 'Lucky Star', desc: 'Draw a Stellar Fortune Omikuji' },
    { id: 'super-hoshiyomi', icon: '💙', name: 'Super Hoshiyomi', desc: 'Send 5+ cheers to Sui-chan' },
    { id: 'tetris-star', icon: '🧱', name: 'Tetris Star', desc: 'Clear lines in Suisei Prism Tetris' },
    { id: 'konami-comet', icon: '🌠', name: 'Supernova Secret', desc: 'Unlock the Konami Code meteor shower' },
  ];

  function getUnlockedMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(ACH_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  function showAchievementToast(badge) {
    let stack = document.getElementById('sui-ach-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'sui-ach-stack';
      stack.className = 'sui-ach-stack';
      document.body.appendChild(stack);
    }
    const card = document.createElement('div');
    card.className = 'sui-ach-toast';
    const ic = document.createElement('span');
    ic.className = 'ach-ic';
    ic.textContent = badge.icon;
    const copy = document.createElement('div');
    copy.className = 'ach-copy';
    const kicker = document.createElement('span');
    kicker.className = 'ach-kicker';
    kicker.textContent = 'ACHIEVEMENT UNLOCKED ✦';
    const title = document.createElement('strong');
    title.textContent = badge.name;
    const sub = document.createElement('small');
    sub.textContent = badge.desc;
    copy.append(kicker, title, sub);
    card.append(ic, copy);
    stack.appendChild(card);
    setTimeout(() => card.classList.add('out'), 3600);
    setTimeout(() => card.remove(), 4000);
  }

  function unlockAchievement(id, silent = false) {
    const badge = BADGES.find((b) => b.id === id);
    if (!badge) return false;
    const map = getUnlockedMap();
    if (map[id]) return false;
    map[id] = new Date().toISOString();
    try {
      localStorage.setItem(ACH_KEY, JSON.stringify(map));
    } catch {}
    if (!silent) {
      showAchievementToast(badge);
      window.suiseiSfx?.play('celebrate');
    }
    renderAchievementWall();
    scheduleAutoCloudPush();
    return true;
  }

  function renderAchievementWall() {
    const grid = document.getElementById('hoshiyomi-badge-grid');
    const counter = document.getElementById('hoshiyomi-badge-count');
    if (!grid) return;
    const map = getUnlockedMap();
    const unlockedCount = BADGES.filter((b) => Boolean(map[b.id])).length;
    if (counter) counter.textContent = `${unlockedCount} / ${BADGES.length} unlocked`;

    grid.textContent = '';
    BADGES.forEach((b) => {
      const done = Boolean(map[b.id]);
      const card = document.createElement('div');
      card.className = `ach-card holo-card ${done ? 'is-unlocked' : 'is-locked'}`;
      const ic = document.createElement('span');
      ic.className = 'ach-card-ic';
      ic.textContent = done ? b.icon : '🔒';
      const body = document.createElement('div');
      body.className = 'ach-card-body';
      const name = document.createElement('strong');
      name.textContent = b.name;
      const desc = document.createElement('span');
      desc.textContent = b.desc;
      body.append(name, desc);
      card.append(ic, body);
      grid.appendChild(card);
    });
  }

  window.suiseiAchievements = {
    unlock: unlockAchievement,
    list: () => BADGES,
    getUnlocked: getUnlockedMap,
    render: renderAchievementWall,
  };

  // Unlock first arrival badge silently on first load
  unlockAchievement('comet-visitor', true);

  /* ==================== 2. KONAMI CODE SUPERNOVA EASTER EGG ==================== */
  const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  let konamiPos = 0;

  document.addEventListener('keydown', (e) => {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === KONAMI[konamiPos]) {
      konamiPos++;
      if (konamiPos === KONAMI.length) {
        konamiPos = 0;
        triggerSupernovaEasterEgg();
      }
    } else {
      konamiPos = key === KONAMI[0] ? 1 : 0;
    }

    // Global keyboard shortcuts (skip when focused inside form inputs)
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable;
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 't') {
        e.preventDefault();
        window.openCtfToolbox?.();
      } else if (k === 'm') {
        e.preventDefault();
        document.getElementById('dock-playpause-btn')?.click();
      } else if (k === 'j') {
        const nextLink = document.querySelector('.series-nav-link.next');
        if (nextLink) { e.preventDefault(); nextLink.click(); }
      } else if (k === 'k') {
        const prevLink = document.querySelector('.series-nav-link.prev');
        if (prevLink) { e.preventDefault(); prevLink.click(); }
      }
    } else if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/') {
      e.preventDefault();
      document.getElementById('open-search')?.click();
    }
  });

  function triggerSupernovaEasterEgg() {
    unlockAchievement('konami-comet');
    window.triggerCometShower?.();
    window.togglePenlightMode?.();
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < 6; i++) {
      setTimeout(() => {
        window.launchSuiseiFireworks?.(w * (0.18 + Math.random() * 0.64), h * (0.2 + Math.random() * 0.45), 4);
      }, i * 260);
    }
  }

  /* ==================== 3. MOUSE SPOTLIGHT BORDER ON .holo-card ==================== */
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let activeCard = null;
    document.addEventListener('pointermove', (e) => {
      const card = e.target?.closest?.('.holo-card');
      if (activeCard && activeCard !== card) {
        activeCard.style.removeProperty('--spot-x');
        activeCard.style.removeProperty('--spot-y');
        activeCard = null;
      }
      if (!card) return;
      activeCard = card;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--spot-x', `${(e.clientX - rect.left).toFixed(0)}px`);
      card.style.setProperty('--spot-y', `${(e.clientY - rect.top).toFixed(0)}px`);
    }, { passive: true });
  }

  /* ==================== 4. SOLVED PROGRESS TRACKER ==================== */
  function getSolvedSet() {
    try {
      const arr = JSON.parse(localStorage.getItem(SOLVED_KEY) || '[]');
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveSolvedSet(set) {
    try {
      localStorage.setItem(SOLVED_KEY, JSON.stringify([...set]));
    } catch {}
  }

  function getBookmarkSet() {
    try {
      const arr = JSON.parse(localStorage.getItem(BOOKMARKS_KEY) || '[]');
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveBookmarkSet(set) {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify([...set]));
    } catch {}
  }

  function notifyProgressChanged() {
    window.dispatchEvent(new CustomEvent('suisei:progress-changed'));
  }

  function toggleBookmark(slug, originEl) {
    if (!slug) return false;
    const set = getBookmarkSet();
    const nowSaved = !set.has(slug);
    if (nowSaved) set.add(slug);
    else set.delete(slug);
    saveBookmarkSet(set);
    syncBookmarkUI();
    notifyProgressChanged();
    scheduleAutoCloudPush();
    if (nowSaved) {
      window.suiseiSfx?.play('pop');
      if (originEl) {
        const r = originEl.getBoundingClientRect();
        window.burstSparklesAt?.(r.left + r.width / 2, r.top + r.height / 2, 12);
      }
    } else {
      window.suiseiSfx?.play('unpop');
    }
    return nowSaved;
  }

  function syncBookmarkUI() {
    const bset = getBookmarkSet();
    const postBm = document.getElementById('post-bookmark-btn');
    if (postBm) {
      const slug = postBm.getAttribute('data-bookmark-slug') || '';
      const saved = bset.has(slug);
      postBm.classList.toggle('is-saved', saved);
      postBm.setAttribute('aria-pressed', String(saved));
      postBm.textContent = saved ? '★ Saved' : '☆ Save';
    }
    document.querySelectorAll('[data-row-bookmark]').forEach((btn) => {
      const slug = btn.getAttribute('data-row-bookmark') || '';
      const saved = bset.has(slug);
      btn.classList.toggle('is-saved', saved);
      btn.setAttribute('aria-pressed', String(saved));
      btn.textContent = saved ? '★' : '☆';
      btn.title = saved ? 'Saved to Read Later (click to remove)' : 'Save to Read Later';
    });
    const aboutSaved = document.getElementById('about-saved-cnt');
    if (aboutSaved) aboutSaved.textContent = String(bset.size);
    const hdrSaved = document.getElementById('saved-filter-cnt');
    if (hdrSaved) hdrSaved.textContent = bset.size ? ` (${bset.size})` : '';
  }

  window.suiseiBookmarks = {
    getSet: getBookmarkSet,
    toggle: toggleBookmark,
    sync: syncBookmarkUI,
  };
  window.suiseiSolved = {
    getSet: getSolvedSet,
    toggle: toggleSolved,
    sync: syncSolvedUI,
  };

  function toggleSolved(slug, originEl) {
    if (!slug) return false;
    const set = getSolvedSet();
    const nowSolved = !set.has(slug);
    if (nowSolved) set.add(slug);
    else set.delete(slug);
    saveSolvedSet(set);
    syncSolvedUI();
    notifyProgressChanged();
    scheduleAutoCloudPush();
    if (nowSolved) {
      unlockAchievement('flag-hunter');
      window.suiseiSfx?.play('celebrate');
      if (originEl) {
        const r = originEl.getBoundingClientRect();
        window.burstSparklesAt?.(r.left + r.width / 2, r.top + r.height / 2, 16);
      }
    } else {
      window.suiseiSfx?.play('unpop');
    }
    return nowSolved;
  }

  function syncSolvedUI() {
    const set = getSolvedSet();

    // 4a. Post-level Solve button
    const postBtn = document.getElementById('post-solve-btn');
    if (postBtn) {
      const slug = postBtn.getAttribute('data-solve-slug') || '';
      const solved = set.has(slug);
      postBtn.classList.toggle('is-solved', solved);
      postBtn.setAttribute('aria-pressed', String(solved));
      postBtn.textContent = solved ? '✓ Solved' : '○ Mark Solved';
    }

    // 4b. Series detail row toggles
    document.querySelectorAll('[data-row-solve]').forEach((btn) => {
      const slug = btn.getAttribute('data-row-solve') || '';
      const solved = set.has(slug);
      btn.classList.toggle('is-solved', solved);
      btn.setAttribute('aria-pressed', String(solved));
      btn.textContent = solved ? '✓' : '○';
      btn.closest('.post-link-wrapper')?.classList.toggle('is-solved-row', solved);
    });

    // 4c. Track Progress Bars (Home, /series/, /series/[id]/)
    document.querySelectorAll('[data-track-slugs]').forEach((el) => {
      const slugs = (el.getAttribute('data-track-slugs') || '').split(',').filter(Boolean);
      const total = slugs.length;
      if (!total) return;
      const done = slugs.reduce((acc, s) => acc + (set.has(s) ? 1 : 0), 0);
      const pct = Math.round((done / total) * 100);
      const bar = el.querySelector('.tp-fill');
      const lbl = el.querySelector('.tp-label');
      if (bar) bar.style.width = `${pct}%`;
      if (lbl) lbl.textContent = done > 0 ? `${done}/${total} solved (${pct}%)` : `0/${total} solved`;
      el.classList.toggle('has-progress', done > 0);
      el.classList.toggle('is-complete', done === total);
    });

    // 4d. Learning Roadmap step checkmarks (/series/) & About Live Mastery Counters
    document.querySelectorAll('[data-roadmap-step]').forEach((el) => {
      const slug = el.getAttribute('data-roadmap-step') || '';
      const solved = set.has(slug);
      el.classList.toggle('is-done', solved);
      const ic = el.querySelector('.rm-step-ic');
      if (ic) ic.textContent = solved ? '✓' : '○';
    });

    const aboutSolved = document.getElementById('about-solved-cnt');
    if (aboutSolved) aboutSolved.textContent = String(set.size);
    const aboutPct = document.getElementById('about-solved-pct');
    if (aboutPct) {
      const total = Number(aboutPct.getAttribute('data-total-posts') || 1000);
      aboutPct.textContent = `${Math.round((set.size / Math.max(1, total)) * 100)}%`;
    }

    // 4e. Dual-Layer Live Solved Overlay on 6-Domain Skill Radar (.stats-showcase)
    document.querySelectorAll('[data-stats-showcase]').forEach((root) => {
      const poly = root.querySelector('[data-radar-solved-poly]');
      if (!poly) return;
      let data = null;
      try {
        data = JSON.parse(root.querySelector('.stats-heatmap-data')?.textContent || 'null');
      } catch {}
      const domains = data?.radarDomains;
      if (!Array.isArray(domains) || domains.length !== 6) return;
      const cx = 130;
      const cy = 130;
      const R = 86;
      let totalSolvedOnRadar = 0;
      const pts = domains.map((d, i) => {
        const solved = (d.slugs || []).reduce((acc, s) => acc + (set.has(s) ? 1 : 0), 0);
        totalSolvedOnRadar += solved;
        const pct = d.total > 0 ? solved / d.total : 0;
        const ratio = solved > 0 ? Math.max(0.18, Math.min(1, pct)) : 0.08;
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 6;
        const x = +(cx + R * ratio * Math.cos(angle)).toFixed(1);
        const y = +(cy + R * ratio * Math.sin(angle)).toFixed(1);
        const pill = root.querySelector(`[data-rp-domain="${d.id}"] [data-rp-val]`);
        if (pill) pill.textContent = solved > 0 ? `${solved}/${d.total}` : String(d.total);
        return `${x},${y}`;
      });
      poly.setAttribute('points', pts.join(' '));
      poly.classList.toggle('has-solved', totalSolvedOnRadar > 0);
      const sub = root.querySelector('[data-radar-sub]');
      if (sub) {
        sub.textContent = totalSolvedOnRadar > 0
          ? `✓ ${totalSolvedOnRadar} CTF write-ups solved across 6 domains`
          : 'Archive depth + live ✓ Solved overlay';
      }
    });
    syncBookmarkUI();
  }

  /* ==================== 5. ACTIVITY HEATMAP RENDERER ==================== */
  function initHeatmaps() {
    document.querySelectorAll('[data-stats-showcase]').forEach((root) => {
      if (root.dataset.hmBound) return;
      root.dataset.hmBound = '1';
      let data = null;
      try {
        data = JSON.parse(root.querySelector('.stats-heatmap-data')?.textContent || 'null');
      } catch {}
      if (!data) return;

      const board = root.querySelector('[data-hm-board]');
      const monthsEl = root.querySelector('[data-hm-months]');
      const summaryEl = root.querySelector('[data-hm-summary]');
      const tipEl = root.querySelector('[data-hm-tip]');
      const tabs = Array.from(root.querySelectorAll('[data-hm-year]'));
      const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

      function renderYear(year) {
        if (!board) return;
        const yrKey = String(year);
        const map = data.dateCountsByYear?.[yrKey] || {};
        const total = data.yearTotals?.[yrKey] || 0;
        if (summaryEl) summaryEl.textContent = `${total} write-ups & playbooks published in ${year}`;

        const start = new Date(Date.UTC(year, 0, 1));
        const end = new Date(Date.UTC(year, 11, 31));
        const padBefore = start.getUTCDay(); // 0=Sun..6=Sat

        board.textContent = '';
        if (monthsEl) {
          monthsEl.textContent = '';
          MONTHS.forEach((m) => {
            const sp = document.createElement('span');
            sp.textContent = m;
            monthsEl.appendChild(sp);
          });
        }

        const frag = document.createDocumentFragment();
        for (let p = 0; p < padBefore; p++) {
          const empty = document.createElement('span');
          empty.className = 'hm-cell is-pad';
          frag.appendChild(empty);
        }

        for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
          const iso = d.toISOString().slice(0, 10);
          const count = map[iso] || 0;
          const lv = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3;
          const cell = document.createElement('span');
          cell.className = `hm-cell lv-${lv}`;
          const label = `${iso} · ${count} ${count === 1 ? 'post' : 'posts'}`;
          cell.setAttribute('title', label);
          cell.addEventListener('mouseenter', () => {
            if (tipEl) tipEl.textContent = label;
          });
          frag.appendChild(cell);
        }
        board.appendChild(frag);
      }

      tabs.forEach((btn) => {
        btn.addEventListener('click', () => {
          const yr = Number(btn.getAttribute('data-hm-year'));
          tabs.forEach((b) => b.classList.toggle('active', b === btn));
          renderYear(yr);
          window.suiseiSfx?.play('tab');
        });
      });

      renderYear(data.years?.[0] || 2026);
    });
  }

  /* ==================== 6. IN-BROWSER CTF SWISS-ARMY TOOLBOX ==================== */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32Hex(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
  }

  function shannonEntropy(bytes) {
    if (!bytes.length) return 0;
    const freq = new Uint32Array(256);
    for (let i = 0; i < bytes.length; i++) freq[bytes[i]]++;
    let h = 0;
    for (let i = 0; i < 256; i++) {
      if (!freq[i]) continue;
      const p = freq[i] / bytes.length;
      h -= p * Math.log2(p);
    }
    return h;
  }

  const B32_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function b32Encode(bytes) {
    let bits = 0, val = 0, out = '';
    for (const b of bytes) {
      val = (val << 8) | b;
      bits += 8;
      while (bits >= 5) {
        out += B32_ALPHA[(val >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }
    if (bits > 0) out += B32_ALPHA[(val << (5 - bits)) & 31];
    while (out.length % 8 !== 0) out += '=';
    return out;
  }
  function b32Decode(str) {
    const clean = str.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
    let bits = 0, val = 0;
    const out = [];
    for (const ch of clean) {
      const idx = B32_ALPHA.indexOf(ch);
      if (idx === -1) throw new Error('Invalid Base32 character');
      val = (val << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        out.push((val >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return new TextDecoder().decode(new Uint8Array(out));
  }

  function caesarShift(str, shift) {
    const s = ((shift % 26) + 26) % 26;
    return str.replace(/[a-zA-Z]/g, (c) => {
      const base = c <= 'Z' ? 65 : 97;
      return String.fromCharCode(((c.charCodeAt(0) - base + s) % 26) + base);
    });
  }

  function parseHexBytes(hexStr) {
    const clean = hexStr.replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '');
    if (clean.length % 2 !== 0) throw new Error('Odd number of hex digits');
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  function initCtfToolbox() {
    const modal = document.getElementById('ctf-toolbox-modal');
    if (!modal) return;

    function openToolbox() {
      document.body.classList.add('modal-open');
      modal.classList.add('open');
      window.suiseiSfx?.play('modal');
      setTimeout(() => document.getElementById('ctb-codec-in')?.focus(), 40);
    }
    window.openCtfToolbox = openToolbox;

    window.openCtfToolboxWithText = (rawText) => {
      const txt = String(rawText || '').trim();
      openToolbox();
      if (!txt) return;
      const jwtMatch = txt.match(/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/);
      if (jwtMatch) {
        modal.querySelector('[data-ctb-tab="jwt"]')?.click();
        const jIn = document.getElementById('ctb-jwt-in');
        if (jIn) {
          jIn.value = jwtMatch[0];
          jIn.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return;
      }
      modal.querySelector('[data-ctb-tab="codec"]')?.click();
      const opSel = document.getElementById('ctb-codec-op');
      const cIn = document.getElementById('ctb-codec-in');
      const hexMatch = txt.match(/\b(?:0x)?([0-9a-fA-F]{16,})\b/);
      const b64Match = txt.match(/\b([A-Za-z0-9+/]{16,}={0,2})\b/);
      let sample = txt.slice(0, 1800);
      if (opSel) {
        if (hexMatch && hexMatch[1].length % 2 === 0) {
          opSel.value = 'hex-dec';
          sample = hexMatch[1];
        } else if (b64Match && b64Match[1].length % 4 === 0 && /[A-Z]/.test(b64Match[1]) && /[a-z0-9+/=]/.test(b64Match[1])) {
          opSel.value = 'b64-dec';
          sample = b64Match[1];
        } else {
          opSel.value = 'b64-enc';
        }
      }
      if (cIn) {
        cIn.value = sample;
        cIn.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };

    ['open-ctf-toolbox', 'open-ctf-toolbox-footer', 'post-toolbox-btn'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn && !btn.dataset.ctbBound) {
        btn.dataset.ctbBound = '1';
        btn.addEventListener('click', openToolbox);
      }
    });

    if (modal.dataset.bound) return;
    modal.dataset.bound = '1';

    document.getElementById('close-ctf-toolbox')?.addEventListener('click', () => {
      modal.classList.remove('open');
      document.body.classList.remove('modal-open');
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.remove('open');
        document.body.classList.remove('modal-open');
      }
    });

    // Tab switching
    const tabs = modal.querySelectorAll('[data-ctb-tab]');
    const panels = modal.querySelectorAll('[data-ctb-panel]');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('data-ctb-tab');
        tabs.forEach((t) => t.classList.toggle('active', t === tab));
        panels.forEach((p) => { p.hidden = p.getAttribute('data-ctb-panel') !== target; });
        window.suiseiSfx?.play('tab');
      });
    });

    // 1. Codec engine
    const opSel = document.getElementById('ctb-codec-op');
    const shiftWrap = document.getElementById('ctb-shift-wrap');
    const shiftIn = document.getElementById('ctb-caesar-shift');
    const cIn = document.getElementById('ctb-codec-in');
    const cOut = document.getElementById('ctb-codec-out');
    const enc = new TextEncoder();
    const dec = new TextDecoder();

    function runCodec() {
      const op = opSel?.value || 'b64-enc';
      if (shiftWrap) shiftWrap.hidden = op !== 'caesar';
      const val = cIn?.value || '';
      if (!val) { if (cOut) cOut.value = ''; return; }
      try {
        let res = '';
        if (op === 'b64-enc') {
          let bin = '';
          enc.encode(val).forEach((b) => { bin += String.fromCharCode(b); });
          res = btoa(bin);
        } else if (op === 'b64-dec') {
          const clean = val.trim().replace(/-/g, '+').replace(/_/g, '/');
          const bin = atob(clean);
          const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
          res = dec.decode(bytes);
        } else if (op === 'b32-enc') {
          res = b32Encode(enc.encode(val));
        } else if (op === 'b32-dec') {
          res = b32Decode(val);
        } else if (op === 'hex-enc') {
          res = Array.from(enc.encode(val), (b) => b.toString(16).padStart(2, '0')).join('');
        } else if (op === 'hex-dec') {
          res = dec.decode(parseHexBytes(val));
        } else if (op === 'url-enc') {
          res = encodeURIComponent(val);
        } else if (op === 'url-dec') {
          res = decodeURIComponent(val);
        } else if (op === 'rot13') {
          res = caesarShift(val, 13);
        } else if (op === 'caesar') {
          res = caesarShift(val, Number(shiftIn?.value || 13));
        } else if (op === 'bin-enc') {
          res = Array.from(enc.encode(val), (b) => b.toString(2).padStart(8, '0')).join(' ');
        } else if (op === 'bin-dec') {
          const chunks = val.trim().split(/\s+/).filter(Boolean);
          res = dec.decode(new Uint8Array(chunks.map((c) => parseInt(c, 2))));
        } else if (op === 'html-enc') {
          res = val.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
        } else if (op === 'rev') {
          res = Array.from(val).reverse().join('');
        }
        if (cOut) cOut.value = res;
        unlockAchievement('cyberchef-mage');
      } catch (err) {
        if (cOut) cOut.value = `Error: ${err?.message || 'Invalid input for selected codec'}`;
      }
    }

    opSel?.addEventListener('change', runCodec);
    shiftIn?.addEventListener('input', runCodec);
    cIn?.addEventListener('input', runCodec);
    document.getElementById('ctb-swap-btn')?.addEventListener('click', () => {
      if (!cIn || !cOut) return;
      cIn.value = cOut.value;
      runCodec();
      window.suiseiSfx?.play('pop');
    });
    document.getElementById('ctb-copy-codec')?.addEventListener('click', async (e) => {
      if (!cOut?.value) return;
      try {
        await navigator.clipboard.writeText(cOut.value);
        e.currentTarget.textContent = '✓ Copied!';
        setTimeout(() => { e.target.textContent = '📋 Copy Output'; }, 1400);
      } catch {}
    });

    // 2. JWT Inspector
    const jwtIn = document.getElementById('ctb-jwt-in');
    const jwtHead = document.getElementById('ctb-jwt-head');
    const jwtPay = document.getElementById('ctb-jwt-payload');
    const jwtBadges = document.getElementById('ctb-jwt-badges');

    function decodeJwtPart(b64url) {
      const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
      const bin = atob(padded);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return JSON.parse(dec.decode(bytes));
    }

    jwtIn?.addEventListener('input', () => {
      const raw = jwtIn.value.trim();
      if (jwtBadges) jwtBadges.textContent = '';
      if (!raw) {
        if (jwtHead) jwtHead.textContent = '{}';
        if (jwtPay) jwtPay.textContent = '{}';
        return;
      }
      const parts = raw.split('.');
      if (parts.length < 2) {
        if (jwtHead) jwtHead.textContent = 'Invalid JWT format (expected header.payload.signature)';
        if (jwtPay) jwtPay.textContent = '{}';
        return;
      }
      try {
        const h = decodeJwtPart(parts[0]);
        const p = decodeJwtPart(parts[1]);
        if (jwtHead) jwtHead.textContent = JSON.stringify(h, null, 2);
        if (jwtPay) jwtPay.textContent = JSON.stringify(p, null, 2);

        const addPill = (txt, tone) => {
          const sp = document.createElement('span');
          sp.className = `ctb-jwt-pill ${tone}`;
          sp.textContent = txt;
          jwtBadges?.appendChild(sp);
        };
        const alg = String(h.alg || 'none');
        if (alg.toLowerCase() === 'none') addPill('⚠ alg: none (CRITICAL)', 'danger');
        else if (alg.startsWith('HS')) addPill(`🔑 alg: ${alg} (Symmetric)`, 'warn');
        else addPill(`🛡 alg: ${alg}`, 'ok');

        if (typeof p.exp === 'number') {
          const expMs = p.exp * 1000;
          const expired = Date.now() > expMs;
          addPill(`${expired ? '⌛ Expired' : '✓ Valid until'}: ${new Date(expMs).toISOString().slice(0, 19).replace('T', ' ')} UTC`, expired ? 'danger' : 'ok');
        }
        if (parts[2]) addPill(`✍ Sig: ${parts[2].length} chars`, 'info');
        else addPill('⚠ Unsigned token', 'danger');
        unlockAchievement('cyberchef-mage');
      } catch (err) {
        if (jwtHead) jwtHead.textContent = `Decode error: ${err?.message || 'Malformed JWT'}`;
      }
    });

    // 3. Hash & Entropy
    const hashIn = document.getElementById('ctb-hash-in');
    async function computeHashes() {
      const val = hashIn?.value || '';
      const bytes = enc.encode(val);
      const bEl = document.getElementById('ctb-st-bytes');
      const cEl = document.getElementById('ctb-st-chars');
      const eEl = document.getElementById('ctb-st-ent');
      if (bEl) bEl.textContent = String(bytes.length);
      if (cEl) cEl.textContent = String(val.length);
      if (eEl) eEl.textContent = shannonEntropy(bytes).toFixed(2);
      if (!val) {
        ['ctb-h-sha256', 'ctb-h-sha512', 'ctb-h-sha1', 'ctb-h-crc32'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.textContent = '—';
        });
        return;
      }
      const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
      const crcEl = document.getElementById('ctb-h-crc32');
      if (crcEl) crcEl.textContent = crc32Hex(bytes);
      if (crypto?.subtle) {
        const [s256, s512, s1] = await Promise.all([
          crypto.subtle.digest('SHA-256', bytes),
          crypto.subtle.digest('SHA-512', bytes),
          crypto.subtle.digest('SHA-1', bytes),
        ]);
        const e256 = document.getElementById('ctb-h-sha256');
        const e512 = document.getElementById('ctb-h-sha512');
        const e1 = document.getElementById('ctb-h-sha1');
        if (e256) e256.textContent = toHex(s256);
        if (e512) e512.textContent = toHex(s512);
        if (e1) e1.textContent = toHex(s1);
      }
      unlockAchievement('cyberchef-mage');
    }
    hashIn?.addEventListener('input', computeHashes);
    modal.querySelectorAll('[data-ctb-copy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = document.getElementById(btn.getAttribute('data-ctb-copy') || '');
        if (!target?.textContent || target.textContent === '—') return;
        try {
          await navigator.clipboard.writeText(target.textContent);
          btn.textContent = '✓';
          setTimeout(() => { btn.textContent = 'Copy'; }, 1200);
        } catch {}
      });
    });

    // 4. XOR & Cheat Chips
    const xorIn = document.getElementById('ctb-xor-in');
    const xorKey = document.getElementById('ctb-xor-key');
    const xorHexChk = document.getElementById('ctb-xor-in-hex');
    const xorTextOut = document.getElementById('ctb-xor-text');
    const xorHexOut = document.getElementById('ctb-xor-hex');

    function runXor() {
      const dRaw = xorIn?.value || '';
      const kRaw = xorKey?.value || '';
      if (!dRaw || !kRaw) {
        if (xorTextOut) xorTextOut.textContent = '—';
        if (xorHexOut) xorHexOut.textContent = '—';
        return;
      }
      try {
        const dataBytes = xorHexChk?.checked ? parseHexBytes(dRaw) : enc.encode(dRaw);
        const keyBytes = /^0x[0-9a-fA-F]+$/i.test(kRaw.trim()) ? parseHexBytes(kRaw.trim()) : enc.encode(kRaw);
        if (!keyBytes.length) return;
        const out = new Uint8Array(dataBytes.length);
        for (let i = 0; i < dataBytes.length; i++) out[i] = dataBytes[i] ^ keyBytes[i % keyBytes.length];
        if (xorHexOut) xorHexOut.textContent = Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
        if (xorTextOut) xorTextOut.textContent = dec.decode(out);
        unlockAchievement('cyberchef-mage');
      } catch (err) {
        if (xorTextOut) xorTextOut.textContent = `Error: ${err?.message || 'Invalid XOR input'}`;
      }
    }
    xorIn?.addEventListener('input', runXor);
    xorKey?.addEventListener('input', runXor);
    xorHexChk?.addEventListener('change', runXor);

    modal.querySelectorAll('[data-cheat]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cmd = btn.getAttribute('data-cheat') || '';
        const orig = btn.textContent;
        try {
          await navigator.clipboard.writeText(cmd);
          btn.textContent = '✓ Copied!';
          window.suiseiSfx?.play('pop');
          setTimeout(() => { btn.textContent = orig; }, 1300);
        } catch {}
      });
    });
  }

  /* ==================== 7. PROSE READING COMFORT & CODE LINE NUMBERS ==================== */
  function initArticleEnhancements() {
    // 7a. Font size comfort toggle (A- / A+)
    const prose = document.querySelector('.prose');
    if (prose) {
      let scale = 100;
      try { scale = Number(localStorage.getItem(FONT_KEY) || 100); } catch {}
      scale = Math.min(125, Math.max(88, scale || 100));
      prose.style.fontSize = `${scale}%`;

      const decBtn = document.getElementById('prose-font-dec');
      const incBtn = document.getElementById('prose-font-inc');
      const applyScale = (next) => {
        scale = Math.min(125, Math.max(88, next));
        prose.style.fontSize = `${scale}%`;
        try { localStorage.setItem(FONT_KEY, String(scale)); } catch {}
        window.suiseiSfx?.play('pop');
      };
      if (decBtn && !decBtn.dataset.bound) {
        decBtn.dataset.bound = '1';
        decBtn.addEventListener('click', () => applyScale(scale - 7));
      }
      if (incBtn && !incBtn.dataset.bound) {
        incBtn.dataset.bound = '1';
        incBtn.addEventListener('click', () => applyScale(scale + 7));
      }

      // 7b. Upgraded IDE-Chrome Code Blocks: Line Numbers, Wrap, Collapse (>14L) & Send to CTF Toolbox!
      prose.querySelectorAll('pre').forEach((pre) => {
        if (pre.dataset.wrapEnhanced) return;
        pre.dataset.wrapEnhanced = '1';
        const code = pre.querySelector('code');
        if (!code) return;
        const rawText = (code.textContent || '').replace(/\n$/, '');
        const lines = rawText.split('\n').length;

        let actions = pre.querySelector('.code-chrome-actions');
        if (!actions) {
          const chrome = document.createElement('div');
          chrome.className = 'code-chrome';
          const left = document.createElement('div');
          left.className = 'code-chrome-left';
          left.innerHTML = '<span class="cc-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
          const lang = (pre.getAttribute('data-language') || '').trim();
          const badge = document.createElement('span');
          badge.className = 'code-lang-badge';
          badge.textContent = lang && lang !== 'plaintext' ? lang : 'code';
          left.appendChild(badge);
          actions = document.createElement('div');
          actions.className = 'code-chrome-actions';
          chrome.appendChild(left);
          chrome.appendChild(actions);
          pre.prepend(chrome);
        }
        const copyBtn = actions.querySelector('.code-copy-btn');
        const insertAction = (el) => {
          if (copyBtn) actions.insertBefore(el, copyBtn);
          else actions.appendChild(el);
        };

        // Collapsible drawer for long exploit scripts / logs (>= 14 lines)
        if (lines >= 14) {
          const colBtn = document.createElement('button');
          colBtn.type = 'button';
          colBtn.className = 'code-action-btn code-collapse-btn';
          colBtn.textContent = `▾ Collapse`;
          colBtn.title = 'Collapse or expand long code block';
          colBtn.addEventListener('click', () => {
            const collapsed = pre.classList.toggle('is-collapsed');
            colBtn.textContent = collapsed ? `▸ Expand (${lines}L)` : `▾ Collapse`;
            window.suiseiSfx?.play('tab');
          });
          insertAction(colBtn);
        }

        if (lines >= 2) {
          if (code.querySelector('.line')) pre.classList.add('has-line-nums');
          const wrapBtn = document.createElement('button');
          wrapBtn.type = 'button';
          wrapBtn.className = 'code-action-btn code-wrap-btn';
          wrapBtn.textContent = 'Wrap';
          wrapBtn.title = 'Toggle soft word wrap';
          wrapBtn.addEventListener('click', () => {
            const wrapped = pre.classList.toggle('is-wrapped');
            wrapBtn.textContent = wrapped ? 'Unwrap' : 'Wrap';
            wrapBtn.classList.toggle('is-active', wrapped);
            window.suiseiSfx?.play('pop');
          });
          insertAction(wrapBtn);
        }

        // Send selected snippet (or detected JWT/Base64/Hex/code) straight to CTF Toolbox!
        const tbBtn = document.createElement('button');
        tbBtn.type = 'button';
        tbBtn.className = 'code-action-btn code-tb-btn';
        tbBtn.textContent = '🧰';
        tbBtn.title = 'Send snippet or selection to CTF Toolbox (Alt+T)';
        tbBtn.addEventListener('click', () => {
          const sel = window.getSelection?.()?.toString?.().trim();
          window.openCtfToolboxWithText?.(sel || rawText);
        });
        insertAction(tbBtn);
      });
    }

    // 7c. Active TOC section tracking via IntersectionObserver
    const tocLinks = Array.from(document.querySelectorAll('.inline-toc a[href^="#"]'));
    if (tocLinks.length > 0 && 'IntersectionObserver' in window) {
      const targets = tocLinks
        .map((a) => ({ a, el: document.getElementById(a.getAttribute('href').slice(1)) }))
        .filter((x) => x.el);
      if (targets.length) {
        const io = new IntersectionObserver(
          (entries) => {
            entries.forEach((en) => {
              if (!en.isIntersecting) return;
              targets.forEach((t) => t.a.classList.toggle('is-active', t.el === en.target));
            });
          },
          { rootMargin: '-18% 0px -68% 0px' }
        );
        targets.forEach((t) => io.observe(t.el));
      }
    }

    // 7d. Solve & Bookmark button bindings
    const postBtn = document.getElementById('post-solve-btn');
    if (postBtn && !postBtn.dataset.bound) {
      postBtn.dataset.bound = '1';
      postBtn.addEventListener('click', () => toggleSolved(postBtn.getAttribute('data-solve-slug'), postBtn));
    }
    const postBmBtn = document.getElementById('post-bookmark-btn');
    if (postBmBtn && !postBmBtn.dataset.bound) {
      postBmBtn.dataset.bound = '1';
      postBmBtn.addEventListener('click', () => toggleBookmark(postBmBtn.getAttribute('data-bookmark-slug'), postBmBtn));
    }
    document.querySelectorAll('[data-row-solve]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleSolved(btn.getAttribute('data-row-solve'), btn);
      });
    });
    document.querySelectorAll('[data-row-bookmark]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleBookmark(btn.getAttribute('data-row-bookmark'), btn);
      });
    });

    syncSolvedUI();
  }

  /* ==================== 8. PASSWORD-MANAGER AUTHOR SIGN-IN MODAL ==================== */
  function initAuthorModal() {
    const modal = document.getElementById('author-auth-modal');
    if (!modal || modal.dataset.bound) return;
    modal.dataset.bound = '1';

    const form = document.getElementById('author-auth-form');
    const passIn = document.getElementById('author-auth-pass');
    const errEl = document.getElementById('author-auth-err');
    const submitBtn = document.getElementById('author-auth-submit');
    const eyeBtn = document.getElementById('author-auth-eye');
    let pendingResolver = null;

    function closeAuthorModal(result = null) {
      modal.classList.remove('open');
      document.body.classList.remove('modal-open');
      if (errEl) errEl.hidden = true;
      if (pendingResolver) {
        const fn = pendingResolver;
        pendingResolver = null;
        fn(result);
      }
    }

    window.openAuthorAuthModal = (verifyFn) =>
      new Promise((resolve) => {
        pendingResolver = resolve;
        modal._verifyFn = verifyFn;
        if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
        if (passIn) { passIn.value = ''; passIn.type = 'password'; }
        if (eyeBtn) eyeBtn.textContent = '👁';
        document.body.classList.add('modal-open');
        modal.classList.add('open');
        window.suiseiSfx?.play('modal');
        setTimeout(() => passIn?.focus(), 40);
      });

    document.getElementById('close-author-auth')?.addEventListener('click', () => closeAuthorModal(null));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAuthorModal(null);
    });
    eyeBtn?.addEventListener('click', () => {
      if (!passIn) return;
      const show = passIn.type === 'password';
      passIn.type = show ? 'text' : 'password';
      eyeBtn.textContent = show ? '🙈' : '👁';
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const candidate = (passIn?.value || '').trim();
      if (!candidate) { passIn?.focus(); return; }
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Verifying…'; }
      if (errEl) errEl.hidden = true;
      try {
        if (typeof modal._verifyFn === 'function') await modal._verifyFn(candidate);
        closeAuthorModal(candidate);
      } catch (err) {
        if (errEl) {
          errEl.textContent = err?.message || 'Invalid Author key';
          errEl.hidden = false;
        }
        window.suiseiSfx?.play('unpop');
        passIn?.focus();
      } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Unlock Author ✦'; }
      }
    });
  }

  /* ==================== 8B. CLOUD PROGRESS SYNC (D1 ZERO-KNOWLEDGE CODE) ==================== */
  let autoPushTimer = null;
  function getSavedSyncCode() {
    try { return (localStorage.getItem(SYNC_CODE_KEY) || '').trim(); } catch { return ''; }
  }
  function setSavedSyncCode(code) {
    try {
      if (code) localStorage.setItem(SYNC_CODE_KEY, code);
      else localStorage.removeItem(SYNC_CODE_KEY);
    } catch {}
  }

  function scheduleAutoCloudPush() {
    const code = getSavedSyncCode();
    const base = getApiBase();
    if (!code || !base) return;
    clearTimeout(autoPushTimer);
    autoPushTimer = setTimeout(async () => {
      try {
        await fetch(`${base}/api/sync/push`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            solved: [...getSolvedSet()],
            badges: getUnlockedMap(),
            bookmarks: [...getBookmarkSet()],
          }),
        });
      } catch {}
    }, 1500);
  }

  function initCloudSync() {
    document.querySelectorAll('[data-cloud-sync]').forEach((root) => {
      const unlinkedBox = root.querySelector('[data-cs-unlinked]');
      const linkedBox = root.querySelector('[data-cs-linked]');
      const summaryEl = root.querySelector('[data-cs-summary]');
      const codeDisp = root.querySelector('[data-cs-code-display]');
      const codeIn = root.querySelector('[data-cs-code-in]');
      const msgEl = root.querySelector('[data-cs-msg]');
      let revealed = false;

      function setMsg(text, tone = 'ok') {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className = `cs-msg ${tone}`;
        msgEl.hidden = !text;
      }

      function refreshSyncBar() {
        const code = getSavedSyncCode();
        const solvedCnt = getSolvedSet().size;
        const savedCnt = getBookmarkSet().size;
        const badgeCnt = Object.keys(getUnlockedMap()).length;
        if (summaryEl) {
          summaryEl.textContent = code
            ? `Linked · ${solvedCnt} solved · ${savedCnt} saved · ${badgeCnt}/${BADGES.length} badges (auto-sync ON)`
            : `${solvedCnt} solved · ${savedCnt} saved · ${badgeCnt}/${BADGES.length} badges · Sync across devices`;
        }
        if (unlinkedBox) unlinkedBox.hidden = Boolean(code);
        if (linkedBox) linkedBox.hidden = !code;
        if (codeDisp && code) {
          codeDisp.textContent = revealed ? code : `${code.slice(0, 4)}••••-••••-${code.slice(-4)}`;
        }
      }

      refreshSyncBar();
      if (root.dataset.csBound) return;
      root.dataset.csBound = '1';

      root.querySelector('[data-cs-create]')?.addEventListener('click', async (e) => {
        const base = getApiBase();
        if (!base) { setMsg('Deploy Community API Worker first to enable cloud sync.', 'err'); return; }
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Creating…';
        try {
          const r = await fetch(`${base}/api/sync/create`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              solved: [...getSolvedSet()],
              badges: getUnlockedMap(),
              bookmarks: [...getBookmarkSet()],
            }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok || !d.code) throw new Error(d.error || 'Could not create sync code');
          setSavedSyncCode(d.code);
          revealed = true;
          refreshSyncBar();
          setMsg(`✨ Created Sync Code ${d.code} — copy & save it to restore on other devices!`, 'ok');
          window.suiseiSfx?.play('celebrate');
        } catch (err) {
          setMsg(err?.message || 'Sync creation failed', 'err');
        } finally {
          btn.disabled = false;
          btn.textContent = '✨ Create Sync Code';
        }
      });

      async function doPull(targetCode) {
        const base = getApiBase();
        const code = (targetCode || '').trim().toUpperCase();
        if (!code) { codeIn?.focus(); return; }
        if (!base) { setMsg('Cloud API not configured.', 'err'); return; }
        try {
          const r = await fetch(`${base}/api/sync/pull`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'Sync code not found');
          // Merge cloud + local cleanly so nothing is ever lost
          const mergedSolved = new Set([...getSolvedSet(), ...(Array.isArray(d.solved) ? d.solved : [])]);
          saveSolvedSet(mergedSolved);
          const mergedBookmarks = new Set([...getBookmarkSet(), ...(Array.isArray(d.bookmarks) ? d.bookmarks : [])]);
          saveBookmarkSet(mergedBookmarks);
          const mergedBadges = { ...getUnlockedMap(), ...(d.badges || {}) };
          try { localStorage.setItem(ACH_KEY, JSON.stringify(mergedBadges)); } catch {}
          setSavedSyncCode(code);
          syncSolvedUI();
          notifyProgressChanged();
          renderAchievementWall();
          refreshSyncBar();
          setMsg(`⬇ Synced! ${mergedSolved.size} solved · ${mergedBookmarks.size} saved · ${Object.keys(mergedBadges).length}/${BADGES.length} badges.`, 'ok');
          window.suiseiSfx?.play('celebrate');
        } catch (err) {
          setMsg(err?.message || 'Restore failed', 'err');
          window.suiseiSfx?.play('unpop');
        }
      }

      root.querySelector('[data-cs-pull-in]')?.addEventListener('click', () => doPull(codeIn?.value));
      root.querySelector('[data-cs-pull]')?.addEventListener('click', () => doPull(getSavedSyncCode()));

      root.querySelector('[data-cs-push]')?.addEventListener('click', async () => {
        const base = getApiBase();
        const code = getSavedSyncCode();
        if (!base || !code) return;
        try {
          const r = await fetch(`${base}/api/sync/push`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code,
              solved: [...getSolvedSet()],
              badges: getUnlockedMap(),
              bookmarks: [...getBookmarkSet()],
            }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'Push failed');
          refreshSyncBar();
          setMsg(`⬆ Pushed ${d.solvedCount} solved · ${d.bookmarkCount ?? getBookmarkSet().size} saved · ${d.badgeCount} badges to Cloudflare D1!`, 'ok');
          window.suiseiSfx?.play('pop');
        } catch (err) {
          setMsg(err?.message || 'Push failed', 'err');
        }
      });

      root.querySelector('[data-cs-reveal]')?.addEventListener('click', () => {
        revealed = !revealed;
        refreshSyncBar();
      });

      root.querySelector('[data-cs-copy]')?.addEventListener('click', async (e) => {
        const code = getSavedSyncCode();
        if (!code) return;
        try {
          await navigator.clipboard.writeText(code);
          e.currentTarget.textContent = '✓ Copied';
          setTimeout(() => { e.target.textContent = '📋 Copy'; }, 1300);
        } catch {}
      });

      root.querySelector('[data-cs-unlink]')?.addEventListener('click', () => {
        if (!confirm('Unlink Sync Code from this browser? (Your cloud backup stays safe if you saved the code.)')) return;
        setSavedSyncCode('');
        revealed = false;
        refreshSyncBar();
        setMsg('Unlinked from this browser.', 'ok');
      });
    });
  }

  /* ==================== 9. HOOK EXISTING TOYS TO ACHIEVEMENTS ==================== */
  function hookAchievementTriggers() {
    const cheerBtn = document.getElementById('toy-cheer-btn');
    if (cheerBtn && !cheerBtn.dataset.achBound) {
      cheerBtn.dataset.achBound = '1';
      cheerBtn.addEventListener('click', () => {
        const cnt = Number(localStorage.getItem('sui-cheer-count-v1') || 0);
        if (cnt >= 5) unlockAchievement('super-hoshiyomi');
      });
    }
    const modelTap = document.getElementById('suisei-model-trigger');
    if (modelTap && !modelTap.dataset.achBound) {
      modelTap.dataset.achBound = '1';
      modelTap.addEventListener('click', () => unlockAchievement('shimeji-buddy'));
    }
    const shimeji = document.getElementById('suisei-shimeji');
    if (shimeji && !shimeji.dataset.achBound) {
      shimeji.dataset.achBound = '1';
      shimeji.addEventListener('click', () => unlockAchievement('shimeji-buddy'));
    }
    const playBtn = document.getElementById('music-play-btn');
    if (playBtn && !playBtn.dataset.achBound) {
      playBtn.dataset.achBound = '1';
      playBtn.addEventListener('click', () => unlockAchievement('music-lover'));
    }
    const omiBtn = document.getElementById('omikuji-draw-btn');
    if (omiBtn && !omiBtn.dataset.achBound) {
      omiBtn.dataset.achBound = '1';
      omiBtn.addEventListener('click', () => unlockAchievement('fortune-seeker'));
    }
  }

  function bootExtras() {
    initCtfToolbox();
    initAuthorModal();
    initHeatmaps();
    initArticleEnhancements();
    renderAchievementWall();
    initCloudSync();
    hookAchievementTriggers();
  }

  document.addEventListener('astro:page-load', bootExtras);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootExtras);
  else bootExtras();
})();
