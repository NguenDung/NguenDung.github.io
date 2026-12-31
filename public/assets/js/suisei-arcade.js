/* ============================================================================
 * SuiiKawaii Arcade & Guestbook Engine:
 * - 60fps Suisei Prism Tetris (7-Bag, Ghost Piece, Hold, SRS Wall Kicks,
 *   Tetris Comet Fireworks, Touch Controls & Cloudflare D1 Top-10 Leaderboard)
 * - Hoshiyomi Starlight Guestbook Sticky-Note Wall (Cloudflare D1, Anti-XSS)
 * ============================================================================ */
(() => {
  if (window.__suiseiArcadeLoaded) return;
  window.__suiseiArcadeLoaded = true;

  const CLIENT_ID_KEY = 'sui-client-id-v1';
  const ADMIN_KEY_STORAGE = 'sui-admin-key-v1';
  const PROFILE_KEY = 'sui-comment-profile-v1';
  const TET_BEST_KEY = 'sui-tetris-best-v1';
  const LOCAL_LB_KEY = 'sui-local-tetris-lb-v1';
  const LOCAL_GB_KEY = 'sui-local-guestbook-v1';

  function getApiBase() {
    return (document.body?.getAttribute('data-community-api') || '').replace(/\/+$/, '');
  }

  function getClientId() {
    try {
      let id = localStorage.getItem(CLIENT_ID_KEY);
      if (!id || id.length < 16) {
        if (crypto?.randomUUID) id = crypto.randomUUID();
        else {
          const b = new Uint8Array(16);
          crypto.getRandomValues(b);
          id = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
        }
        localStorage.setItem(CLIENT_ID_KEY, id);
      }
      return id;
    } catch {
      return crypto?.randomUUID?.() || 'ephemeral-session-id-0001';
    }
  }

  function getAdminKey() {
    try { return sessionStorage.getItem(ADMIN_KEY_STORAGE) || ''; } catch { return ''; }
  }

  function getSavedName() {
    try { return (JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}').name || '').trim(); } catch { return ''; }
  }

  function timeAgo(iso) {
    const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 30) return `${d}d ago`;
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  /* ==================== 1. SUISEI PRISM TETRIS (60FPS) ==================== */
  const COLS = 10;
  const ROWS = 20;
  const CELL = 26;

  const SHAPES = {
    I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
    O: [[1,1],[1,1]],
    T: [[0,1,0],[1,1,1],[0,0,0]],
    S: [[0,1,1],[1,1,0],[0,0,0]],
    Z: [[1,1,0],[0,1,1],[0,0,0]],
    J: [[1,0,0],[1,1,1],[0,0,0]],
    L: [[0,0,1],[1,1,1],[0,0,0]],
  };
  const COLORS = {
    I: '#22d3ee',
    O: '#fde047',
    T: '#c084fc',
    S: '#34d399',
    Z: '#fb7185',
    J: '#38bdf8',
    L: '#fb923c',
  };
  const PIECE_KEYS = Object.keys(SHAPES);

  function cloneMat(m) { return m.map((r) => r.slice()); }
  function rotateCW(m) {
    const n = m.length;
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => m[n - 1 - c][r]));
  }
  function rotateCCW(m) {
    const n = m.length;
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => m[c][n - 1 - r]));
  }

  function initSuiseiTetris() {
    const root = document.getElementById('suisei-tetris-root');
    if (!root || root.dataset.bound) return;
    root.dataset.bound = '1';

    const boardCanvas = document.getElementById('tet-board-canvas');
    const holdCanvas = document.getElementById('tet-hold-canvas');
    const nextCanvas = document.getElementById('tet-next-canvas');
    const ctx = boardCanvas?.getContext('2d');
    const holdCtx = holdCanvas?.getContext('2d');
    const nextCtx = nextCanvas?.getContext('2d');
    if (!ctx) return;

    const scoreEl = document.getElementById('tet-score');
    const linesEl = document.getElementById('tet-lines');
    const levelEl = document.getElementById('tet-level');
    const bestEl = document.getElementById('tet-best');
    const startBtn = document.getElementById('tet-start-btn');
    const pauseBtn = document.getElementById('tet-pause-btn');
    const overlay = document.getElementById('tet-overlay');
    const ovTitle = document.getElementById('tet-ov-title');
    const ovSub = document.getElementById('tet-ov-sub');
    const ovPlay = document.getElementById('tet-ov-play');
    const subForm = document.getElementById('tet-submit-form');
    const subName = document.getElementById('tet-player-name');
    const subBtn = document.getElementById('tet-submit-btn');
    const subMsg = document.getElementById('tet-submit-msg');
    const banner = document.getElementById('tet-banner');
    const lbList = document.getElementById('tet-lb-list');
    const lbRefresh = document.getElementById('tet-lb-refresh');

    let bestScore = Number(localStorage.getItem(TET_BEST_KEY) || 0);
    if (bestEl) bestEl.textContent = bestScore.toLocaleString();
    if (subName && !subName.value) subName.value = getAdminKey() ? 'SuiiKawaii' : getSavedName();

    let grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    let bag = [];
    let queue = [];
    let active = null;
    let holdKey = null;
    let canHold = true;
    let score = 0;
    let lines = 0;
    let level = 1;
    let running = false;
    let paused = false;
    let gameOver = false;
    let dropAcc = 0;
    let lastTs = 0;
    let rafId = 0;
    let bannerTimer = null;

    function refillBag() {
      const fresh = PIECE_KEYS.slice();
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
      }
      bag.push(...fresh);
    }

    function nextFromQueue() {
      while (queue.length < 4) {
        if (!bag.length) refillBag();
        queue.push(bag.shift());
      }
      const k = queue.shift();
      if (!bag.length) refillBag();
      queue.push(bag.shift());
      return k;
    }

    function collides(mat, px, py) {
      for (let r = 0; r < mat.length; r++) {
        for (let c = 0; c < mat[r].length; c++) {
          if (!mat[r][c]) continue;
          const nx = px + c;
          const ny = py + r;
          if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
          if (ny >= 0 && grid[ny][nx]) return true;
        }
      }
      return false;
    }

    function spawnPiece(key) {
      const mat = cloneMat(SHAPES[key]);
      const px = Math.floor((COLS - mat[0].length) / 2);
      const py = key === 'I' ? -1 : 0;
      active = { key, mat, x: px, y: py };
      canHold = true;
      if (collides(active.mat, active.x, active.y)) {
        endGame();
      }
      drawMiniPreviews();
    }

    function showBanner(text) {
      if (!banner) return;
      banner.textContent = text;
      banner.hidden = false;
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => { banner.hidden = true; }, 1300);
    }

    function updateHud() {
      if (scoreEl) scoreEl.textContent = score.toLocaleString();
      if (linesEl) linesEl.textContent = String(lines);
      if (levelEl) levelEl.textContent = String(level);
      if (score > bestScore) {
        bestScore = score;
        try { localStorage.setItem(TET_BEST_KEY, String(bestScore)); } catch {}
        if (bestEl) bestEl.textContent = bestScore.toLocaleString();
      }
    }

    function lockPiece() {
      const { mat, x, y, key } = active;
      for (let r = 0; r < mat.length; r++) {
        for (let c = 0; c < mat[r].length; c++) {
          if (!mat[r][c]) continue;
          const ny = y + r;
          if (ny < 0) { endGame(); return; }
          grid[ny][x + c] = COLORS[key];
        }
      }

      // Clear completed rows
      let cleared = 0;
      for (let r = ROWS - 1; r >= 0; r--) {
        if (grid[r].every(Boolean)) {
          grid.splice(r, 1);
          grid.unshift(Array(COLS).fill(null));
          cleared++;
          r++;
        }
      }

      if (cleared > 0) {
        const pts = [0, 100, 300, 500, 800][cleared] || 800;
        score += pts * level;
        lines += cleared;
        level = Math.min(20, Math.floor(lines / 10) + 1);
        window.suiseiAchievements?.unlock('tetris-star');
        if (cleared === 4) {
          showBanner('TETRIS!! STELLAR!! ☄️✨');
          const rect = boardCanvas.getBoundingClientRect();
          window.launchSuiseiFireworks?.(rect.left + rect.width / 2, rect.top + rect.height * 0.4, 5);
          window.suiseiSfx?.play('celebrate');
        } else {
          if (cleared >= 2) showBanner(cleared === 3 ? 'TRIPLE COMET! ✨' : 'DOUBLE! 💙');
          window.suiseiSfx?.play('pop');
        }
      } else {
        window.suiseiSfx?.play('tab');
      }

      updateHud();
      spawnPiece(nextFromQueue());
    }

    function move(dx, dy) {
      if (!active || !running || paused) return false;
      if (!collides(active.mat, active.x + dx, active.y + dy)) {
        active.x += dx;
        active.y += dy;
        if (dy > 0) { score += 1; updateHud(); }
        return true;
      }
      if (dy > 0) lockPiece();
      return false;
    }

    function hardDrop() {
      if (!active || !running || paused) return;
      let dist = 0;
      while (!collides(active.mat, active.x, active.y + 1)) {
        active.y++;
        dist++;
      }
      score += dist * 2;
      updateHud();
      lockPiece();
    }

    function tryRotate(ccw = false) {
      if (!active || !running || paused || active.key === 'O') return;
      const rotated = ccw ? rotateCCW(active.mat) : rotateCW(active.mat);
      // SRS-style wall kick offsets
      const kicks = [0, -1, 1, -2, 2];
      for (const kx of kicks) {
        for (const ky of [0, -1]) {
          if (!collides(rotated, active.x + kx, active.y + ky)) {
            active.mat = rotated;
            active.x += kx;
            active.y += ky;
            window.suiseiSfx?.play('pop');
            return;
          }
        }
      }
    }

    function doHold() {
      if (!active || !running || paused || !canHold) return;
      const curKey = active.key;
      if (holdKey) {
        const swap = holdKey;
        holdKey = curKey;
        spawnPiece(swap);
      } else {
        holdKey = curKey;
        spawnPiece(nextFromQueue());
      }
      canHold = false;
      drawMiniPreviews();
      window.suiseiSfx?.play('tab');
    }

    function drawBlock(c2d, x, y, size, color, alpha = 1) {
      c2d.save();
      c2d.globalAlpha = alpha;
      c2d.fillStyle = color;
      c2d.fillRect(x + 1, y + 1, size - 2, size - 2);
      // Prism top-left highlight & inner facet
      c2d.fillStyle = 'rgba(255,255,255,0.28)';
      c2d.fillRect(x + 2, y + 2, size - 4, 4);
      c2d.strokeStyle = 'rgba(5,11,32,0.55)';
      c2d.lineWidth = 1;
      c2d.strokeRect(x + 1.5, y + 1.5, size - 3, size - 3);
      c2d.restore();
    }

    function drawMiniPiece(c2d, key, ox, oy, cellSize) {
      if (!key) return;
      const mat = SHAPES[key];
      const color = COLORS[key];
      for (let r = 0; r < mat.length; r++) {
        for (let c = 0; c < mat[r].length; c++) {
          if (mat[r][c]) drawBlock(c2d, ox + c * cellSize, oy + r * cellSize, cellSize, color, 1);
        }
      }
    }

    function drawMiniPreviews() {
      if (holdCtx && holdCanvas) {
        holdCtx.clearRect(0, 0, holdCanvas.width, holdCanvas.height);
        if (holdKey) {
          const mat = SHAPES[holdKey];
          const sz = 18;
          const ox = Math.floor((holdCanvas.width - mat[0].length * sz) / 2);
          const oy = Math.floor((holdCanvas.height - mat.length * sz) / 2);
          drawMiniPiece(holdCtx, holdKey, ox, oy, sz);
        }
      }
      if (nextCtx && nextCanvas) {
        nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
        queue.slice(0, 3).forEach((k, idx) => {
          const mat = SHAPES[k];
          const sz = 15;
          const ox = Math.floor((nextCanvas.width - mat[0].length * sz) / 2);
          const oy = 10 + idx * 54;
          drawMiniPiece(nextCtx, k, ox, oy, sz);
        });
      }
    }

    function renderBoard() {
      ctx.fillStyle = '#040a1e';
      ctx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);

      // Subtle starlight grid
      ctx.strokeStyle = 'rgba(148, 197, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let c = 1; c < COLS; c++) {
        ctx.beginPath(); ctx.moveTo(c * CELL, 0); ctx.lineTo(c * CELL, ROWS * CELL); ctx.stroke();
      }
      for (let r = 1; r < ROWS; r++) {
        ctx.beginPath(); ctx.moveTo(0, r * CELL); ctx.lineTo(COLS * CELL, r * CELL); ctx.stroke();
      }

      // Placed blocks
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (grid[r][c]) drawBlock(ctx, c * CELL, r * CELL, CELL, grid[r][c], 1);
        }
      }

      // Ghost piece + Active piece
      if (active) {
        let gy = active.y;
        while (!collides(active.mat, active.x, gy + 1)) gy++;
        const col = COLORS[active.key];
        for (let r = 0; r < active.mat.length; r++) {
          for (let c = 0; c < active.mat[r].length; c++) {
            if (!active.mat[r][c]) continue;
            if (gy + r >= 0) drawBlock(ctx, (active.x + c) * CELL, (gy + r) * CELL, CELL, col, 0.2);
            if (active.y + r >= 0) drawBlock(ctx, (active.x + c) * CELL, (active.y + r) * CELL, CELL, col, 1);
          }
        }
      }
    }

    function loop(ts) {
      if (!running || !root.isConnected) { running = false; return; }
      if (!lastTs) lastTs = ts;
      const dt = Math.min(80, ts - lastTs);
      lastTs = ts;
      if (!paused) {
        const dropInterval = Math.max(95, 760 - (level - 1) * 45);
        dropAcc += dt;
        if (dropAcc >= dropInterval) {
          dropAcc = 0;
          move(0, 1);
        }
      }
      renderBoard();
      rafId = requestAnimationFrame(loop);
    }

    function startGame() {
      grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
      bag = [];
      queue = [];
      holdKey = null;
      canHold = true;
      score = 0;
      lines = 0;
      level = 1;
      paused = false;
      gameOver = false;
      dropAcc = 0;
      lastTs = 0;
      updateHud();
      if (overlay) overlay.hidden = true;
      if (subForm) subForm.hidden = true;
      if (subMsg) subMsg.hidden = true;
      if (pauseBtn) { pauseBtn.disabled = false; pauseBtn.textContent = '⏸ Pause'; }
      if (startBtn) startBtn.textContent = '↻ Restart';
      running = true;
      spawnPiece(nextFromQueue());
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(loop);
      window.suiseiSfx?.play('pop');
    }

    function endGame() {
      running = false;
      gameOver = true;
      cancelAnimationFrame(rafId);
      renderBoard();
      if (pauseBtn) pauseBtn.disabled = true;
      if (overlay) overlay.hidden = false;
      if (ovTitle) ovTitle.textContent = `Game Over — ${score.toLocaleString()} pts`;
      if (ovSub) ovSub.textContent = `Cleared ${lines} lines · Level ${level}`;
      if (ovPlay) ovPlay.textContent = '↻ Play Again';
      if (subForm) subForm.hidden = score < 10;
      if (subBtn) { subBtn.disabled = false; subBtn.textContent = 'Submit Score 🏆'; }
      window.suiseiSfx?.play('farewell');
    }

    function togglePause() {
      if (!running || gameOver) return;
      paused = !paused;
      if (pauseBtn) pauseBtn.textContent = paused ? '▶ Resume' : '⏸ Pause';
      if (overlay) overlay.hidden = !paused;
      if (paused) {
        if (ovTitle) ovTitle.textContent = 'Paused ☄️';
        if (ovSub) ovSub.textContent = 'Press P or Resume to continue playing.';
        if (subForm) subForm.hidden = true;
        if (ovPlay) ovPlay.textContent = '▶ Resume';
      }
    }

    startBtn?.addEventListener('click', startGame);
    pauseBtn?.addEventListener('click', togglePause);
    ovPlay?.addEventListener('click', () => (paused ? togglePause() : startGame()));

    root.querySelectorAll('[data-tet-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!running && !paused) startGame();
        const act = btn.getAttribute('data-tet-act');
        if (act === 'left') move(-1, 0);
        else if (act === 'right') move(1, 0);
        else if (act === 'down') move(0, 1);
        else if (act === 'rot') tryRotate(false);
        else if (act === 'drop') hardDrop();
        else if (act === 'hold') doHold();
        renderBoard();
      });
    });

    if (!window.__suiTetrisKeyBound) {
      window.__suiTetrisKeyBound = true;
      document.addEventListener('keydown', (e) => {
        const api = window.__suiActiveTetris;
        if (!api || !api.isRunning()) return;
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        const k = e.key;
        if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' '].includes(k)) e.preventDefault();
        if (k === 'ArrowLeft') api.move(-1, 0);
        else if (k === 'ArrowRight') api.move(1, 0);
        else if (k === 'ArrowDown') api.move(0, 1);
        else if (k === 'ArrowUp' || k.toLowerCase() === 'x') api.rotate(false);
        else if (k.toLowerCase() === 'z') api.rotate(true);
        else if (k === ' ') api.drop();
        else if (k.toLowerCase() === 'c' || k === 'Shift') api.hold();
        else if (k.toLowerCase() === 'p') api.pause();
      });
    }
    window.__suiActiveTetris = {
      isRunning: () => running && root.isConnected,
      move: (dx, dy) => { move(dx, dy); renderBoard(); },
      rotate: (ccw) => { tryRotate(ccw); renderBoard(); },
      drop: () => { hardDrop(); renderBoard(); },
      hold: () => { doHold(); renderBoard(); },
      pause: () => togglePause(),
    };

    // Global D1 Leaderboard
    function renderLeaderboard(scores) {
      if (!lbList) return;
      lbList.textContent = '';
      if (!scores.length) {
        const li = document.createElement('li');
        li.className = 'tet-lb-empty';
        li.textContent = 'No scores yet — claim #1! ☄️';
        lbList.appendChild(li);
        return;
      }
      const medals = ['🥇', '🥈', '🥉'];
      scores.slice(0, 10).forEach((s, idx) => {
        const li = document.createElement('li');
        li.className = `tet-lb-row ${idx < 3 ? `top-${idx + 1}` : ''}`;
        const rk = document.createElement('span');
        rk.className = 'tlb-rank';
        rk.textContent = medals[idx] || `#${idx + 1}`;
        const nm = document.createElement('span');
        nm.className = 'tlb-name';
        nm.textContent = s.playerName;
        const sc = document.createElement('span');
        sc.className = 'tlb-score';
        sc.textContent = `${Number(s.score || 0).toLocaleString()}`;
        const ln = document.createElement('span');
        ln.className = 'tlb-lines';
        ln.textContent = `${s.lines}L`;
        li.append(rk, nm, sc, ln);
        lbList.appendChild(li);
      });
    }

    async function loadLeaderboard() {
      const base = getApiBase();
      if (base) {
        try {
          const r = await fetch(`${base}/api/tetris/leaderboard`);
          if (r.ok) {
            const d = await r.json();
            renderLeaderboard(d.scores || []);
            return;
          }
        } catch {}
      }
      try { renderLeaderboard(JSON.parse(localStorage.getItem(LOCAL_LB_KEY) || '[]')); } catch { renderLeaderboard([]); }
    }

    lbRefresh?.addEventListener('click', loadLeaderboard);

    subForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = (subName?.value || '').trim();
      if (!name) { subName?.focus(); return; }
      if (subBtn) { subBtn.disabled = true; subBtn.textContent = 'Saving…'; }
      if (subMsg) subMsg.hidden = true;
      const base = getApiBase();
      try {
        if (base) {
          const headers = { 'Content-Type': 'application/json' };
          const ak = getAdminKey();
          if (ak) headers['X-Admin-Key'] = ak;
          const r = await fetch(`${base}/api/tetris/score`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ playerName: name, clientId: getClientId(), score, lines, level }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'Could not submit score');
          renderLeaderboard(d.scores || []);
        } else {
          const cur = JSON.parse(localStorage.getItem(LOCAL_LB_KEY) || '[]');
          cur.push({ playerName: name, score, lines, level, createdAt: new Date().toISOString() });
          cur.sort((a, b) => b.score - a.score);
          const top = cur.slice(0, 10);
          localStorage.setItem(LOCAL_LB_KEY, JSON.stringify(top));
          renderLeaderboard(top);
        }
        if (subForm) subForm.hidden = true;
        if (subMsg) {
          subMsg.textContent = `🏆 Score saved for ${name}!`;
          subMsg.className = 'tet-submit-msg ok';
          subMsg.hidden = false;
        }
        window.suiseiSfx?.play('celebrate');
      } catch (err) {
        if (subMsg) {
          subMsg.textContent = err?.message || 'Submit failed';
          subMsg.className = 'tet-submit-msg err';
          subMsg.hidden = false;
        }
        if (subBtn) { subBtn.disabled = false; subBtn.textContent = 'Submit Score 🏆'; }
      }
    });

    renderBoard();
    drawMiniPreviews();
    loadLeaderboard();
  }

  /* ==================== 2. HOSHIYOMI GUESTBOOK WALL ==================== */
  function initGuestbookWall() {
    const wall = document.getElementById('gb-wall');
    const form = document.getElementById('gb-form');
    if (!wall || !form || form.dataset.bound) return;
    form.dataset.bound = '1';

    const nameIn = document.getElementById('gb-name');
    const msgIn = document.getElementById('gb-msg');
    const charEl = document.getElementById('gb-char');
    const submitBtn = document.getElementById('gb-submit-btn');
    const statusEl = document.getElementById('gb-status');
    const countEl = document.getElementById('gb-count');

    let selectedColor = 'sapphire';
    let selectedSticker = '☄️';
    let notes = [];

    if (nameIn && !nameIn.value) nameIn.value = getAdminKey() ? 'SuiiKawaii' : getSavedName();

    form.querySelectorAll('[data-gb-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedColor = btn.getAttribute('data-gb-color') || 'sapphire';
        form.querySelectorAll('[data-gb-color]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    form.querySelectorAll('[data-gb-sticker]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSticker = btn.getAttribute('data-gb-sticker') || '☄️';
        form.querySelectorAll('[data-gb-sticker]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    msgIn?.addEventListener('input', () => {
      if (charEl) charEl.textContent = `${msgIn.value.length}/240`;
    });

    function renderNotes() {
      wall.textContent = '';
      if (countEl) {
        countEl.textContent = notes.length
          ? `${notes.length} starlight ${notes.length === 1 ? 'note' : 'notes'} pinned`
          : 'Be the first to sign the starlight wall!';
      }
      if (!notes.length) {
        const em = document.createElement('div');
        em.className = 'gb-empty';
        em.textContent = 'No guestbook notes yet — pin the very first starlight card! ☄️💙';
        wall.appendChild(em);
        return;
      }

      const isAdmin = Boolean(getAdminKey());
      notes.forEach((n, idx) => {
        const card = document.createElement('article');
        card.className = `gb-note holo-card tone-${n.color || 'sapphire'}`;
        card.style.setProperty('--tilt', `${idx % 2 === 0 ? -0.9 : 0.9}deg`);

        const head = document.createElement('div');
        head.className = 'gb-note-head';
        const left = document.createElement('div');
        left.className = 'gb-note-who';
        const st = document.createElement('span');
        st.className = 'gb-note-sticker';
        st.textContent = n.sticker || '☄️';
        const auth = document.createElement('strong');
        auth.textContent = n.authorName || 'Guest';
        left.append(st, auth);
        if (n.isAdmin) {
          const badge = document.createElement('span');
          badge.className = 'cmt-author-badge';
          badge.textContent = '✦ Author';
          left.appendChild(badge);
        }
        head.appendChild(left);

        const right = document.createElement('div');
        right.className = 'gb-note-right';
        const tm = document.createElement('span');
        tm.className = 'gb-note-time';
        tm.textContent = timeAgo(n.createdAt);
        right.appendChild(tm);

        if (isAdmin || n.isMine) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'gb-del-btn';
          del.title = 'Delete note';
          del.textContent = '×';
          del.addEventListener('click', async () => {
            if (!confirm('Delete this guestbook note?')) return;
            const base = getApiBase();
            try {
              if (base) {
                const headers = { 'X-Client-Id': getClientId() };
                const ak = getAdminKey();
                if (ak) headers['X-Admin-Key'] = ak;
                const r = await fetch(`${base}/api/guestbook/${encodeURIComponent(n.id)}`, { method: 'DELETE', headers });
                if (!r.ok) throw new Error('Delete failed');
              } else {
                const cur = notes.filter((x) => x.id !== n.id);
                localStorage.setItem(LOCAL_GB_KEY, JSON.stringify(cur));
              }
              notes = notes.filter((x) => x.id !== n.id);
              renderNotes();
              window.suiseiSfx?.play('unpop');
            } catch (err) {
              alert(err?.message || 'Could not delete note');
            }
          });
          right.appendChild(del);
        }
        head.appendChild(right);

        const body = document.createElement('p');
        body.className = 'gb-note-body';
        body.textContent = n.message;

        card.append(head, body);
        wall.appendChild(card);
      });
    }

    async function loadNotes() {
      const base = getApiBase();
      if (base) {
        try {
          const r = await fetch(`${base}/api/guestbook?clientId=${encodeURIComponent(getClientId())}`);
          if (r.ok) {
            const d = await r.json();
            notes = d.notes || [];
            renderNotes();
            return;
          }
        } catch {}
      }
      try { notes = JSON.parse(localStorage.getItem(LOCAL_GB_KEY) || '[]'); } catch { notes = []; }
      renderNotes();
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ak = getAdminKey();
      const authorName = ak ? 'SuiiKawaii' : (nameIn?.value || '').trim();
      const message = (msgIn?.value || '').trim();
      if (!authorName) { nameIn?.focus(); return; }
      if (message.length < 2) { msgIn?.focus(); return; }

      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Pinning…'; }
      if (statusEl) statusEl.hidden = true;
      const base = getApiBase();
      try {
        let created;
        if (base) {
          const headers = { 'Content-Type': 'application/json' };
          if (ak) headers['X-Admin-Key'] = ak;
          const r = await fetch(`${base}/api/guestbook`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              authorName,
              clientId: getClientId(),
              message,
              color: selectedColor,
              sticker: selectedSticker,
            }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'Could not pin note');
          created = d.note;
        } else {
          created = {
            id: `gb-${Date.now()}`,
            authorName,
            isAdmin: Boolean(ak),
            isMine: true,
            message,
            color: selectedColor,
            sticker: selectedSticker,
            createdAt: new Date().toISOString(),
          };
          const local = [created, ...notes].slice(0, 48);
          localStorage.setItem(LOCAL_GB_KEY, JSON.stringify(local));
        }
        notes = [created, ...notes];
        if (msgIn) msgIn.value = '';
        if (charEl) charEl.textContent = '0/240';
        renderNotes();
        const rect = form.getBoundingClientRect();
        window.burstSparklesAt?.(rect.left + rect.width / 2, rect.top + 30, 18);
        window.suiseiSfx?.play('celebrate');
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = err?.message || 'Failed to pin note';
          statusEl.hidden = false;
        }
        window.suiseiSfx?.play('unpop');
      } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Pin Note ☄️'; }
      }
    });

    loadNotes();
  }

  function bootArcade() {
    initSuiseiTetris();
    initGuestbookWall();
  }

  document.addEventListener('astro:page-load', bootArcade);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootArcade);
  else bootArcade();
})();
