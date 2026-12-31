/* ============================================================================
 * SuiiKawaii Extras Engine:
 * - Spotlight Hover Borders (.holo-card)
 * - Shared Numbered Pagination Helper (window.renderSuiseiPagination)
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
    { id: 'focus-scholar', icon: '📖', name: 'Deep Focus Reader', desc: 'Enable distraction-free Focus mode on an article' },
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
      if (k === 'm') {
        e.preventDefault();
        document.getElementById('dock-playpause-btn')?.click();
      } else if (k === 'j') {
        const nextLink = document.querySelector('.series-nav-link.next, .sn-card.next:not(.is-empty)');
        if (nextLink) { e.preventDefault(); nextLink.click(); }
      } else if (k === 'k') {
        const prevLink = document.querySelector('.series-nav-link.prev, .sn-card.prev:not(.is-empty)');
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

  /* ==================== 6. SHARED NUMBERED PAGINATION HELPER ==================== */
  window.renderSuiseiPagination = function renderSuiseiPagination(barEl, currentPage, totalPages, onPageChange) {
    if (!barEl) return;
    barEl.textContent = '';
    if (totalPages <= 1) {
      barEl.style.display = 'none';
      return;
    }
    barEl.style.display = '';

    const addBtn = (label, page, disabled, active) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pg-btn' + (active ? ' active' : '');
      b.textContent = label;
      b.disabled = Boolean(disabled);
      if (active) b.setAttribute('aria-current', 'page');
      b.addEventListener('click', () => {
        if (page === currentPage || disabled) return;
        onPageChange(page);
        window.suiseiSfx?.play?.('tab');
      });
      barEl.appendChild(b);
    };

    addBtn('« Prev', currentPage - 1, currentPage <= 1, false);

    const pages = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push('…');
      for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) pages.push(i);
      if (currentPage < totalPages - 2) pages.push('…');
      pages.push(totalPages);
    }

    pages.forEach((p) => {
      if (p === '…') {
        const s = document.createElement('span');
        s.className = 'pg-ellipsis';
        s.textContent = '…';
        barEl.appendChild(s);
      } else {
        addBtn(String(p), p, false, p === currentPage);
      }
    });

    addBtn('Next »', currentPage + 1, currentPage >= totalPages, false);
  };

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
