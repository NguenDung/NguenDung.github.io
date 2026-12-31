/* ============================================================================
 * SuiiKawaii Arcade & Guestbook Engine:
 * 1. TETR.IO-Grade Suisei Prism Tetris (60fps):
 *    - 7-Bag Randomizer, 5-Piece Next Queue, Ghost Piece, Hold
 *    - Exact SRS JLSTZ & I Wall Kicks + TETR.IO SRS+ 180° Spin (`A`)
 *    - T-Spin & T-Spin Mini Detection (3-Corner + Front-Corner / 5th-Kick Rule)
 *    - Back-to-Back (`B2B`), Combo (`REN`), Perfect Clear (`ALL CLEAR!!`)
 *    - 500ms Lock Delay (15 Move-Reset Cap), Live Lock Bar, Lock Flash & Board Bounce
 *    - Real DAS / ARR / SDF Handling Engine + Live Tuning Drawer (`localStorage`)
 *    - Live PPS Telemetry + Cloudflare D1 Global Top-10 Leaderboard
 * 2. Hoshiyomi Starlight Guestbook Wall + Paint-Style Freehand Signature Pad:
 *    - Smooth Pointer Bézier Drawing, 7 Glowing Inks, S/M/L Brushes, Eraser, Undo, Clear
 *    - Transparent WebP/PNG Data URL Upload (Text, Drawing, or Both) + Lightbox Zoom
 * ============================================================================ */
(() => {
  if (window.__suiseiArcadeLoaded) return;
  window.__suiseiArcadeLoaded = true;

  const CLIENT_ID_KEY = 'sui-client-id-v1';
  const ADMIN_KEY_STORAGE = 'sui-admin-key-v1';
  const PROFILE_KEY = 'sui-comment-profile-v1';
  const TET_BEST_KEY = 'sui-tetris-best-v1';
  const TET_HANDLING_KEY = 'sui-tetris-handling-v1';
  const LOCAL_LB_KEY = 'sui-local-tetris-lb-v1';
  const LOCAL_GB_KEY = 'sui-local-guestbook-v1';
  const SAFE_SIG_RE = /^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/i;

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

  /* ==================== 1. TETR.IO-GRADE SUISEI PRISM TETRIS ==================== */
  const COLS = 10;
  const ROWS = 20;
  const CELL = 26;
  const LOCK_DELAY_MS = 500;
  const MAX_LOCK_RESETS = 15;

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

  // Exact SRS Wall Kick Tables (Screen Coordinates: +x right, +y DOWN)
  const KICKS_JLSTZ = {
    '0>1': [[0,0], [-1,0], [-1,-1], [0,2], [-1,2]],
    '1>0': [[0,0], [1,0], [1,1], [0,-2], [1,-2]],
    '1>2': [[0,0], [1,0], [1,1], [0,-2], [1,-2]],
    '2>1': [[0,0], [-1,0], [-1,-1], [0,2], [-1,2]],
    '2>3': [[0,0], [1,0], [1,-1], [0,2], [1,2]],
    '3>2': [[0,0], [-1,0], [-1,1], [0,-2], [-1,-2]],
    '3>0': [[0,0], [-1,0], [-1,1], [0,-2], [-1,-2]],
    '0>3': [[0,0], [1,0], [1,-1], [0,2], [1,2]],
  };

  const KICKS_I = {
    '0>1': [[0,0], [-2,0], [1,0], [-2,1], [1,-2]],
    '1>0': [[0,0], [2,0], [-1,0], [2,-1], [-1,2]],
    '1>2': [[0,0], [-1,0], [2,0], [-1,-2], [2,1]],
    '2>1': [[0,0], [1,0], [-2,0], [1,2], [-2,-1]],
    '2>3': [[0,0], [2,0], [-1,0], [2,-1], [-1,2]],
    '3>2': [[0,0], [-2,0], [1,0], [-2,1], [1,-2]],
    '3>0': [[0,0], [1,0], [-2,0], [1,2], [-2,-1]],
    '0>3': [[0,0], [-1,0], [2,0], [-1,-2], [2,1]],
  };

  // TETR.IO SRS+ 180° Kick Table (+y DOWN)
  const KICKS_180 = {
    '0>2': [[0,0], [0,-1], [1,-1], [-1,-1], [1,0], [-1,0]],
    '2>0': [[0,0], [0,1], [-1,1], [1,1], [-1,0], [1,0]],
    '1>3': [[0,0], [1,0], [1,-2], [1,-1], [0,-2], [0,-1]],
    '3>1': [[0,0], [-1,0], [-1,-2], [-1,-1], [0,-2], [0,-1]],
  };

  function cloneMat(m) { return m.map((r) => r.slice()); }
  function rotateCW(m) {
    const n = m.length;
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => m[n - 1 - c][r]));
  }
  function rotateCCW(m) {
    const n = m.length;
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => m[c][n - 1 - r]));
  }
  function rotate180(m) {
    const n = m.length;
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => m[n - 1 - r][n - 1 - c]));
  }

  function loadHandling() {
    const def = { das: 133, arr: 16, sdf: 20 };
    try {
      const saved = JSON.parse(localStorage.getItem(TET_HANDLING_KEY) || '{}');
      return {
        das: Math.max(60, Math.min(220, Number(saved.das ?? def.das) || def.das)),
        arr: Math.max(0, Math.min(50, Number(saved.arr ?? def.arr))),
        sdf: Math.max(5, Math.min(41, Number(saved.sdf ?? def.sdf) || def.sdf)),
      };
    } catch {
      return def;
    }
  }

  function saveHandling(h) {
    try { localStorage.setItem(TET_HANDLING_KEY, JSON.stringify(h)); } catch {}
  }

  function initSuiseiTetris() {
    const root = document.getElementById('suisei-tetris-root');
    if (!root || root.dataset.bound) return;
    root.dataset.bound = '1';

    const boardCanvas = document.getElementById('tet-board-canvas');
    const holdCanvas = document.getElementById('tet-hold-canvas');
    const nextCanvas = document.getElementById('tet-next-canvas');
    const stageFrame = document.getElementById('tet-stage-frame');
    const ctx = boardCanvas?.getContext('2d');
    const holdCtx = holdCanvas?.getContext('2d');
    const nextCtx = nextCanvas?.getContext('2d');
    if (!ctx) return;

    const scoreEl = document.getElementById('tet-score');
    const linesEl = document.getElementById('tet-lines');
    const levelEl = document.getElementById('tet-level');
    const bestEl = document.getElementById('tet-best');
    const ppsEl = document.getElementById('tet-pps');
    const b2bEl = document.getElementById('tet-b2b');
    const comboEl = document.getElementById('tet-combo');
    const tspinEl = document.getElementById('tet-tspins');
    const lockFillEl = document.getElementById('tet-lock-fill');

    const startBtn = document.getElementById('tet-start-btn');
    const pauseBtn = document.getElementById('tet-pause-btn');
    const handlingBtn = document.getElementById('tet-handling-btn');
    const handlingPanel = document.getElementById('tet-handling-panel');
    const dasIn = document.getElementById('tet-das');
    const arrIn = document.getElementById('tet-arr');
    const sdfIn = document.getElementById('tet-sdf');
    const dasVal = document.getElementById('tet-das-val');
    const arrVal = document.getElementById('tet-arr-val');
    const sdfVal = document.getElementById('tet-sdf-val');

    const overlay = document.getElementById('tet-overlay');
    const ovTitle = document.getElementById('tet-ov-title');
    const ovSub = document.getElementById('tet-ov-sub');
    const ovPlay = document.getElementById('tet-ov-play');
    const subForm = document.getElementById('tet-submit-form');
    const subName = document.getElementById('tet-player-name');
    const subBtn = document.getElementById('tet-submit-btn');
    const subMsg = document.getElementById('tet-submit-msg');
    const calloutMain = document.getElementById('tet-callout-main');
    const badgeB2b = document.getElementById('tet-badge-b2b');
    const badgeCombo = document.getElementById('tet-badge-combo');
    const lbList = document.getElementById('tet-lb-list');
    const lbRefresh = document.getElementById('tet-lb-refresh');

    let bestScore = Number(localStorage.getItem(TET_BEST_KEY) || 0);
    if (bestEl) bestEl.textContent = bestScore.toLocaleString();
    if (subName && !subName.value) subName.value = getAdminKey() ? 'SuiiKawaii' : getSavedName();

    let handling = loadHandling();
    function syncHandlingUI() {
      if (dasIn) dasIn.value = String(handling.das);
      if (arrIn) arrIn.value = String(handling.arr);
      if (sdfIn) sdfIn.value = String(handling.sdf);
      if (dasVal) dasVal.textContent = `${handling.das}ms`;
      if (arrVal) arrVal.textContent = handling.arr === 0 ? '0ms (∞)' : `${handling.arr}ms`;
      if (sdfVal) sdfVal.textContent = handling.sdf >= 41 ? '∞' : `${handling.sdf}×`;
    }
    syncHandlingUI();

    handlingBtn?.addEventListener('click', () => {
      if (!handlingPanel) return;
      const open = handlingPanel.hidden;
      handlingPanel.hidden = !open;
      handlingBtn.setAttribute('aria-expanded', String(open));
      handlingBtn.classList.toggle('active', open);
    });

    dasIn?.addEventListener('input', () => { handling.das = Number(dasIn.value); saveHandling(handling); syncHandlingUI(); });
    arrIn?.addEventListener('input', () => { handling.arr = Number(arrIn.value); saveHandling(handling); syncHandlingUI(); });
    sdfIn?.addEventListener('input', () => { handling.sdf = Number(sdfIn.value); saveHandling(handling); syncHandlingUI(); });

    root.querySelectorAll('[data-tet-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.getAttribute('data-tet-preset');
        if (p === 'pro') handling = { das: 100, arr: 0, sdf: 41 };
        else if (p === 'chill') handling = { das: 167, arr: 33, sdf: 10 };
        else handling = { das: 133, arr: 16, sdf: 20 };
        saveHandling(handling);
        syncHandlingUI();
        window.suiseiSfx?.play('tab');
      });
    });

    // Core Game State
    let grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    let bag = [];
    let queue = [];
    let active = null; // { key, mat, x, y, rot }
    let holdKey = null;
    let canHold = true;
    let score = 0;
    let lines = 0;
    let level = 1;
    let b2b = 0;
    let combo = -1;
    let tSpins = 0;
    let piecesPlaced = 0;
    let activeElapsedMs = 0;
    let running = false;
    let paused = false;
    let gameOver = false;

    // Timers & Lock Delay
    let dropAcc = 0;
    let softDropAcc = 0;
    let lockTimer = 0;
    let lockResets = 0;
    let lowestY = -4;
    let lastAction = 'spawn'; // 'spawn' | 'move' | 'rotate' | 'drop'
    let lastKickIdx = 0;
    let lastTs = 0;
    let rafId = 0;

    // Visual Juice: Lock Flash Cells & Line Clear Particles
    let flashCells = []; // { x, y, alpha }
    let particles = []; // { x, y, vx, vy, color, life, size }
    let calloutTimer = null;
    let bounceTimer = null;

    // DAS / ARR / Soft-Drop Key State
    const held = { left: false, right: false, down: false };
    let moveDir = 0; // -1, 0, 1
    let dasElapsed = 0;
    let arrElapsed = 0;

    function refillBag() {
      const fresh = PIECE_KEYS.slice();
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
      }
      bag.push(...fresh);
    }

    function nextFromQueue() {
      while (queue.length < 6) {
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

    function isOccupiedCell(cx, cy) {
      if (cx < 0 || cx >= COLS || cy >= ROWS) return true;
      if (cy < 0) return false;
      return Boolean(grid[cy][cx]);
    }

    function isGrounded() {
      return active ? collides(active.mat, active.x, active.y + 1) : false;
    }

    function resetLockIfAllowed() {
      if (!active) return;
      if (active.y > lowestY) {
        lowestY = active.y;
        lockResets = 0;
        lockTimer = 0;
        return;
      }
      if (isGrounded() && lockResets < MAX_LOCK_RESETS) {
        lockTimer = 0;
        lockResets++;
      }
    }

    function triggerBoardBounce(dx = 0, dy = 4) {
      if (!stageFrame) return;
      stageFrame.style.setProperty('--tet-bx', `${dx}px`);
      stageFrame.style.setProperty('--tet-by', `${dy}px`);
      stageFrame.classList.remove('bouncing');
      void stageFrame.offsetWidth;
      stageFrame.classList.add('bouncing');
      clearTimeout(bounceTimer);
      bounceTimer = setTimeout(() => stageFrame.classList.remove('bouncing'), 150);
    }

    function spawnSparks(px, py, color, count = 8) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 3.4;
        particles.push({
          x: px,
          y: py,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.2,
          color,
          life: 1,
          size: 2 + Math.random() * 2.5,
        });
      }
    }

    function showCallout(text, tone = 'cyan') {
      if (!calloutMain) return;
      calloutMain.textContent = text;
      calloutMain.className = `tet-callout-main tone-${tone}`;
      calloutMain.hidden = false;
      calloutMain.classList.remove('pop');
      void calloutMain.offsetWidth;
      calloutMain.classList.add('pop');
      clearTimeout(calloutTimer);
      calloutTimer = setTimeout(() => { calloutMain.hidden = true; }, 1450);
    }

    function syncBadges() {
      if (badgeB2b) {
        if (b2b >= 2) {
          badgeB2b.textContent = `B2B ×${b2b - 1}`;
          badgeB2b.hidden = false;
        } else {
          badgeB2b.hidden = true;
        }
      }
      if (badgeCombo) {
        if (combo >= 1) {
          badgeCombo.textContent = `COMBO ×${combo}`;
          badgeCombo.hidden = false;
        } else {
          badgeCombo.hidden = true;
        }
      }
    }

    function updateHud() {
      if (scoreEl) scoreEl.textContent = score.toLocaleString();
      if (linesEl) linesEl.textContent = String(lines);
      if (levelEl) levelEl.textContent = String(level);
      if (b2bEl) b2bEl.textContent = b2b >= 2 ? `×${b2b - 1}` : '—';
      if (comboEl) comboEl.textContent = combo >= 1 ? `×${combo}` : '—';
      if (tspinEl) tspinEl.textContent = String(tSpins);
      if (ppsEl) {
        const secs = activeElapsedMs / 1000;
        ppsEl.textContent = secs >= 0.4 ? (piecesPlaced / secs).toFixed(2) : '0.00';
      }
      if (score > bestScore) {
        bestScore = score;
        try { localStorage.setItem(TET_BEST_KEY, String(bestScore)); } catch {}
        if (bestEl) bestEl.textContent = bestScore.toLocaleString();
      }
      syncBadges();
    }

    function spawnPiece(key) {
      const mat = cloneMat(SHAPES[key]);
      const px = Math.floor((COLS - mat[0].length) / 2);
      const py = key === 'I' ? -1 : 0;
      active = { key, mat, x: px, y: py, rot: 0 };
      canHold = true;
      lockTimer = 0;
      lockResets = 0;
      lowestY = py;
      lastAction = 'spawn';
      lastKickIdx = 0;
      dropAcc = 0;
      if (collides(active.mat, active.x, active.y)) {
        endGame();
      }
      drawMiniPreviews();
    }

    function detectTSpin() {
      if (!active || active.key !== 'T' || lastAction !== 'rotate') return null;
      const cx = active.x + 1;
      const cy = active.y + 1;
      const tl = isOccupiedCell(cx - 1, cy - 1);
      const tr = isOccupiedCell(cx + 1, cy - 1);
      const bl = isOccupiedCell(cx - 1, cy + 1);
      const br = isOccupiedCell(cx + 1, cy + 1);
      const total = Number(tl) + Number(tr) + Number(bl) + Number(br);
      if (total < 3) return null;

      let frontCount = 0;
      if (active.rot === 0) frontCount = Number(tl) + Number(tr);
      else if (active.rot === 1) frontCount = Number(tr) + Number(br);
      else if (active.rot === 2) frontCount = Number(br) + Number(bl);
      else frontCount = Number(bl) + Number(tl);

      if (frontCount === 2 || lastKickIdx === 4) return 'full';
      return 'mini';
    }

    function lockPiece() {
      if (!active) return;
      const tSpinKind = detectTSpin();
      const { mat, x, y, key } = active;
      const pieceColor = COLORS[key];

      for (let r = 0; r < mat.length; r++) {
        for (let c = 0; c < mat[r].length; c++) {
          if (!mat[r][c]) continue;
          const ny = y + r;
          if (ny < 0) { endGame(); return; }
          grid[ny][x + c] = pieceColor;
          flashCells.push({ x: x + c, y: ny, alpha: 0.72 });
        }
      }
      piecesPlaced++;

      // Clear completed rows
      const clearedRows = [];
      for (let r = ROWS - 1; r >= 0; r--) {
        if (grid[r].every(Boolean)) {
          clearedRows.push(r);
          grid.splice(r, 1);
          grid.unshift(Array(COLS).fill(null));
          r++;
        }
      }
      const cleared = clearedRows.length;

      // Check Perfect Clear (All Clear)
      const isAllClear = cleared > 0 && grid.every((row) => row.every((cell) => !cell));

      // Line clear sparks
      clearedRows.forEach((rowIdx) => {
        for (let c = 0; c < COLS; c += 2) {
          spawnSparks((c + 0.5) * CELL, (rowIdx + 0.5) * CELL, '#fde047', 4);
        }
      });

      // Scoring & Callouts (TETR.IO / Guideline)
      let basePts = 0;
      let label = '';
      let tone = 'cyan';
      let isDifficult = false;

      if (tSpinKind === 'full') {
        tSpins++;
        basePts = [400, 800, 1200, 1600][cleared] || 1600;
        if (cleared > 0) isDifficult = true;
        label = ['T-SPIN!', 'T-SPIN SINGLE!', 'T-SPIN DOUBLE!!', 'T-SPIN TRIPLE!! ☄️'][cleared] || 'T-SPIN!!';
        tone = 'violet';
      } else if (tSpinKind === 'mini') {
        tSpins++;
        basePts = [100, 200, 400][cleared] || 400;
        if (cleared > 0) isDifficult = true;
        label = ['T-SPIN MINI', 'MINI T-SPIN SINGLE', 'MINI T-SPIN DOUBLE'][cleared] || 'T-SPIN MINI';
        tone = 'violet';
      } else if (cleared > 0) {
        basePts = [0, 100, 300, 500, 800][cleared] || 800;
        if (cleared === 4) {
          isDifficult = true;
          label = 'QUAD!! STELLAR!! ☄️';
          tone = 'gold';
        } else if (cleared === 3) {
          label = 'TRIPLE! ✨';
          tone = 'cyan';
        } else if (cleared === 2) {
          label = 'DOUBLE! 💙';
          tone = 'cyan';
        }
      }

      if (cleared > 0) {
        combo++;
        if (isDifficult) b2b++;
        else b2b = 0;

        let gained = basePts * level;
        if (isDifficult && b2b >= 2) gained = Math.round(gained * 1.5);
        if (combo >= 1) gained += 50 * combo * level;
        if (isAllClear) {
          gained += 2000 * level;
          label = 'ALL CLEAR!! ✨☄️';
          tone = 'gold';
        }

        score += gained;
        lines += cleared;
        level = Math.min(20, Math.floor(lines / 10) + 1);
        window.suiseiAchievements?.unlock('tetris-star');

        if (isAllClear || cleared === 4 || (tSpinKind === 'full' && cleared >= 2)) {
          triggerBoardBounce(0, 6);
          const rect = boardCanvas.getBoundingClientRect();
          window.launchSuiseiFireworks?.(rect.left + rect.width / 2, rect.top + rect.height * 0.36, 5);
          window.suiseiSfx?.play('celebrate');
        } else {
          triggerBoardBounce(0, 3);
          window.suiseiSfx?.play('pop');
        }
        if (label) showCallout(label, tone);
      } else {
        combo = -1;
        if (tSpinKind) {
          score += basePts * level;
          showCallout(label, 'violet');
          window.suiseiSfx?.play('pop');
        } else {
          window.suiseiSfx?.play('tab');
        }
      }

      updateHud();
      spawnPiece(nextFromQueue());
    }

    function moveHorizontal(dx) {
      if (!active || !running || paused) return false;
      if (!collides(active.mat, active.x + dx, active.y)) {
        active.x += dx;
        lastAction = 'move';
        resetLockIfAllowed();
        return true;
      }
      return false;
    }

    function moveDown(isSoft = false) {
      if (!active || !running || paused) return false;
      if (!collides(active.mat, active.x, active.y + 1)) {
        active.y++;
        if (active.y > lowestY) {
          lowestY = active.y;
          lockResets = 0;
        }
        lockTimer = 0;
        lastAction = 'move';
        if (isSoft) {
          score += 1;
          updateHud();
        }
        return true;
      }
      return false;
    }

    function instantSoftDrop() {
      if (!active || !running || paused) return;
      let dist = 0;
      while (!collides(active.mat, active.x, active.y + 1)) {
        active.y++;
        dist++;
      }
      if (dist > 0) {
        if (active.y > lowestY) {
          lowestY = active.y;
          lockResets = 0;
        }
        lockTimer = 0;
        lastAction = 'move';
        score += dist;
        updateHud();
      }
    }

    function hardDrop() {
      if (!active || !running || paused) return;
      let dist = 0;
      while (!collides(active.mat, active.x, active.y + 1)) {
        active.y++;
        dist++;
      }
      if (dist > 0) {
        score += dist * 2;
        lastAction = 'drop';
      }
      // Hard drop sparkle trail
      spawnSparks((active.x + active.mat[0].length / 2) * CELL, (active.y + 1) * CELL, COLORS[active.key], 7);
      triggerBoardBounce(0, 4);
      updateHud();
      lockPiece();
    }

    function tryRotate(dir) {
      // dir: 1 = CW, -1 = CCW, 2 = 180°
      if (!active || !running || paused || active.key === 'O') return;
      const fromRot = active.rot;
      const toRot = (fromRot + (dir === -1 ? 3 : dir === 2 ? 2 : 1)) % 4;
      const rotated =
        dir === 1 ? rotateCW(active.mat) : dir === -1 ? rotateCCW(active.mat) : rotate180(active.mat);

      const transition = `${fromRot}>${toRot}`;
      const kickTable =
        dir === 2
          ? KICKS_180[transition] || [[0, 0]]
          : active.key === 'I'
            ? KICKS_I[transition] || [[0, 0]]
            : KICKS_JLSTZ[transition] || [[0, 0]];

      for (let i = 0; i < kickTable.length; i++) {
        const [kx, ky] = kickTable[i];
        if (!collides(rotated, active.x + kx, active.y + ky)) {
          active.mat = rotated;
          active.x += kx;
          active.y += ky;
          active.rot = toRot;
          lastAction = 'rotate';
          lastKickIdx = i;
          resetLockIfAllowed();
          window.suiseiSfx?.play('pop');
          return;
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

    function drawBlock(c2d, x, y, size, color, alpha = 1, isGhost = false) {
      c2d.save();
      c2d.globalAlpha = alpha;
      if (isGhost) {
        c2d.fillStyle = color;
        c2d.globalAlpha = 0.14;
        c2d.fillRect(x + 2, y + 2, size - 4, size - 4);
        c2d.globalAlpha = 0.55;
        c2d.strokeStyle = color;
        c2d.lineWidth = 1.5;
        c2d.strokeRect(x + 2, y + 2, size - 4, size - 4);
        c2d.restore();
        return;
      }
      c2d.fillStyle = color;
      c2d.fillRect(x + 1, y + 1, size - 2, size - 2);
      // Prism specular facet
      c2d.fillStyle = 'rgba(255,255,255,0.3)';
      c2d.fillRect(x + 2, y + 2, size - 4, 4);
      c2d.fillStyle = 'rgba(4,10,28,0.22)';
      c2d.fillRect(x + 2, y + size - 5, size - 4, 3);
      c2d.strokeStyle = 'rgba(5,11,32,0.58)';
      c2d.lineWidth = 1;
      c2d.strokeRect(x + 1.5, y + 1.5, size - 3, size - 3);
      c2d.restore();
    }

    function drawMiniPiece(c2d, key, ox, oy, cellSize, alpha = 1) {
      if (!key) return;
      const mat = SHAPES[key];
      const color = COLORS[key];
      // Trim empty rows for tight vertical centering
      let minR = mat.length, maxR = -1, minC = mat[0].length, maxC = -1;
      for (let r = 0; r < mat.length; r++) {
        for (let c = 0; c < mat[r].length; c++) {
          if (mat[r][c]) {
            if (r < minR) minR = r;
            if (r > maxR) maxR = r;
            if (c < minC) minC = c;
            if (c > maxC) maxC = c;
          }
        }
      }
      const w = (maxC - minC + 1) * cellSize;
      const h = (maxR - minR + 1) * cellSize;
      const sx = ox - w / 2;
      const sy = oy - h / 2;
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          if (mat[r][c]) drawBlock(c2d, sx + (c - minC) * cellSize, sy + (r - minR) * cellSize, cellSize, color, alpha);
        }
      }
    }

    function drawMiniPreviews() {
      if (holdCtx && holdCanvas) {
        holdCtx.clearRect(0, 0, holdCanvas.width, holdCanvas.height);
        if (holdKey) {
          drawMiniPiece(holdCtx, holdKey, holdCanvas.width / 2, holdCanvas.height / 2, 17, canHold ? 1 : 0.38);
        }
      }
      if (nextCtx && nextCanvas) {
        nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
        queue.slice(0, 5).forEach((k, idx) => {
          const sz = idx === 0 ? 16 : 13.5;
          const cy = 28 + idx * 50;
          drawMiniPiece(nextCtx, k, nextCanvas.width / 2, cy, sz, idx === 0 ? 1 : 0.88);
        });
      }
    }

    function renderBoard(dt = 16) {
      ctx.fillStyle = '#040a1e';
      ctx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);

      // Subtle starlight grid
      ctx.strokeStyle = 'rgba(148, 197, 255, 0.075)';
      ctx.lineWidth = 1;
      for (let c = 1; c < COLS; c++) {
        ctx.beginPath(); ctx.moveTo(c * CELL, 0); ctx.lineTo(c * CELL, ROWS * CELL); ctx.stroke();
      }
      for (let r = 1; r < ROWS; r++) {
        ctx.beginPath(); ctx.moveTo(0, r * CELL); ctx.lineTo(COLS * CELL, r * CELL); ctx.stroke();
      }

      // Danger top line glow
      ctx.fillStyle = 'rgba(251, 113, 133, 0.12)';
      ctx.fillRect(0, 0, COLS * CELL, 2);

      // Placed blocks
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (grid[r][c]) drawBlock(ctx, c * CELL, r * CELL, CELL, grid[r][c], 1);
        }
      }

      // Lock Flash overlay
      if (flashCells.length) {
        for (let i = flashCells.length - 1; i >= 0; i--) {
          const f = flashCells[i];
          ctx.save();
          ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha.toFixed(2)})`;
          ctx.fillRect(f.x * CELL + 1, f.y * CELL + 1, CELL - 2, CELL - 2);
          ctx.restore();
          f.alpha -= dt * 0.0042;
          if (f.alpha <= 0) flashCells.splice(i, 1);
        }
      }

      // Ghost piece + Active piece
      if (active) {
        let gy = active.y;
        while (!collides(active.mat, active.x, gy + 1)) gy++;
        const col = COLORS[active.key];
        const lockDim = isGrounded() ? 1 - (lockTimer / LOCK_DELAY_MS) * 0.25 : 1;
        for (let r = 0; r < active.mat.length; r++) {
          for (let c = 0; c < active.mat[r].length; c++) {
            if (!active.mat[r][c]) continue;
            if (gy + r >= 0 && gy !== active.y) {
              drawBlock(ctx, (active.x + c) * CELL, (gy + r) * CELL, CELL, col, 1, true);
            }
            if (active.y + r >= 0) {
              drawBlock(ctx, (active.x + c) * CELL, (active.y + r) * CELL, CELL, col, lockDim, false);
            }
          }
        }
      }

      // Starlight particles
      if (particles.length) {
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.14;
          p.life -= dt * 0.0024;
          if (p.life <= 0) { particles.splice(i, 1); continue; }
          ctx.save();
          ctx.globalAlpha = p.life;
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
          ctx.restore();
        }
      }

      // Update Lock Delay visual bar
      if (lockFillEl) {
        const pct = running && !paused && isGrounded() ? Math.max(0, 100 - (lockTimer / LOCK_DELAY_MS) * 100) : 0;
        lockFillEl.style.width = `${pct}%`;
        lockFillEl.classList.toggle('active', pct > 0);
      }
    }

    function loop(ts) {
      if (!running || !root.isConnected) { running = false; return; }
      if (!lastTs) lastTs = ts;
      const dt = Math.min(50, ts - lastTs);
      lastTs = ts;

      if (!paused && active) {
        activeElapsedMs += dt;

        // 1. DAS / ARR Horizontal Handling
        if (moveDir !== 0) {
          dasElapsed += dt;
          if (dasElapsed >= handling.das) {
            if (handling.arr === 0) {
              while (moveHorizontal(moveDir)) {}
            } else {
              arrElapsed += dt;
              while (arrElapsed >= handling.arr) {
                arrElapsed -= handling.arr;
                if (!moveHorizontal(moveDir)) break;
              }
            }
          }
        }

        // 2. Gravity & Soft Drop (SDF)
        const baseGravity = Math.max(45, Math.round(780 * Math.pow(0.84, level - 1)));
        if (held.down) {
          if (handling.sdf >= 41) {
            instantSoftDrop();
          } else {
            const sdInterval = Math.max(12, baseGravity / handling.sdf);
            softDropAcc += dt;
            while (softDropAcc >= sdInterval) {
              softDropAcc -= sdInterval;
              if (!moveDown(true)) break;
            }
          }
        } else {
          softDropAcc = 0;
          dropAcc += dt;
          while (dropAcc >= baseGravity) {
            dropAcc -= baseGravity;
            if (!moveDown(false)) break;
          }
        }

        // 3. 500ms Lock Delay
        if (isGrounded()) {
          lockTimer += dt;
          if (lockTimer >= LOCK_DELAY_MS) {
            lockPiece();
          }
        } else {
          lockTimer = 0;
        }

        // Smooth live PPS ticker (~6x/sec)
        if (ppsEl && Math.floor(activeElapsedMs / 160) !== Math.floor((activeElapsedMs - dt) / 160)) {
          const secs = activeElapsedMs / 1000;
          ppsEl.textContent = secs >= 0.4 ? (piecesPlaced / secs).toFixed(2) : '0.00';
        }
      }

      renderBoard(dt);
      rafId = requestAnimationFrame(loop);
    }

    function clearHeldKeys() {
      held.left = false;
      held.right = false;
      held.down = false;
      moveDir = 0;
      dasElapsed = 0;
      arrElapsed = 0;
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
      b2b = 0;
      combo = -1;
      tSpins = 0;
      piecesPlaced = 0;
      activeElapsedMs = 0;
      paused = false;
      gameOver = false;
      dropAcc = 0;
      softDropAcc = 0;
      lockTimer = 0;
      lockResets = 0;
      flashCells = [];
      particles = [];
      lastTs = 0;
      clearHeldKeys();
      updateHud();
      if (calloutMain) calloutMain.hidden = true;
      if (overlay) overlay.hidden = true;
      if (subForm) subForm.hidden = true;
      if (subMsg) subMsg.hidden = true;
      if (pauseBtn) { pauseBtn.disabled = false; pauseBtn.textContent = '⏸ Pause'; }
      if (startBtn) startBtn.textContent = '↻ Restart (R)';
      running = true;
      spawnPiece(nextFromQueue());
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(loop);
      window.suiseiSfx?.play('pop');
    }

    function endGame() {
      running = false;
      gameOver = true;
      clearHeldKeys();
      cancelAnimationFrame(rafId);
      renderBoard(0);
      if (pauseBtn) pauseBtn.disabled = true;
      if (overlay) overlay.hidden = false;
      if (ovTitle) ovTitle.textContent = `Game Over — ${score.toLocaleString()} pts`;
      const secs = Math.max(0.5, activeElapsedMs / 1000);
      if (ovSub) ovSub.textContent = `${lines}L · Lv.${level} · ${(piecesPlaced / secs).toFixed(2)} PPS · ${tSpins} T-Spins`;
      if (ovPlay) ovPlay.textContent = '↻ Play Again (R)';
      if (subForm) subForm.hidden = score < 10;
      if (subBtn) { subBtn.disabled = false; subBtn.textContent = 'Submit Score 🏆'; }
      window.suiseiSfx?.play('farewell');
    }

    function togglePause() {
      if (!running || gameOver) return;
      paused = !paused;
      clearHeldKeys();
      if (pauseBtn) pauseBtn.textContent = paused ? '▶ Resume' : '⏸ Pause';
      if (overlay) overlay.hidden = !paused;
      if (paused) {
        if (ovTitle) ovTitle.textContent = 'Paused ☄️';
        if (ovSub) ovSub.textContent = 'Press P / Esc to resume or R to quick restart.';
        if (subForm) subForm.hidden = true;
        if (ovPlay) ovPlay.textContent = '▶ Resume';
      }
    }

    function onDirDown(dir) {
      if (dir === -1) held.left = true;
      else held.right = true;
      moveDir = dir;
      dasElapsed = 0;
      arrElapsed = 0;
      moveHorizontal(dir);
      renderBoard(0);
    }

    function onDirUp(dir) {
      if (dir === -1) held.left = false;
      else held.right = false;
      if (held.left && !held.right) { moveDir = -1; dasElapsed = 0; arrElapsed = 0; }
      else if (held.right && !held.left) { moveDir = 1; dasElapsed = 0; arrElapsed = 0; }
      else { moveDir = 0; dasElapsed = 0; arrElapsed = 0; }
    }

    startBtn?.addEventListener('click', startGame);
    pauseBtn?.addEventListener('click', togglePause);
    ovPlay?.addEventListener('click', () => (paused ? togglePause() : startGame()));

    root.querySelectorAll('[data-tet-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!running && !paused) startGame();
        const act = btn.getAttribute('data-tet-act');
        if (act === 'left') moveHorizontal(-1);
        else if (act === 'right') moveHorizontal(1);
        else if (act === 'down') moveDown(true);
        else if (act === 'cw') tryRotate(1);
        else if (act === 'ccw') tryRotate(-1);
        else if (act === '180') tryRotate(2);
        else if (act === 'drop') hardDrop();
        else if (act === 'hold') doHold();
        renderBoard(0);
      });
    });

    if (!window.__suiTetrisKeyBound) {
      window.__suiTetrisKeyBound = true;
      document.addEventListener('keydown', (e) => {
        const api = window.__suiActiveTetris;
        if (!api || !api.isConnected()) return;
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || document.body.classList.contains('modal-open')) return;
        const k = e.key;
        const kl = k.toLowerCase();

        // Allow 'R' quick restart even on Game Over or while playing
        if (kl === 'r' && (api.isRunning() || api.isGameOver()) && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          if (!e.repeat) api.restart();
          return;
        }
        if (!api.isRunning()) return;

        if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' '].includes(k)) e.preventDefault();
        if (e.repeat) return; // Custom DAS/ARR handles repeats cleanly!

        if (k === 'ArrowLeft') api.dirDown(-1);
        else if (k === 'ArrowRight') api.dirDown(1);
        else if (k === 'ArrowDown') api.softDown(true);
        else if (k === 'ArrowUp' || kl === 'x') api.rotate(1);
        else if (kl === 'z' || k === 'Control') api.rotate(-1);
        else if (kl === 'a') api.rotate(2);
        else if (k === ' ') api.drop();
        else if (kl === 'c' || k === 'Shift') api.hold();
        else if (kl === 'p' || k === 'Escape') api.pause();
      });

      document.addEventListener('keyup', (e) => {
        const api = window.__suiActiveTetris;
        if (!api) return;
        if (e.key === 'ArrowLeft') api.dirUp(-1);
        else if (e.key === 'ArrowRight') api.dirUp(1);
        else if (e.key === 'ArrowDown') api.softDown(false);
      });

      window.addEventListener('blur', () => window.__suiActiveTetris?.clearHeld());
    }

    window.__suiActiveTetris = {
      isConnected: () => root.isConnected,
      isRunning: () => running && root.isConnected,
      isGameOver: () => gameOver && root.isConnected,
      dirDown: onDirDown,
      dirUp: onDirUp,
      softDown: (on) => { held.down = on; if (on && handling.sdf >= 41) instantSoftDrop(); },
      rotate: (dir) => { tryRotate(dir); renderBoard(0); },
      drop: () => { hardDrop(); renderBoard(0); },
      hold: () => { doHold(); renderBoard(0); },
      pause: () => togglePause(),
      restart: () => startGame(),
      clearHeld: clearHeldKeys,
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

    renderBoard(0);
    drawMiniPreviews();
    loadLeaderboard();
  }

  /* ==================== 2. HOSHIYOMI GUESTBOOK + PAINT SIGNATURE PAD ==================== */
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

    // Paint Signature Pad Controls
    const drawToggle = document.getElementById('gb-draw-toggle');
    const sigPanel = document.getElementById('gb-sig-panel');
    const sigBadge = document.getElementById('gb-sig-badge');
    const sigCanvas = document.getElementById('gb-sig-canvas');
    const sigPlaceholder = document.getElementById('gb-canvas-placeholder');
    const eraserBtn = document.getElementById('gb-eraser-btn');
    const undoBtn = document.getElementById('gb-undo-btn');
    const clearBtn = document.getElementById('gb-clear-btn');
    const sigCtx = sigCanvas?.getContext('2d', { willReadFrequently: true });

    let selectedColor = 'sapphire';
    let selectedSticker = '☄️';
    let notes = [];

    let inkColor = '#38bdf8';
    let brushSize = 4.5;
    let isEraser = false;
    let isDrawing = false;
    let lastPt = null;
    let midPt = null;
    let undoStack = [];

    if (nameIn && !nameIn.value) nameIn.value = getAdminKey() ? 'SuiiKawaii' : getSavedName();

    function hasInkPixels() {
      if (!sigCtx || !sigCanvas) return false;
      const data = sigCtx.getImageData(0, 0, sigCanvas.width, sigCanvas.height).data;
      for (let i = 3; i < data.length; i += 16) {
        if (data[i] > 10) return true;
      }
      return false;
    }

    function syncPadState() {
      const drawn = hasInkPixels();
      if (sigPlaceholder) sigPlaceholder.hidden = drawn;
      if (sigBadge) sigBadge.hidden = !drawn;
      if (undoBtn) undoBtn.disabled = undoStack.length === 0;
    }

    function pushUndoSnapshot() {
      if (!sigCtx || !sigCanvas) return;
      undoStack.push(sigCtx.getImageData(0, 0, sigCanvas.width, sigCanvas.height));
      if (undoStack.length > 20) undoStack.shift();
      if (undoBtn) undoBtn.disabled = false;
    }

    function clearPad() {
      if (!sigCtx || !sigCanvas) return;
      sigCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
      undoStack = [];
      syncPadState();
    }

    function exportSignatureDataUrl() {
      if (!sigCanvas || !hasInkPixels()) return '';
      let dataUrl = '';
      try {
        dataUrl = sigCanvas.toDataURL('image/webp', 0.84);
      } catch {}
      if (!dataUrl || !dataUrl.startsWith('data:image/webp;base64,')) {
        dataUrl = sigCanvas.toDataURL('image/png');
      }
      return SAFE_SIG_RE.test(dataUrl) && dataUrl.length <= 135000 ? dataUrl : '';
    }

    function canvasPoint(e) {
      const rect = sigCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * sigCanvas.width,
        y: ((e.clientY - rect.top) / rect.height) * sigCanvas.height,
      };
    }

    drawToggle?.addEventListener('click', () => {
      if (!sigPanel) return;
      const open = sigPanel.hidden;
      sigPanel.hidden = !open;
      drawToggle.setAttribute('aria-expanded', String(open));
      drawToggle.classList.toggle('active', open);
      window.suiseiSfx?.play('tab');
    });

    form.querySelectorAll('[data-gb-ink]').forEach((btn) => {
      btn.addEventListener('click', () => {
        inkColor = btn.getAttribute('data-gb-ink') || '#38bdf8';
        isEraser = false;
        eraserBtn?.classList.remove('active');
        eraserBtn?.setAttribute('aria-pressed', 'false');
        form.querySelectorAll('[data-gb-ink]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    form.querySelectorAll('[data-gb-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        brushSize = Number(btn.getAttribute('data-gb-size') || 4.5);
        form.querySelectorAll('[data-gb-size]').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    eraserBtn?.addEventListener('click', () => {
      isEraser = !isEraser;
      eraserBtn.classList.toggle('active', isEraser);
      eraserBtn.setAttribute('aria-pressed', String(isEraser));
    });

    undoBtn?.addEventListener('click', () => {
      if (!sigCtx || !undoStack.length) return;
      const snap = undoStack.pop();
      if (snap) sigCtx.putImageData(snap, 0, 0);
      syncPadState();
      window.suiseiSfx?.play('unpop');
    });

    clearBtn?.addEventListener('click', () => {
      if (!hasInkPixels()) return;
      pushUndoSnapshot();
      sigCtx?.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
      syncPadState();
      window.suiseiSfx?.play('unpop');
    });

    if (sigCanvas && sigCtx) {
      sigCanvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        sigCanvas.setPointerCapture?.(e.pointerId);
        pushUndoSnapshot();
        isDrawing = true;
        const pt = canvasPoint(e);
        lastPt = pt;
        midPt = pt;

        sigCtx.save();
        sigCtx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
        sigCtx.fillStyle = inkColor;
        sigCtx.beginPath();
        sigCtx.arc(pt.x, pt.y, (isEraser ? brushSize * 2.4 : brushSize) / 2, 0, Math.PI * 2);
        sigCtx.fill();
        sigCtx.restore();
        if (sigPlaceholder) sigPlaceholder.hidden = true;
      });

      sigCanvas.addEventListener('pointermove', (e) => {
        if (!isDrawing || !lastPt) return;
        e.preventDefault();
        const pt = canvasPoint(e);
        const nextMid = { x: (lastPt.x + pt.x) / 2, y: (lastPt.y + pt.y) / 2 };

        sigCtx.save();
        sigCtx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
        sigCtx.strokeStyle = inkColor;
        sigCtx.lineWidth = isEraser ? brushSize * 2.6 : brushSize;
        sigCtx.lineCap = 'round';
        sigCtx.lineJoin = 'round';
        if (!isEraser) {
          sigCtx.shadowColor = inkColor;
          sigCtx.shadowBlur = 3;
        }
        sigCtx.beginPath();
        sigCtx.moveTo(midPt.x, midPt.y);
        sigCtx.quadraticCurveTo(lastPt.x, lastPt.y, nextMid.x, nextMid.y);
        sigCtx.stroke();
        sigCtx.restore();

        lastPt = pt;
        midPt = nextMid;
      });

      const endStroke = () => {
        if (!isDrawing) return;
        isDrawing = false;
        lastPt = null;
        midPt = null;
        syncPadState();
      };
      sigCanvas.addEventListener('pointerup', endStroke);
      sigCanvas.addEventListener('pointercancel', endStroke);
    }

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

    function openLightboxImg(src, alt) {
      const lb = document.getElementById('img-lightbox');
      const img = document.getElementById('img-lightbox-target');
      if (!lb || !img) return;
      img.src = src;
      img.alt = alt || 'Guestbook signature';
      lb.classList.add('open');
      document.body.classList.add('modal-open');
    }

    function renderNotes() {
      wall.textContent = '';
      if (countEl) {
        countEl.textContent = notes.length
          ? `${notes.length} starlight ${notes.length === 1 ? 'note' : 'notes'} pinned`
          : 'Sign by typing or drawing with your mouse!';
      }
      if (!notes.length) {
        const em = document.createElement('div');
        em.className = 'gb-empty';
        em.textContent = 'No guestbook notes yet — write a note or draw your signature to pin the first starlight card! ☄️💙';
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
        card.appendChild(head);

        if (n.message) {
          const body = document.createElement('p');
          body.className = 'gb-note-body';
          body.textContent = n.message;
          card.appendChild(body);
        }

        if (typeof n.signatureUrl === 'string' && SAFE_SIG_RE.test(n.signatureUrl)) {
          const sigWrap = document.createElement('button');
          sigWrap.type = 'button';
          sigWrap.className = 'gb-note-sig';
          sigWrap.title = 'Click to zoom signature';
          const img = document.createElement('img');
          img.src = n.signatureUrl;
          img.alt = `Hand-drawn signature by ${n.authorName || 'Guest'}`;
          img.loading = 'lazy';
          sigWrap.appendChild(img);
          sigWrap.addEventListener('click', () => openLightboxImg(n.signatureUrl, img.alt));
          card.appendChild(sigWrap);
        }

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
      const signatureUrl = exportSignatureDataUrl();
      if (!authorName) { nameIn?.focus(); return; }
      if (message.length < 2 && !signatureUrl) {
        if (statusEl) {
          statusEl.textContent = 'Write a short message or draw a signature first!';
          statusEl.hidden = false;
        }
        msgIn?.focus();
        return;
      }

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
              signatureUrl,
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
            signatureUrl,
            createdAt: new Date().toISOString(),
          };
          const local = [created, ...notes].slice(0, 48);
          localStorage.setItem(LOCAL_GB_KEY, JSON.stringify(local));
        }
        notes = [created, ...notes];
        if (msgIn) msgIn.value = '';
        if (charEl) charEl.textContent = '0/240';
        clearPad();
        if (sigPanel && !sigPanel.hidden) {
          sigPanel.hidden = true;
          drawToggle?.classList.remove('active');
          drawToggle?.setAttribute('aria-expanded', 'false');
        }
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
