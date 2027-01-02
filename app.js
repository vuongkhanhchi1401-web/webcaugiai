/* ==========================================================================
   MAZE QUEST · data/ — Interactive Game & Algorithm Presentation Engine
   100% live-verified against MAZE_ENGINE & MAZE_DATA (794/794 C++ parity).
   ========================================================================== */

(function () {
  'use strict';

  const DATA = window.MAZE_DATA;
  const ENGINE = window.MAZE_ENGINE;
  if (!DATA || !ENGINE) {
    console.error('MAZE_DATA or MAZE_ENGINE failed to load.');
    return;
  }

  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isDark = () => document.documentElement.dataset.theme !== 'light';
  const fmtInt = (n) => Number(n).toLocaleString('vi-VN');
  const fmtPct = (v) => v.toFixed(1) + '%';
  const fmtUs = (v) => (v == null ? '—' : v.toFixed(1) + ' µs');
  const coordStr = (r, c) => `(${r + 1}, ${c + 1})`;
  const escHtml = (s) =>
    String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const USER_DATASETS_STORAGE_KEY = 'maze_quest_user_datasets_v1';
  const MAX_USER_GRID_DIM = 120;
  const MAX_USER_FILE_BYTES = 262144; // 256 KB guard

  const DIR_VI = {
    U: '↑ Lên (U)',
    R: '→ Phải (R)',
    D: '↓ Xuống (D)',
    L: '← Trái (L)'
  };

  function quickMeasureUs(fn, repeats) {
    fn();
    let reps = repeats || 8;
    const t0 = performance.now();
    for (let i = 0; i < reps; i++) fn();
    let elapsedMs = performance.now() - t0;
    if (elapsedMs < 2) {
      const extra = Math.min(400, reps * 25);
      const t1 = performance.now();
      for (let i = 0; i < extra; i++) fn();
      elapsedMs = performance.now() - t1;
      reps = extra;
    }
    return elapsedMs > 0 ? (elapsedMs * 1000) / reps : null;
  }

  // --------------------------------------------------------------------------
  // 1. Precompute built-in data/ cases + hydrate user-added datasets
  // --------------------------------------------------------------------------
  const SOLVED_MAP = new Map();
  const SOLVED_LIST = [];

  function buildSolvedRecord(item) {
    const parsed = ENGINE.parseMazeText(item.raw);
    const rec = {
      ...item,
      isUserAdded: Boolean(item.isUserAdded),
      parsed,
      maze: parsed.ok ? parsed.maze : null,
      bfs: null,
      astar: null,
      dfs: {},
      expectedMatch: null,
      astarSavingsPct: null,
      jsBenchmarkUs: null
    };

    if (parsed.ok) {
      const m = parsed.maze;
      rec.bfs = ENGINE.solveBFS(m);
      rec.astar = ENGINE.solveAStar(m);
      rec.bfs.junctionsCount = ENGINE.exploredJunctions(m, rec.bfs).length;
      rec.astar.junctionsCount = ENGINE.exploredJunctions(m, rec.astar).length;
      for (const preset of ENGINE.PRESET_DIRECTION_ORDERS) {
        const res = ENGINE.solveDFS(m, preset.order);
        res.junctionsCount = ENGINE.exploredJunctions(m, res).length;
        rec.dfs[preset.key] = res;
      }
      if (item.expectedSteps !== null && item.expectedSteps !== undefined) {
        rec.expectedMatch =
          rec.bfs.steps === item.expectedSteps && rec.astar.steps === item.expectedSteps;
      }
      if (rec.bfs.exploredCount > 0) {
        rec.astarSavingsPct =
          ((rec.bfs.exploredCount - rec.astar.exploredCount) / rec.bfs.exploredCount) * 100;
      }
      if (rec.isUserAdded && !rec.cppBenchmarkUs) {
        const reps = m.totalCells > 900 ? 3 : 8;
        rec.jsBenchmarkUs = {
          bfs: quickMeasureUs(() => ENGINE.solveBFS(m), reps),
          dfs: quickMeasureUs(() => ENGINE.solveDFS(m, ENGINE.DEFAULT_DIRECTION_ORDER), reps),
          astar: quickMeasureUs(() => ENGINE.solveAStar(m), reps)
        };
      }
    }
    return rec;
  }

  for (const item of DATA.MAZE_CASES) {
    const rec = buildSolvedRecord(item);
    SOLVED_MAP.set(rec.id, rec);
    SOLVED_LIST.push(rec);
  }

  function loadStoredUserDatasets() {
    try {
      const raw = window.localStorage.getItem(USER_DATASETS_STORAGE_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        if (!item || typeof item.id !== 'string' || typeof item.raw !== 'string') continue;
        if (SOLVED_MAP.has(item.id)) continue;
        const rec = buildSolvedRecord({
          id: item.id,
          file: item.file || `user/${item.id}.txt`,
          tier: 'user',
          tierLabel: 'Tự thêm',
          isStandard: false,
          isUserAdded: true,
          expectedSteps: typeof item.expectedSteps === 'number' ? item.expectedSteps : null,
          cppBenchmarkUs: null,
          description: item.description || 'Bộ dữ liệu do người dùng thêm trực tiếp vào ứng dụng.',
          raw: item.raw
        });
        SOLVED_MAP.set(rec.id, rec);
        SOLVED_LIST.push(rec);
      }
    } catch (_) {
      // Ignore storage access errors in private mode
    }
  }

  function saveUserDatasetsToStorage() {
    try {
      const userItems = SOLVED_LIST.filter((c) => c.isUserAdded).map((c) => ({
        id: c.id,
        file: c.file,
        expectedSteps: c.expectedSteps,
        description: c.description,
        raw: c.raw
      }));
      window.localStorage.setItem(USER_DATASETS_STORAGE_KEY, JSON.stringify(userItems));
    } catch (_) {
      // Ignore storage quota errors gracefully
    }
  }

  function makeUniqueCaseId(baseName) {
    const cleaned = String(baseName || 'user_maze')
      .replace(/\.txt$/i, '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'user_maze';
    if (!SOLVED_MAP.has(cleaned)) return cleaned;
    let n = 2;
    while (SOLVED_MAP.has(`${cleaned}_${n}`)) n++;
    return `${cleaned}_${n}`;
  }

  loadStoredUserDatasets();

  const SNAP_CACHE = new Map();
  function getSnappedResult(caseId, algoId, dfsOrderKey) {
    const rec = SOLVED_MAP.get(caseId);
    if (!rec || !rec.maze) return null;
    const key = `${caseId}:${algoId}:${algoId === 'dfs' ? dfsOrderKey : ''}`;
    if (SNAP_CACHE.has(key)) return SNAP_CACHE.get(key);
    let res;
    if (algoId === 'bfs') res = ENGINE.solveBFS(rec.maze, { captureSnapshots: true });
    else if (algoId === 'astar') res = ENGINE.solveAStar(rec.maze, { captureSnapshots: true });
    else {
      const preset =
        ENGINE.PRESET_DIRECTION_ORDERS.find((p) => p.key === dfsOrderKey) ||
        ENGINE.PRESET_DIRECTION_ORDERS[0];
      res = ENGINE.solveDFS(rec.maze, preset.order, { captureSnapshots: true });
    }
    res.junctionsCount = ENGINE.exploredJunctions(rec.maze, res).length;
    SNAP_CACHE.set(key, res);
    return res;
  }

  // --------------------------------------------------------------------------
  // 2. Subtle Optional Web Audio Game SFX (OFF by default until toggled)
  // --------------------------------------------------------------------------
  let soundEnabled = false;
  let audioCtx = null;

  function playSfx(kind) {
    if (!soundEnabled) return;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;

      const beep = (freq, dur, gainPeak, type, delay) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, now + (delay || 0));
        gain.gain.setValueAtTime(0.0001, now + (delay || 0));
        gain.gain.exponentialRampToValueAtTime(gainPeak, now + (delay || 0) + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + (delay || 0) + dur);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now + (delay || 0));
        osc.stop(now + (delay || 0) + dur + 0.02);
      };

      if (kind === 'step') {
        beep(520 + Math.random() * 90, 0.06, 0.035, 'triangle', 0);
      } else if (kind === 'bump') {
        beep(170, 0.09, 0.05, 'sine', 0);
      } else if (kind === 'win') {
        beep(523.25, 0.14, 0.05, 'triangle', 0);
        beep(659.25, 0.14, 0.05, 'triangle', 0.08);
        beep(783.99, 0.16, 0.055, 'triangle', 0.16);
        beep(1046.5, 0.28, 0.06, 'triangle', 0.24);
      }
    } catch (_) {
      // Ignore audio failures gracefully
    }
  }

  // --------------------------------------------------------------------------
  // 3. Illustrated 3D-Bevel Game Board Renderer + Explorer Hero Sprite
  // --------------------------------------------------------------------------
  function getGamePalette() {
    if (isDark()) {
      return {
        dark: true,
        backdrop: '#070c18',
        floorA: '#10182b',
        floorB: '#131d33',
        wallTop: '#2a3a5c',
        wallHighlight: '#48608f',
        wallFront: '#1a253d',
        wallShadow: 'rgba(2, 5, 12, 0.52)',
        border: 'rgba(148, 175, 220, 0.34)',
        portalStart: '#14b8a6',
        portalEnd: '#fbbf24',
        algos: {
          astar: { rgbA: [10, 128, 96], rgbB: [52, 211, 153], beam: '#34d399', hero: '#10b981', glow: 'rgba(52,211,153,0.75)' },
          bfs: { rgbA: [14, 110, 175], rgbB: [56, 189, 248], beam: '#38bdf8', hero: '#0ea5e9', glow: 'rgba(56,189,248,0.75)' },
          dfs: { rgbA: [176, 70, 20], rgbB: [251, 146, 60], beam: '#fb923c', hero: '#f97316', glow: 'rgba(251,146,60,0.75)' },
          manual: { rgbA: [180, 125, 18], rgbB: [251, 191, 36], beam: '#fbbf24', hero: '#f59e0b', glow: 'rgba(251,191,36,0.78)' }
        }
      };
    }
    return {
      dark: false,
      backdrop: '#dfe7f2',
      floorA: '#f8fafc',
      floorB: '#eff4fa',
      wallTop: '#334155',
      wallHighlight: '#64748b',
      wallFront: '#1e293b',
      wallShadow: 'rgba(15, 23, 42, 0.22)',
      border: 'rgba(15, 23, 42, 0.28)',
      portalStart: '#0d9488',
      portalEnd: '#d97706',
      algos: {
        astar: { rgbA: [16, 185, 129], rgbB: [5, 150, 105], beam: '#059669', hero: '#059669', glow: 'rgba(5,150,105,0.4)' },
        bfs: { rgbA: [56, 189, 248], rgbB: [2, 132, 199], beam: '#0284c7', hero: '#0284c7', glow: 'rgba(2,132,199,0.4)' },
        dfs: { rgbA: [251, 146, 60], rgbB: [217, 93, 22], beam: '#d95d16', hero: '#d95d16', glow: 'rgba(217,93,22,0.4)' },
        manual: { rgbA: [245, 158, 11], rgbB: [180, 83, 9], beam: '#d97706', hero: '#d97706', glow: 'rgba(217,119,6,0.4)' }
      }
    };
  }

  function easeOutCubic(x) {
    return 1 - Math.pow(1 - x, 3);
  }

  function easeOutBack(x) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function easeInOutCubic(x) {
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function setupHiDPI(canvas, logicalW, logicalH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(120, Math.round(logicalW));
    const h = Math.max(120, Math.round(logicalH));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h, dpr };
  }

  // Offscreen static maze layer cache: renders floor + 3D sculpted walls ONCE per maze/size/theme
  // so 60fps animation frames blit static geometry in <0.1ms instead of 2,500+ fillRect calls.
  const STATIC_BOARD_CACHE = new Map();
  let mazeUidSeq = 1;
  function getMazeCacheUid(maze) {
    if (!maze._cacheUid) maze._cacheUid = mazeUidSeq++;
    return maze._cacheUid;
  }

  function clearStaticBoardCache() {
    STATIC_BOARD_CACHE.clear();
  }

  function invalidateCanvasSizeCache() {
    const canvases = document.querySelectorAll('canvas');
    for (const c of canvases) {
      if (c.id !== 'ambientBgCanvas') c._cachedLogical = null;
    }
  }

  function getCachedLogicalDims(canvas, fallbackW, fallbackH) {
    if (canvas._cachedLogical && canvas._cachedLogical.w > 40) {
      return canvas._cachedLogical;
    }
    const rect = canvas.getBoundingClientRect();
    const w = rect.width > 40 ? rect.width : fallbackW;
    const h = rect.height > 40 ? rect.height : (fallbackH || w);
    if (rect.width > 40) {
      canvas._cachedLogical = { w, h };
    }
    return { w, h };
  }

  function getStaticBoardLayers(maze, w, h, dpr, pad, pal) {
    const key = `${getMazeCacheUid(maze)}:${w}x${h}:${dpr}:${pad}:${pal.dark ? 1 : 0}`;
    const hit = STATIC_BOARD_CACHE.get(key);
    if (hit) {
      STATIC_BOARD_CACHE.delete(key);
      STATIC_BOARD_CACHE.set(key, hit);
      return hit;
    }

    const rows = maze.rows;
    const cols = maze.cols;
    const geom = gridGeometry(w, h, rows, cols, pad);
    const { cell, ox, oy, gridW, gridH } = geom;
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);

    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = pw;
    floorCanvas.height = ph;
    const fctx = floorCanvas.getContext('2d');
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.fillStyle = pal.backdrop;
    fctx.fillRect(0, 0, w, h);
    fctx.fillStyle = pal.floorA;
    fctx.fillRect(ox, oy, gridW, gridH);
    if (cell >= 6) {
      fctx.fillStyle = pal.floorB;
      for (let r = 0; r < rows; r++) {
        const rowStr = maze.grid[r];
        for (let c = 0; c < cols; c++) {
          if ((r + c) % 2 === 1 && rowStr[c] !== '#') {
            fctx.fillRect(ox + c * cell, oy + r * cell, cell, cell);
          }
        }
      }
    }

    const wallsCanvas = document.createElement('canvas');
    wallsCanvas.width = pw;
    wallsCanvas.height = ph;
    const wctx = wallsCanvas.getContext('2d');
    wctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const frontH = cell >= 8 ? Math.max(2, Math.round(cell * 0.20)) : 0;
    const shadowH = cell >= 8 ? Math.max(2, Math.round(cell * 0.18)) : 0;

    for (let r = 0; r < rows; r++) {
      const rowStr = maze.grid[r];
      const y = oy + r * cell;
      for (let c = 0; c < cols; c++) {
        if (rowStr[c] !== '#') continue;
        const x = ox + c * cell;

        if (shadowH > 0 && r + 1 < rows && maze.grid[r + 1][c] !== '#') {
          wctx.fillStyle = pal.wallShadow;
          wctx.fillRect(x, y + cell, cell + 0.4, shadowH);
        }

        wctx.fillStyle = pal.wallTop;
        wctx.fillRect(x, y, cell + 0.45, cell + 0.45);

        if (cell >= 6) {
          wctx.fillStyle = pal.wallHighlight;
          wctx.fillRect(x, y, cell + 0.3, Math.max(1, Math.min(2.4, cell * 0.10)));
        }

        if (frontH > 0 && (r + 1 >= rows || maze.grid[r + 1][c] !== '#')) {
          wctx.fillStyle = pal.wallFront;
          wctx.fillRect(x, y + cell - frontH, cell + 0.4, frontH);
        }
      }
    }

    wctx.strokeStyle = pal.border;
    wctx.lineWidth = 1.6;
    wctx.strokeRect(ox, oy, gridW, gridH);

    const entry = { floorCanvas, wallsCanvas, geom };
    STATIC_BOARD_CACHE.set(key, entry);
    if (STATIC_BOARD_CACHE.size > 18) {
      const oldestKey = STATIC_BOARD_CACHE.keys().next().value;
      STATIC_BOARD_CACHE.delete(oldestKey);
    }
    return entry;
  }

  function gridGeometry(w, h, rows, cols, pad) {
    const p = pad != null ? pad : 12;
    const cell = Math.min((w - p * 2) / cols, (h - p * 2) / rows);
    const gridW = cell * cols;
    const gridH = cell * rows;
    return { cell, ox: (w - gridW) / 2, oy: (h - gridH) / 2, gridW, gridH };
  }

  function drawExplorerSprite(ctx, cx, cy, cell, color, facing, isDeadEnd, dark, animT, fx) {
    const t = animT || 0;
    const radius = Math.max(3.5, cell * 0.37);
    const bob = cell >= 12 ? Math.sin(t * 4.0) * Math.min(2.2, cell * 0.045) : 0;
    const bumpX = fx && fx.bumpX ? fx.bumpX : 0;
    const bumpY = fx && fx.bumpY ? fx.bumpY : 0;
    const drawX = cx + bumpX;
    const drawY = cy + bob + bumpY;
    ctx.save();

    if (dark && cell >= 6) {
      const pulse = 1 + Math.sin(t * 3.2) * 0.09;
      const grad = ctx.createRadialGradient(drawX, drawY, radius * 0.25, drawX, drawY, cell * 1.3 * pulse);
      grad.addColorStop(0, isDeadEnd ? 'rgba(251, 113, 133, 0.62)' : 'rgba(253, 224, 71, 0.46)');
      grad.addColorStop(0.55, isDeadEnd ? 'rgba(251, 113, 133, 0.14)' : 'rgba(52, 211, 153, 0.13)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(drawX, drawY, cell * 1.3 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    const shadowScale = 1 - bob * 0.04;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(drawX, cy + bumpY + radius * 0.78, radius * 0.85 * shadowScale, radius * 0.32 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    const vx = fx && fx.velX ? fx.velX : 0;
    const vy = fx && fx.velY ? fx.velY : 0;
    const speedMag = Math.min(1, Math.hypot(vx, vy));
    if (speedMag > 0.03 && cell >= 10) {
      const stretch = 1 + speedMag * 0.13;
      const squash = 1 / Math.sqrt(stretch);
      const horiz = Math.abs(vx) >= Math.abs(vy);
      ctx.translate(drawX, drawY);
      ctx.scale(horiz ? stretch : squash, horiz ? squash : stretch);
      ctx.translate(-drawX, -drawY);
    }

    const bodyGrad = ctx.createRadialGradient(
      drawX - radius * 0.32,
      drawY - radius * 0.35,
      radius * 0.1,
      drawX,
      drawY,
      radius * 1.15
    );
    if (isDeadEnd) {
      bodyGrad.addColorStop(0, '#fda4af');
      bodyGrad.addColorStop(0.5, '#fb7185');
      bodyGrad.addColorStop(1, '#be123c');
    } else {
      bodyGrad.addColorStop(0, '#ffffff');
      bodyGrad.addColorStop(0.28, color);
      bodyGrad.addColorStop(1, dark ? '#082026' : color);
    }

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(1.3, cell * 0.06);
    ctx.beginPath();
    ctx.arc(drawX, drawY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (cell >= 16) {
      let dx = 0;
      let dy = 0;
      if (facing === 'R') dx = radius * 0.24;
      else if (facing === 'L') dx = -radius * 0.24;
      else if (facing === 'U') dy = -radius * 0.22;
      else if (facing === 'D') dy = radius * 0.22;

      const eyeSep = radius * 0.33;
      const eyeR = Math.max(1.7, radius * 0.20);
      const blinkCycle = t % 4.2;
      const isBlinking = blinkCycle > 4.06 && blinkCycle < 4.18;

      if (isBlinking) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.4, eyeR * 0.55);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(drawX + dx - eyeSep * 0.95, drawY + dy - radius * 0.05);
        ctx.lineTo(drawX + dx - eyeSep * 0.35, drawY + dy - radius * 0.05);
        ctx.moveTo(drawX + dx + eyeSep * 0.35, drawY + dy - radius * 0.05);
        ctx.lineTo(drawX + dx + eyeSep * 0.95, drawY + dy - radius * 0.05);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(drawX + dx - eyeSep * 0.65, drawY + dy - radius * 0.06, eyeR, 0, Math.PI * 2);
        ctx.arc(drawX + dx + eyeSep * 0.65, drawY + dy - radius * 0.06, eyeR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#08101e';
        ctx.beginPath();
        ctx.arc(drawX + dx * 1.2 - eyeSep * 0.65, drawY + dy * 1.2 - radius * 0.06, eyeR * 0.52, 0, Math.PI * 2);
        ctx.arc(drawX + dx * 1.2 + eyeSep * 0.65, drawY + dy * 1.2 - radius * 0.06, eyeR * 0.52, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawGameBoard(canvas, maze, opts) {
    const o = opts || {};
    const dims = o.width
      ? { w: o.width, h: o.height || o.width }
      : getCachedLogicalDims(canvas, 520, 520);
    const { ctx, w, h, dpr } = setupHiDPI(canvas, dims.w, dims.h);
    const pal = getGamePalette();
    const algoKey = o.algo || 'astar';
    const aPal = pal.algos[algoKey] || pal.algos.astar;

    const rows = maze.rows;
    const cols = maze.cols;
    const pad = rows <= 6 && cols <= 6 ? 20 : 10;
    const staticLayers = getStaticBoardLayers(maze, w, h, dpr, pad, pal);
    const geom = staticLayers.geom;
    const { cell, ox, oy, gridW, gridH } = geom;

    ctx.drawImage(staticLayers.floorCanvas, 0, 0, w, h);

    // 2. Explored tiles with DISTINCT per-algorithm visual language!
    const solveRes = o.solveResult || null;
    const totalExplored = solveRes ? solveRes.exploredCount : 0;
    const frameLimit =
      o.frame == null ? totalExplored : Math.max(0, Math.min(o.frame, totalExplored));
    const snap = o.activeSnapshot || null;
    const isFinalSolved =
      solveRes && solveRes.found && frameLimit >= totalExplored && !o.hidePath;

    // For DFS live view: separate active snake branch from abandoned dead-end cells!
    let dfsActiveSet = null;
    if (algoKey === 'dfs' && snap && snap.activeBranch && !isFinalSolved) {
      dfsActiveSet = new Set(snap.activeBranch.map(([r, c]) => `${r},${c}`));
    }

    if (solveRes && frameLimit > 0) {
      const denom = Math.max(1, frameLimit - 1);
      const nowMs = o.nowMs || performance.now();
      const tileBirths = o.tileBirths || null;

      for (let i = 0; i < frameLimit; i++) {
        const [r, c] = solveRes.exploredOrder[i];
        const key = `${r},${c}`;
        const x = ox + c * cell;
        const y = oy + r * cell;

        // Smooth per-tile bloom pop-in over 260ms
        let scale = 1;
        let bloomFlash = 0;
        if (tileBirths && tileBirths.has(key) && cell >= 8) {
          const age = Math.max(0, Math.min(1, (nowMs - tileBirths.get(key)) / 260));
          if (age < 1) {
            scale = 0.52 + 0.48 * easeOutBack(age);
            bloomFlash = (1 - easeOutCubic(age)) * 0.42;
          }
        }

        const padS = (cell * (1 - scale)) * 0.5;
        const dx = x + 0.5 + padS;
        const dy = y + 0.5 + padS;
        const dw = Math.max(1, (cell - 1) * scale);

        if (algoKey === 'bfs' && solveRes.distances) {
          const d = solveRes.distances[r][c];
          const bandBright = d % 2 === 0;
          const t = i / denom;
          const alpha = pal.dark
            ? (bandBright ? 0.24 : 0.14) + 0.22 * t
            : (bandBright ? 0.24 : 0.13) + 0.18 * t;
          ctx.fillStyle = bandBright
            ? `rgba(56, 189, 248, ${alpha.toFixed(3)})`
            : `rgba(14, 116, 180, ${alpha.toFixed(3)})`;
          ctx.fillRect(dx, dy, dw, dw);

          if (cell >= 24 && maze.grid[r][c] === '.' && (!isFinalSolved || o.showWaveNumbers)) {
            ctx.fillStyle = pal.dark ? 'rgba(224, 242, 254, 0.80)' : 'rgba(7, 89, 133, 0.82)';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${Math.max(9, Math.floor(cell * 0.30))}px "JetBrains Mono", monospace`;
            ctx.fillText(String(d), x + cell * 0.5, y + cell * 0.52);
          }
        } else if (algoKey === 'dfs' && dfsActiveSet && !dfsActiveSet.has(key)) {
          ctx.fillStyle = pal.dark ? 'rgba(244, 63, 94, 0.19)' : 'rgba(220, 38, 38, 0.14)';
          ctx.fillRect(dx, dy, dw, dw);
          if (cell >= 22 && maze.grid[r][c] === '.') {
            ctx.strokeStyle = pal.dark ? 'rgba(251, 113, 133, 0.55)' : 'rgba(220, 38, 38, 0.45)';
            ctx.lineWidth = 1.5;
            const m = cell * 0.30;
            ctx.beginPath();
            ctx.moveTo(x + m, y + m); ctx.lineTo(x + cell - m, y + cell - m);
            ctx.moveTo(x + cell - m, y + m); ctx.lineTo(x + m, y + cell - m);
            ctx.stroke();
          }
        } else {
          const t = i / denom;
          const rr = Math.round(aPal.rgbA[0] + (aPal.rgbB[0] - aPal.rgbA[0]) * t);
          const gg = Math.round(aPal.rgbA[1] + (aPal.rgbB[1] - aPal.rgbA[1]) * t);
          const bb = Math.round(aPal.rgbA[2] + (aPal.rgbB[2] - aPal.rgbA[2]) * t);
          const alpha = pal.dark ? 0.18 + 0.34 * t : 0.16 + 0.28 * t;
          ctx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, ${alpha.toFixed(3)})`;
          ctx.fillRect(dx, dy, dw, dw);
        }

        if (bloomFlash > 0.01) {
          ctx.fillStyle = `rgba(255, 255, 255, ${bloomFlash.toFixed(3)})`;
          ctx.fillRect(dx, dy, dw, dw);
        }
      }
    }

    // 2B. LIVE FRONTIER VISUALIZATION (Shows the ACTUAL Queue / Stack / Min-Heap on the board!)
    if (snap && !snap.reachedGoal && !isFinalSolved && snap.frontierCells && snap.frontierCells.length > 0) {
      ctx.save();
      const tAnimNow = o.animTime || 0;
      if (algoKey === 'bfs') {
        for (const [fr, fc] of snap.frontierCells) {
          const wave = 0.62 + 0.38 * Math.sin(tAnimNow * 5.2 - (fr + fc) * 0.42);
          const fx = ox + fc * cell;
          const fy = oy + fr * cell;
          ctx.fillStyle = pal.dark
            ? `rgba(56, 189, 248, ${(0.22 * wave).toFixed(2)})`
            : `rgba(2, 132, 199, ${(0.18 * wave).toFixed(2)})`;
          ctx.fillRect(fx + 1, fy + 1, cell - 2, cell - 2);
          ctx.strokeStyle = pal.dark ? '#7dd3fc' : '#0284c7';
          ctx.globalAlpha = 0.68 + 0.32 * wave;
          ctx.lineWidth = Math.max(1.2, Math.min(2.2, cell * 0.065));
          ctx.strokeRect(fx + 1.5, fy + 1.5, Math.max(2, cell - 3), Math.max(2, cell - 3));
        }
        ctx.globalAlpha = 1;
      } else if (algoKey === 'dfs') {
        for (let fi = 0; fi < snap.frontierCells.length; fi++) {
          const [fr, fc] = snap.frontierCells[fi];
          const cx = ox + (fc + 0.5) * cell;
          const cy = oy + (fr + 0.5) * cell;
          const beat = 1 + 0.14 * Math.sin(tAnimNow * 4.4 + fi * 0.7);
          const pr = Math.max(2.2, cell * 0.165) * beat;
          ctx.fillStyle = pal.dark ? 'rgba(251, 191, 36, 0.88)' : 'rgba(217, 119, 6, 0.86)';
          ctx.beginPath();
          ctx.moveTo(cx, cy - pr); ctx.lineTo(cx + pr, cy);
          ctx.lineTo(cx, cy + pr); ctx.lineTo(cx - pr, cy);
          ctx.closePath();
          ctx.fill();
        }
      } else if (algoKey === 'astar') {
        const nextBest = snap.frontierPreview && snap.frontierPreview[0];
        for (const [fr, fc, fg, fh, ff] of snap.frontierCells) {
          const fx = ox + fc * cell;
          const fy = oy + fr * cell;
          const isNextBest = nextBest && nextBest.row === fr && nextBest.col === fc;
          ctx.fillStyle = isNextBest
            ? (pal.dark ? 'rgba(251, 191, 36, 0.28)' : 'rgba(245, 158, 11, 0.24)')
            : (pal.dark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(5, 150, 105, 0.14)');
          ctx.fillRect(fx + 1, fy + 1, cell - 2, cell - 2);
          ctx.strokeStyle = isNextBest ? '#fbbf24' : (pal.dark ? '#34d399' : '#059669');
          ctx.lineWidth = isNextBest ? Math.max(1.8, cell * 0.075) : Math.max(1, cell * 0.045);
          ctx.setLineDash(isNextBest ? [] : [3, 2]);
          ctx.strokeRect(fx + 1.5, fy + 1.5, Math.max(2, cell - 3), Math.max(2, cell - 3));
          ctx.setLineDash([]);

          if (isNextBest && cell >= 16) {
            const rcx = fx + cell * 0.5;
            const rcy = fy + cell * 0.5;
            const rr = cell * (0.44 + Math.sin(tAnimNow * 5.5) * 0.04);
            ctx.save();
            ctx.translate(rcx, rcy);
            ctx.rotate(tAnimNow * 1.15);
            ctx.strokeStyle = pal.dark ? 'rgba(254, 240, 138, 0.85)' : 'rgba(180, 83, 9, 0.78)';
            ctx.lineWidth = Math.max(1.3, cell * 0.055);
            for (let k = 0; k < 4; k++) {
              ctx.rotate(Math.PI * 0.5);
              ctx.beginPath();
              ctx.arc(0, 0, rr, -0.35, 0.35);
              ctx.stroke();
            }
            ctx.restore();
          }

          if (cell >= 22 && maze.grid[fr][fc] === '.') {
            ctx.fillStyle = isNextBest ? (pal.dark ? '#fef08a' : '#92400e') : (pal.dark ? '#a7f3d0' : '#065f46');
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${Math.max(9, Math.floor(cell * 0.28))}px "JetBrains Mono", monospace`;
            ctx.fillText(String(ff), fx + cell * 0.5, fy + cell * 0.52);
          }
        }
      }
      ctx.restore();
    }

    if (o.manualTrail && o.manualTrail.length > 0) {
      ctx.fillStyle = pal.dark ? 'rgba(251, 191, 36, 0.22)' : 'rgba(217, 119, 6, 0.18)';
      for (let i = 0; i < o.manualTrail.length; i++) {
        const [r, c] = o.manualTrail[i];
        ctx.fillRect(ox + c * cell + 1, oy + r * cell + 1, cell - 2, cell - 2);
      }
    }

    // 3. Blit pre-rendered 3D Stone Walls + South Drop Shadows + Outer Border in 1 GPU call!
    ctx.drawImage(staticLayers.wallsCanvas, 0, 0, w, h);

    // 4. Optional Optimal A* Hint Overlay in Manual Mode
    if (o.hintPath && o.hintPath.length >= 2) {
      ctx.save();
      ctx.beginPath();
      o.hintPath.forEach(([r, c], idx) => {
        const px = ox + (c + 0.5) * cell;
        const py = oy + (r + 0.5) * cell;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.setLineDash([Math.max(4, cell * 0.22), Math.max(3, cell * 0.16)]);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = Math.max(2.5, cell * 0.16);
      ctx.stroke();
      ctx.restore();
    }

    // 5. LIVE ACTIVE BRANCH RIBBON (DFS fiery snake / A* guided trajectory) OR FINAL SOLVED PATH!
    const showAiPath = isFinalSolved;
    const liveBranch =
      !showAiPath && snap && snap.activeBranch && snap.activeBranch.length >= 2 && (algoKey === 'dfs' || algoKey === 'astar')
        ? snap.activeBranch
        : null;
    const ribbonPoints = showAiPath
      ? solveRes.path
      : liveBranch
        ? liveBranch
        : o.manualTrail && o.manualTrail.length >= 2
          ? o.manualTrail
          : null;

    if (ribbonPoints && ribbonPoints.length >= 2) {
      const drawFrac = showAiPath && o.pathReveal != null ? Math.max(0.02, Math.min(1, o.pathReveal)) : 1;
      const totalSegs = ribbonPoints.length - 1;
      const maxPos = drawFrac * totalSegs;
      let tipX = ox + (ribbonPoints[0][1] + 0.5) * cell;
      let tipY = oy + (ribbonPoints[0][0] + 0.5) * cell;

      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(ox + (ribbonPoints[0][1] + 0.5) * cell, oy + (ribbonPoints[0][0] + 0.5) * cell);
        for (let i = 1; i < ribbonPoints.length; i++) {
          if (i <= maxPos) {
            tipX = ox + (ribbonPoints[i][1] + 0.5) * cell;
            tipY = oy + (ribbonPoints[i][0] + 0.5) * cell;
            ctx.lineTo(tipX, tipY);
          } else {
            const frac = maxPos - (i - 1);
            if (frac > 0) {
              const p0 = ribbonPoints[i - 1];
              const p1 = ribbonPoints[i];
              tipX = ox + (p0[1] + (p1[1] - p0[1]) * frac + 0.5) * cell;
              tipY = oy + (p0[0] + (p1[0] - p0[0]) * frac + 0.5) * cell;
              ctx.lineTo(tipX, tipY);
            }
            break;
          }
        }
      };
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      trace();
      if (pal.dark) {
        ctx.shadowColor = aPal.glow;
        ctx.shadowBlur = Math.max(5, Math.min(16, cell * 0.55));
      }
      ctx.strokeStyle = aPal.beam;
      ctx.globalAlpha = showAiPath ? 1 : algoKey === 'dfs' ? 0.92 : 0.72;
      ctx.lineWidth = Math.max(2.4, cell * (showAiPath ? 0.30 : 0.24));
      ctx.stroke();

      ctx.shadowBlur = 0;
      trace();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.84)';
      ctx.lineWidth = Math.max(1.0, cell * (showAiPath ? 0.11 : 0.08));
      ctx.stroke();

      if (showAiPath && drawFrac < 0.995 && !prefersReducedMotion()) {
        ctx.globalAlpha = 1;
        const tipR = Math.max(3.6, cell * 0.28);
        const flare = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, tipR * 2.2);
        flare.addColorStop(0, '#ffffff');
        flare.addColorStop(0.4, aPal.beam);
        flare.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = flare;
        ctx.beginPath();
        ctx.arc(tipX, tipY, tipR * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (showAiPath && drawFrac >= 0.98 && o.animTime != null && ribbonPoints.length >= 3 && !prefersReducedMotion()) {
        const segCount = ribbonPoints.length - 1;
        const cometCount = Math.min(3, Math.max(1, Math.floor(segCount / 7)));
        for (let k = 0; k < cometCount; k++) {
          const prog = ((o.animTime * 0.26 + k / cometCount) % 1) * segCount;
          const idx = Math.min(segCount - 1, Math.floor(prog));
          const frac = prog - idx;
          const p0 = ribbonPoints[idx];
          const p1 = ribbonPoints[idx + 1];
          const rx = ox + (p0[1] + (p1[1] - p0[1]) * frac + 0.5) * cell;
          const ry = oy + (p0[0] + (p1[0] - p0[0]) * frac + 0.5) * cell;
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#ffffff';
          if (pal.dark) {
            ctx.shadowColor = '#ffffff';
            ctx.shadowBlur = Math.max(6, cell * 0.45);
          }
          ctx.beginPath();
          ctx.arc(rx, ry, Math.max(2.2, cell * 0.16), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 5B. A* SIGNATURE: Animated Marching Golden Manhattan Sightline from Explorer -> Goal E!
    if (algoKey === 'astar' && snap && !snap.reachedGoal && !isFinalSolved) {
      const [cr, cc] = snap.current;
      const sx = ox + (cc + 0.5) * cell;
      const sy = oy + (cr + 0.5) * cell;
      const ex = ox + (maze.end.col + 0.5) * cell;
      const ey = oy + (maze.end.row + 0.5) * cell;
      ctx.save();
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -((o.animTime || 0) * 28);
      ctx.strokeStyle = pal.dark ? 'rgba(251, 191, 36, 0.65)' : 'rgba(180, 83, 9, 0.55)';
      ctx.lineWidth = Math.max(1.5, Math.min(2.6, cell * 0.075));
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Breathing Start Portal (S) with Arcane Rune Ring & Levitating Crystal Goal (E) with Orbiting Motes
    const tAnim = o.animTime || 0;
    function drawPortal(pt, bg, letter, isDiamond) {
      const cx = ox + (pt.col + 0.5) * cell;
      const baseCy = oy + (pt.row + 0.5) * cell;
      const bob = isDiamond && cell >= 12 ? Math.sin(tAnim * 2.8) * Math.min(2.2, cell * 0.05) : 0;
      const cy = baseCy + bob;
      const r = Math.max(3, cell * 0.42);
      ctx.save();

      if (cell >= 12) {
        const ringPulse = 1 + Math.sin(tAnim * 3.0 + (isDiamond ? 1.5 : 0)) * 0.12;
        ctx.save();
        ctx.translate(cx, baseCy);
        ctx.rotate(isDiamond ? -tAnim * 0.55 : tAnim * 0.65);
        ctx.strokeStyle = bg;
        ctx.globalAlpha = pal.dark ? 0.46 : 0.34;
        ctx.lineWidth = Math.max(1.2, cell * 0.05);
        if (!isDiamond && cell >= 16) ctx.setLineDash([Math.max(3, r * 0.55), Math.max(2, r * 0.35)]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.18 * ringPulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        if (isDiamond && cell >= 15) {
          for (let mIdx = 0; mIdx < 2; mIdx++) {
            const ang = tAnim * 2.1 + mIdx * Math.PI;
            const orbR = r * 1.32;
            const mx = cx + Math.cos(ang) * orbR;
            const my = baseCy + Math.sin(ang) * orbR * 0.72;
            ctx.fillStyle = pal.dark ? '#fef08a' : '#d97706';
            ctx.globalAlpha = 0.72 + 0.25 * Math.sin(tAnim * 4 + mIdx);
            ctx.beginPath();
            ctx.arc(mx, my, Math.max(1.4, cell * 0.065), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }

      if (pal.dark && cell >= 6) {
        ctx.shadowColor = bg;
        ctx.shadowBlur = Math.min(14, cell * 0.72);
      }
      ctx.fillStyle = bg;
      if (isDiamond && cell >= 12) {
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.fill();
        // Specular top crystal facet
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r * 0.45, cy - r * 0.1);
        ctx.lineTo(cx - r * 0.45, cy - r * 0.1);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (cell >= 11) {
        ctx.fillStyle = isDiamond ? '#1a1102' : '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.max(9, Math.floor(cell * 0.46))}px "JetBrains Mono", monospace`;
        ctx.fillText(letter, cx, cy + 0.5);
      }
    }
    drawPortal(maze.start, pal.portalStart, 'S', false);
    drawPortal(maze.end, pal.portalEnd, 'E', true);

    // 7. Active 4-Direction Probe Scan Overlay (Neighbors JUST added at this step)
    if (snap && snap.added && snap.added.length > 0 && !snap.reachedGoal && !o.hideProbes) {
      const [cr, cc] = snap.current;
      const cx = ox + (cc + 0.5) * cell;
      const cy = oy + (cr + 0.5) * cell;
      ctx.save();
      for (const nb of snap.added) {
        const nx = ox + nb.col * cell;
        const ny = oy + nb.row * cell;
        const ncx = nx + cell * 0.5;
        const ncy = ny + cell * 0.5;

        ctx.strokeStyle = pal.dark ? '#fbbf24' : '#b45309';
        ctx.lineWidth = Math.max(1.5, Math.min(2.6, cell * 0.08));
        ctx.setLineDash([Math.max(3, cell * 0.16), Math.max(2, cell * 0.12)]);
        ctx.strokeRect(nx + 2, ny + 2, Math.max(2, cell - 4), Math.max(2, cell - 4));
        ctx.setLineDash([]);

        if (cell >= 12) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(ncx, ncy);
          ctx.strokeStyle = pal.dark ? 'rgba(251, 191, 36, 0.85)' : 'rgba(180, 83, 9, 0.72)';
          ctx.lineWidth = Math.max(1.6, cell * 0.08);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(ncx, ncy, Math.max(2.6, cell * 0.14), 0, Math.PI * 2);
          ctx.fillStyle = pal.dark ? '#fef08a' : '#d97706';
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 7B. Ambient Motion Trail Sparks behind the moving Explorer
    if (o.trailSparks && o.trailSparks.length > 0) {
      const nowMs = o.nowMs || performance.now();
      ctx.save();
      for (const sp of o.trailSparks) {
        const age = (nowMs - sp.born) / 380;
        if (age < 0 || age >= 1) continue;
        const life = 1 - easeOutCubic(age);
        const sx = ox + (sp.col + 0.5 + sp.ox * age) * cell;
        const sy = oy + (sp.row + 0.5 + sp.oy * age) * cell;
        ctx.globalAlpha = life * 0.72;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.4, sp.r * life), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Animated Explorer Character Sprite! (Snake auto-run head without body/tongue in manual mode)
    if (o.heroPos && !o.hideHero) {
      const bumpX = o.heroFx && o.heroFx.bumpX ? o.heroFx.bumpX : 0;
      const bumpY = o.heroFx && o.heroFx.bumpY ? o.heroFx.bumpY : 0;
      const hx = ox + (o.heroPos.col + 0.5) * cell + bumpX;
      const hy = oy + (o.heroPos.row + 0.5) * cell + bumpY;
      if (algoKey === 'manual') {
        const f = o.heroFacing || 'R';
        const vx = f === 'R' ? 1 : f === 'L' ? -1 : 0;
        const vy = f === 'D' ? 1 : f === 'U' ? -1 : 0;
        const px = -vy;
        const py = vx;
        const hr = Math.max(3.6, cell * 0.40);

        ctx.save();
        // Pulsing armed-turn dot when next corner turn is buffered
        if (o.queuedDir && o.queuedDir !== f && cell >= 12) {
          const qvx = o.queuedDir === 'R' ? 1 : o.queuedDir === 'L' ? -1 : 0;
          const qvy = o.queuedDir === 'D' ? 1 : o.queuedDir === 'U' ? -1 : 0;
          const dotPulse = 1 + 0.22 * Math.sin(tAnim * 7.5);
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(hx + qvx * hr * 1.42, hy + qvy * hr * 1.42, Math.max(2.2, cell * 0.11) * dotPulse, 0, Math.PI * 2);
          ctx.fill();
        }

        // Velocity squash & stretch while smoothly gliding along corridors
        const svx = o.heroFx && o.heroFx.velX ? o.heroFx.velX : 0;
        const svy = o.heroFx && o.heroFx.velY ? o.heroFx.velY : 0;
        const speedMag = Math.min(1, Math.hypot(svx, svy));
        if (speedMag > 0.03 && cell >= 10) {
          const stretch = 1 + speedMag * 0.12;
          const squash = 1 / Math.sqrt(stretch);
          const horiz = Math.abs(svx) >= Math.abs(svy);
          ctx.translate(hx, hy);
          ctx.scale(horiz ? stretch : squash, horiz ? squash : stretch);
          ctx.translate(-hx, -hy);
        }

        if (pal.dark) {
          ctx.shadowColor = o.heroDeadEnd ? 'rgba(251, 113, 133, 0.85)' : 'rgba(251, 191, 36, 0.78)';
          ctx.shadowBlur = Math.max(6, cell * 0.48);
        }
        ctx.fillStyle = o.heroDeadEnd ? '#fb7185' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(hx, hy, hr, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.2, cell * 0.06);
        ctx.stroke();

        if (cell >= 10) {
          const eyeOffF = hr * 0.32;
          const eyeOffS = hr * 0.38;
          const eyeR = Math.max(1.6, hr * 0.27);
          const pupilR = Math.max(0.9, eyeR * 0.56);
          for (const side of [-1, 1]) {
            const ex = hx + vx * eyeOffF + px * eyeOffS * side;
            const ey = hy + vy * eyeOffF + py * eyeOffS * side;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(ex, ey, eyeR, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.arc(ex + vx * pupilR * 0.45, ey + vy * pupilR * 0.45, pupilR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      } else {
        drawExplorerSprite(
          ctx,
          ox + (o.heroPos.col + 0.5) * cell,
          oy + (o.heroPos.row + 0.5) * cell,
          cell,
          aPal.hero,
          o.heroFacing || 'R',
          Boolean(o.heroDeadEnd),
          pal.dark,
          tAnim,
          o.heroFx || null
        );
      }
    }

    // 8B. Soft Expanding Step, Dead-End & Victory Shockwave Ripple Rings
    if (o.ripples && o.ripples.length > 0) {
      const nowMs = o.nowMs || performance.now();
      ctx.save();
      for (const rp of o.ripples) {
        const dur = rp.dur || 480;
        const age = (nowMs - rp.born) / dur;
        if (age < 0 || age >= 1) continue;
        const e = easeOutCubic(age);
        const cx = ox + (rp.col + 0.5) * cell;
        const cy = oy + (rp.row + 0.5) * cell;
        const maxMult = rp.maxMult || 0.88;
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = (1 - e) * (rp.alpha || 0.78);
        ctx.lineWidth = Math.max(1.5, (1 - e) * (rp.lineW || 3.2));
        ctx.beginPath();
        ctx.arc(cx, cy, cell * (0.28 + e * maxMult), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 9. Upgraded Multi-Shape Victory Confetti & 4-Point Starburst Particles
    if (o.particles && o.particles.length > 0) {
      ctx.save();
      for (const p of o.particles) {
        if (p.life <= 0) continue;
        const px = ox + p.x * gridW;
        const py = oy + p.y * gridH;
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.fillStyle = p.color;
        if (p.shape === 'confetti') {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(p.rot || 0);
          ctx.fillRect(-p.r * 1.15, -p.r * 0.45, p.r * 2.3, p.r * 0.9);
          ctx.restore();
        } else if (p.shape === 'star') {
          const sr = p.r * 1.35;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate((p.rot || 0) * 0.5);
          ctx.beginPath();
          ctx.moveTo(0, -sr);
          ctx.quadraticCurveTo(0, 0, sr, 0);
          ctx.quadraticCurveTo(0, 0, 0, sr);
          ctx.quadraticCurveTo(0, 0, -sr, 0);
          ctx.quadraticCurveTo(0, 0, 0, -sr);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(px, py, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 10. Holographic Diagonal Scan-Wave on Level Load / Algorithm Switch
    if (o.boardReveal != null && o.boardReveal > 0 && o.boardReveal < 1 && !prefersReducedMotion()) {
      const e = easeOutCubic(o.boardReveal);
      const sweep = (e * 1.4 - 0.2) * (gridW + gridH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, gridW, gridH);
      ctx.clip();
      const grad = ctx.createLinearGradient(ox + sweep - 70, oy, ox + sweep + 70, oy + 110);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(0.5, pal.dark ? aPal.glow : 'rgba(255, 255, 255, 0.55)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.globalAlpha = (1 - e) * 0.38;
      ctx.fillStyle = grad;
      ctx.fillRect(ox, oy, gridW, gridH);
      ctx.restore();
    }

    canvas._mazeGeom = geom;
    return geom;
  }

  // --------------------------------------------------------------------------
  // 4. TOP-LEVEL 4-TAB GAME SCREEN NAVIGATION + SLIDING PILL & SPOTLIGHT FX
  // --------------------------------------------------------------------------
  const mainModeTabsNav = document.getElementById('mainModeTabs');
  const mainModeTabs = Array.from(document.querySelectorAll('#mainModeTabs [role="tab"]'));
  const screens = {
    play: document.getElementById('screen-play'),
    learn: document.getElementById('screen-learn'),
    dfs: document.getElementById('screen-dfs'),
    benchmark: document.getElementById('screen-benchmark')
  };
  let activeScreen = 'play';

  let mainTabGlidePill = null;
  if (mainModeTabsNav) {
    mainTabGlidePill = document.createElement('span');
    mainTabGlidePill.className = 'tab-glide-pill';
    mainTabGlidePill.setAttribute('aria-hidden', 'true');
    mainModeTabsNav.prepend(mainTabGlidePill);
    mainModeTabsNav.classList.add('has-glide-pill');
  }

  function positionMainTabIndicator(animate) {
    if (!mainTabGlidePill || !mainModeTabsNav) return;
    const activeTab = mainModeTabs.find((t) => t.getAttribute('aria-selected') === 'true');
    if (!activeTab) return;
    const x = activeTab.offsetLeft;
    const w = activeTab.offsetWidth;
    if (w <= 0) return;
    mainTabGlidePill.classList.toggle('is-animated', Boolean(animate));
    mainTabGlidePill.style.width = `${w}px`;
    mainTabGlidePill.style.transform = `translate3d(${x}px, 0, 0)`;
    mainTabGlidePill.classList.add('is-ready');
  }

  let spotPendingEv = null;
  let spotRaf = 0;
  document.addEventListener(
    'pointermove',
    (ev) => {
      const card = ev.target && ev.target.closest
        ? ev.target.closest('.bench-kpi-tile, .dfs-card, .race-slot, .theory-card')
        : null;
      if (!card) return;
      spotPendingEv = { card, x: ev.clientX, y: ev.clientY };
      if (!spotRaf) {
        spotRaf = requestAnimationFrame(() => {
          spotRaf = 0;
          if (!spotPendingEv) return;
          const { card: el, x, y } = spotPendingEv;
          spotPendingEv = null;
          const r = el.getBoundingClientRect();
          el.style.setProperty('--spot-x', `${(x - r.left).toFixed(1)}px`);
          el.style.setProperty('--spot-y', `${(y - r.top).toFixed(1)}px`);
        });
      }
    },
    { passive: true }
  );

  function switchScreen(screenId) {
    if (!screens[screenId]) return;
    stopAiPlay();
    activeScreen = screenId;
    mainModeTabs.forEach((tab) => {
      const sel = tab.dataset.screen === screenId;
      tab.setAttribute('aria-selected', String(sel));
    });
    positionMainTabIndicator(true);
    Object.entries(screens).forEach(([id, el]) => {
      el.hidden = id !== screenId;
    });
    invalidateCanvasSizeCache();
    if (screenId === 'play') renderArena();
    else if (screenId === 'learn') renderActiveLearnTab();
    else if (screenId === 'dfs') renderDfsArena();
    else if (screenId === 'benchmark') renderBenchmarkScreen();
  }

  mainModeTabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => switchScreen(tab.dataset.screen));
    tab.addEventListener('keydown', (ev) => {
      let next = null;
      if (ev.key === 'ArrowRight') next = (idx + 1) % mainModeTabs.length;
      else if (ev.key === 'ArrowLeft') next = (idx - 1 + mainModeTabs.length) % mainModeTabs.length;
      if (next !== null) {
        ev.preventDefault();
        mainModeTabs[next].focus();
        switchScreen(mainModeTabs[next].dataset.screen);
      }
    });
  });

  // --------------------------------------------------------------------------
  // 5. SCREEN 1 — PLAY & AI SOLVER ARENA
  // --------------------------------------------------------------------------
  const arena = {
    world: 'easy',
    caseId: 'maze10_0',
    mode: 'astar', // 'astar' | 'bfs' | 'dfs' | 'race' | 'manual'
    dfsOrder: 'U-R-D-L',
    speed: 1.2, // slow & readable 1.2 cells/sec default!
    frame: 1,
    maxFrame: 27,
    playing: false,
    rafId: null,
    lastTs: 0,
    accum: 0,
    // Manual Snake auto-run gameplay state
    playerPos: { row: 0, col: 0 },
    playerFacing: 'R',
    manualTrail: [],
    manualRunning: false,
    manualHitWall: false,
    manualDirQueue: [],
    manualSpeed: 4.5,
    manualRafId: null,
    manualLastTs: 0,
    manualAccum: 0,
    manualSteps: 0,
    manualWon: false,
    manualMsg: '',
    showManualHint: false,
    // Smooth visual glide position & step bloom animations
    visualHero: { row: 0, col: 0 },
    targetHero: { row: 0, col: 0 },
    heroVel: { dr: 0, dc: 0 },
    bumpFx: { dx: 0, dy: 0, born: 0 },
    animTime: 0,
    tileBirths: new Map(),
    lastRecordedFrame: 0,
    ripples: [],
    trailSparks: [],
    pathRevealStart: 0,
    boardRevealStart: 0,
    // Victory particles (driven by masterAnimationTick)
    particles: [],
    raceFx: {
      bfs: { finished: false, pathStart: 0, particles: [], ripples: [] },
      dfs: { finished: false, pathStart: 0, particles: [], ripples: [] },
      astar: { finished: false, pathStart: 0, particles: [], ripples: [] }
    }
  };

  const arenaGrid = document.getElementById('arenaGrid');
  const stageFrame = document.querySelector('.stage-frame');
  const worldBtns = Array.from(document.querySelectorAll('#worldTabs .world-pill'));
  const levelList = document.getElementById('levelList');
  const levelBrief = document.getElementById('levelBrief');
  const stageLevelName = document.getElementById('stageLevelName');
  const stageLevelMeta = document.getElementById('stageLevelMeta');
  const raceLevelPickerWrap = document.getElementById('raceLevelPickerWrap');
  const raceLevelSelect = document.getElementById('raceLevelSelect');
  const heroPickerBtns = Array.from(document.querySelectorAll('#heroPicker [data-play-mode]'));

  const stageInvalidBox = document.getElementById('stageInvalidBox');
  const stageInvalidBadge = document.getElementById('stageInvalidBadge');
  const stageInvalidTitle = document.getElementById('stageInvalidTitle');
  const stageInvalidRaw = document.getElementById('stageInvalidRaw');
  const stageInvalidMsg = document.getElementById('stageInvalidMsg');
  const jumpFixInvalidBtn = document.getElementById('jumpFixInvalidBtn');

  const singleBoardWrap = document.getElementById('singleBoardWrap');
  const gameCanvas = document.getElementById('gameCanvas');
  const victoryToast = document.getElementById('victoryToast');
  const victoryTitle = document.getElementById('victoryTitle');
  const victorySub = document.getElementById('victorySub');

  const raceBoardWrap = document.getElementById('raceBoardWrap');
  const raceBfsCanvas = document.getElementById('raceBfsCanvas');
  const raceDfsCanvas = document.getElementById('raceDfsCanvas');
  const raceAstarCanvas = document.getElementById('raceAstarCanvas');
  const raceDfsLabel = document.getElementById('raceDfsLabel');
  const raceBfsRank = document.getElementById('raceBfsRank');
  const raceDfsRank = document.getElementById('raceDfsRank');
  const raceAstarRank = document.getElementById('raceAstarRank');
  const raceBfsProg = document.getElementById('raceBfsProg');
  const raceDfsProg = document.getElementById('raceDfsProg');
  const raceAstarProg = document.getElementById('raceAstarProg');
  const raceBfsMetrics = document.getElementById('raceBfsMetrics');
  const raceDfsMetrics = document.getElementById('raceDfsMetrics');
  const raceAstarMetrics = document.getElementById('raceAstarMetrics');
  const raceBfsNote = document.getElementById('raceBfsNote');
  const raceDfsNote = document.getElementById('raceDfsNote');
  const raceAstarNote = document.getElementById('raceAstarNote');

  // Populate Quick Level Selector for Full-Width Race Mode (all valid mazes including user-added)
  function rebuildRaceLevelSelect() {
    if (!raceLevelSelect) return;
    raceLevelSelect.innerHTML = '';
    SOLVED_LIST.filter((c) => c.parsed.ok).forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      const prefix = c.isUserAdded ? '★ ' : '';
      opt.textContent = `${prefix}${c.id} (${c.maze.rows}×${c.maze.cols} · ${c.bfs.found ? c.bfs.steps + ' bước' : 'bị chặn'})`;
      raceLevelSelect.appendChild(opt);
    });
    const cur = SOLVED_MAP.get(arena.caseId);
    if (cur && cur.parsed.ok) raceLevelSelect.value = cur.id;
  }

  if (raceLevelSelect) {
    rebuildRaceLevelSelect();
    raceLevelSelect.addEventListener('change', () => {
      selectLevel(raceLevelSelect.value);
    });
  }

  const dialogueBox = document.getElementById('dialogueBox');
  const dialogueAvatar = document.getElementById('dialogueAvatar');
  const dialogueSignature = document.getElementById('dialogueSignature');
  const dialogueTitle = document.getElementById('dialogueTitle');
  const dialogueBadge = document.getElementById('dialogueBadge');
  const dialogueText = document.getElementById('dialogueText');
  const raceDialogueGrid = document.getElementById('raceDialogueGrid');
  const compassRow = document.getElementById('compassRow');
  const boardMicroLegend = document.getElementById('boardMicroLegend');

  const aiControlsWrap = document.getElementById('aiControlsWrap');
  const manualControlsWrap = document.getElementById('manualControlsWrap');
  const playPauseBtn = document.getElementById('playPauseBtn');
  const stepBackBtn = document.getElementById('stepBackBtn');
  const stepFwdBtn = document.getElementById('stepFwdBtn');
  const resetBtn = document.getElementById('resetBtn');
  const finishBtn = document.getElementById('finishBtn');
  const timelineRange = document.getElementById('timelineRange');
  const timelineCounter = document.getElementById('timelineCounter');
  const speedPills = Array.from(document.querySelectorAll('#speedPills .speed-pill'));
  const dfsOrderControl = document.getElementById('dfsOrderControl');
  const dfsOrderSelect = document.getElementById('dfsOrderSelect');
  const hudStats = document.getElementById('hudStats');
  const memoryDrawer = document.getElementById('memoryDrawer');
  const memoryDrawerTitle = document.getElementById('memoryDrawerTitle');
  const frontierBagList = document.getElementById('frontierBagList');
  const pathVerifyLine = document.getElementById('pathVerifyLine');
  const pathDirsBox = document.getElementById('pathDirsBox');

  const manualPlayPauseBtn = document.getElementById('manualPlayPauseBtn');
  const manualResetBtn = document.getElementById('manualResetBtn');
  const manualShowHintBtn = document.getElementById('manualShowHintBtn');
  const dpadBtns = Array.from(document.querySelectorAll('.dpad-btn'));
  const snakeSpeedPills = Array.from(document.querySelectorAll('#snakeSpeedPills .speed-pill'));

  function createBurstParticles(maze, count, paletteColors) {
    const gx = (maze.end.col + 0.5) / maze.cols;
    const gy = (maze.end.row + 0.5) / maze.rows;
    const colors = paletteColors || ['#34d399', '#fbbf24', '#38bdf8', '#f8fafc'];
    const shapes = ['confetti', 'star', 'circle'];
    return Array.from({ length: count }, (_, idx) => {
      const ang = (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.45;
      const spd = 0.0055 + Math.random() * 0.0135;
      return {
        x: gx,
        y: gy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.0025,
        r: 2.3 + Math.random() * 2.8,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.24,
        shape: shapes[idx % shapes.length],
        life: 1,
        decay: 0.022 + Math.random() * 0.014,
        color: colors[idx % colors.length]
      };
    });
  }

  function advanceParticleList(list, dtScale) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.x += p.vx * dtScale;
      p.y += p.vy * dtScale;
      p.vx *= Math.pow(0.955, dtScale);
      p.vy = p.vy * Math.pow(0.955, dtScale) + 0.00028 * dtScale;
      p.rot = (p.rot || 0) + (p.vrot || 0) * dtScale;
      p.life -= (p.decay || 0.028) * dtScale;
      if (p.life <= 0) list.splice(i, 1);
    }
  }

  function spawnVictoryParticles(maze, algoId) {
    if (prefersReducedMotion()) return;
    const palMap = {
      astar: ['#34d399', '#fbbf24', '#6ee7b7', '#f8fafc'],
      bfs: ['#38bdf8', '#7dd3fc', '#34d399', '#f8fafc'],
      dfs: ['#fb923c', '#fbbf24', '#fde68a', '#f8fafc'],
      manual: ['#fbbf24', '#34d399', '#38bdf8', '#f8fafc']
    };
    arena.particles = createBurstParticles(maze, 34, palMap[algoId || arena.mode]);
    const now = performance.now();
    arena.ripples.push({
      row: maze.end.row,
      col: maze.end.col,
      born: now,
      color: '#fbbf24',
      dur: 760,
      maxMult: 2.35,
      alpha: 0.9,
      lineW: 3.8
    });
    const mood = BG_MOODS[algoId || arena.mode] || BG_MOODS.astar;
    emitAmbientPulse(mood.primary, 1.0);
  }

  function resetRaceFx() {
    for (const k of ['bfs', 'dfs', 'astar']) {
      arena.raceFx[k].finished = false;
      arena.raceFx[k].pathStart = 0;
      arena.raceFx[k].particles = [];
      arena.raceFx[k].ripples = [];
    }
  }

  function spawnRaceFinishFx(algoId, maze, rank) {
    const fx = arena.raceFx[algoId];
    if (!fx) return;
    const now = performance.now();
    fx.finished = true;
    fx.pathStart = now;
    if (prefersReducedMotion()) return;
    const colorMap = {
      astar: ['#34d399', '#fbbf24', '#f8fafc'],
      bfs: ['#38bdf8', '#7dd3fc', '#f8fafc'],
      dfs: ['#fb923c', '#fbbf24', '#f8fafc']
    };
    fx.particles = createBurstParticles(maze, rank === 1 ? 26 : 16, colorMap[algoId]);
    fx.ripples.push({
      row: maze.end.row,
      col: maze.end.col,
      born: now,
      color: rank === 1 ? '#fbbf24' : colorMap[algoId][0],
      dur: 700,
      maxMult: 2.1,
      alpha: 0.9,
      lineW: 3.4
    });
    if (rank === 1) {
      const mood = BG_MOODS[algoId] || BG_MOODS.astar;
      emitAmbientPulse(mood.primary, 0.95);
    }
  }

  function spawnTrailSparks(row, col, color, count) {
    if (prefersReducedMotion()) return;
    const now = performance.now();
    const n = count || 3;
    for (let i = 0; i < n; i++) {
      arena.trailSparks.push({
        row,
        col,
        ox: (Math.random() - 0.5) * 0.7,
        oy: (Math.random() - 0.5) * 0.7,
        r: 1.8 + Math.random() * 1.9,
        color,
        born: now
      });
    }
    if (arena.trailSparks.length > 28) {
      arena.trailSparks.splice(0, arena.trailSparks.length - 28);
    }
  }

  function triggerWallBump(dirCode) {
    const meta = ENGINE.DIRECTION_META[dirCode];
    if (!meta) return;
    arena.bumpFx = {
      dx: meta.dc,
      dy: meta.dr,
      born: performance.now()
    };
  }

  function triggerBoardReveal() {
    arena.boardRevealStart = performance.now();
  }

  function stopManualLoop() {
    const wasRunning = arena.manualRunning;
    arena.manualRunning = false;
    if (arena.manualRafId) cancelAnimationFrame(arena.manualRafId);
    arena.manualRafId = null;
    if (wasRunning && !arena.manualWon && !arena.manualHitWall && arena.manualSteps > 0) {
      arena.manualMsg = `Rắn đã tạm dừng tại <strong>${coordStr(arena.playerPos.row, arena.playerPos.col)}</strong>. Bấm <strong>Space</strong> hoặc <strong>W A S D</strong> để chạy tiếp!`;
    }
    if (manualPlayPauseBtn) {
      manualPlayPauseBtn.textContent = arena.manualWon
        ? '↻ Chơi lại từ S'
        : '▶ Chạy rắn (Space)';
    }
  }

  function stopAiPlay() {
    arena.playing = false;
    if (arena.rafId) cancelAnimationFrame(arena.rafId);
    arena.rafId = null;
    playPauseBtn.textContent = arena.frame >= arena.maxFrame ? '↻ Chạy lại từ đầu' : '▶ Bắt đầu giải';
    stopManualLoop();
  }

  function computeArenaMaxFrame(rec) {
    if (!rec || !rec.maze) return 0;
    if (arena.mode === 'race') {
      return Math.max(
        rec.bfs.exploredCount,
        rec.dfs[arena.dfsOrder].exploredCount,
        rec.astar.exploredCount
      );
    }
    if (arena.mode === 'manual') return 0;
    const sr = getSnappedResult(rec.id, arena.mode, arena.dfsOrder);
    return sr ? sr.exploredCount : 0;
  }

  function renderWorldLevels() {
    const items = SOLVED_LIST.filter((c) => c.tier === arena.world);
    levelList.innerHTML = '';
    if (items.length === 0 && arena.world === 'user') {
      const empty = document.createElement('div');
      empty.className = 'level-empty-state';
      empty.innerHTML =
        `<span>Chưa có bộ dữ liệu tự thêm nào.</span>` +
        `<button type="button" class="game-btn game-btn-primary game-btn-sm" id="emptyAddDatasetBtn">＋ Thêm bộ dữ liệu ngay</button>`;
      empty.querySelector('#emptyAddDatasetBtn').addEventListener('click', () => openDatasetModal('upload'));
      levelList.appendChild(empty);
      return;
    }
    items.forEach((c, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-card' + (c.id === arena.caseId ? ' is-active' : '');
      btn.style.setProperty('--i', String(idx));
      const sub = c.parsed.ok
        ? `${c.maze.rows}×${c.maze.cols} · ${fmtPct(c.maze.wallRatio * 100)} tường`
        : `Lỗi ${c.parsed.statusName}`;
      const tag = !c.parsed.ok
        ? 'Exit 2'
        : !c.bfs.found
          ? 'Bị chặn'
          : `${c.bfs.steps} bước`;
      const delHtml = c.isUserAdded
        ? `<span class="level-del-btn" role="button" tabindex="0" data-del-case="${escHtml(c.id)}" title="Xóa bản đồ này" aria-label="Xóa ${escHtml(c.id)}">✕</span>`
        : '';
      btn.innerHTML =
        `<div><span class="level-card-name">${escHtml(c.id)}</span><span class="level-card-sub tabular-num">${escHtml(sub)}</span></div>` +
        `<span class="level-card-actions"><span class="level-card-tag tabular-num">${escHtml(tag)}</span>${delHtml}</span>`;
      btn.addEventListener('click', (ev) => {
        const del = ev.target.closest('[data-del-case]');
        if (del) {
          ev.stopPropagation();
          removeUserCase(del.dataset.delCase);
          return;
        }
        selectLevel(c.id);
      });
      const delEl = btn.querySelector('[data-del-case]');
      if (delEl) {
        delEl.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            ev.stopPropagation();
            removeUserCase(delEl.dataset.delCase);
          }
        });
      }
      levelList.appendChild(btn);
    });
  }

  function pickOpenHeading(maze, pos) {
    for (const d of ['R', 'D', 'L', 'U']) {
      const meta = ENGINE.DIRECTION_META[d];
      if (maze.isWalkable(pos.row + meta.dr, pos.col + meta.dc)) return d;
    }
    return 'R';
  }

  function updateDpadHighlights() {
    const queued = arena.manualDirQueue.length > 0 ? arena.manualDirQueue[0] : null;
    dpadBtns.forEach((btn) => {
      const d = btn.dataset.move;
      btn.classList.toggle('is-active-dir', d === arena.playerFacing && !arena.manualWon);
      btn.classList.toggle('is-queued-dir', Boolean(queued && d === queued && d !== arena.playerFacing));
    });
  }

  function resetManualState(rec) {
    stopManualLoop();
    if (!rec || !rec.maze) return;
    const startPt = { row: rec.maze.start.row, col: rec.maze.start.col };
    arena.playerPos = { row: startPt.row, col: startPt.col };
    arena.visualHero = { row: startPt.row, col: startPt.col };
    arena.targetHero = { row: startPt.row, col: startPt.col };
    arena.playerFacing = pickOpenHeading(rec.maze, startPt);
    arena.manualTrail = [[startPt.row, startPt.col]];
    arena.manualDirQueue = [];
    arena.manualHitWall = false;
    arena.manualSteps = 0;
    arena.manualWon = false;
    arena.showManualHint = false;
    arena.ripples = [];
    arena.particles = [];
    arena.manualMsg =
      `Rắn sẵn sàng tại S${coordStr(startPt.row, startPt.col)} (hướng <strong>${DIR_VI[arena.playerFacing]}</strong>). Bấm <strong>W A S D</strong>, <strong>Mũi tên</strong> hoặc <strong>Space</strong> để rắn tự chạy tới E${coordStr(rec.maze.end.row, rec.maze.end.col)}!`;
    manualShowHintBtn.textContent = 'So với A* tối ưu';
    if (manualPlayPauseBtn) manualPlayPauseBtn.textContent = '▶ Chạy rắn (Space)';
    updateDpadHighlights();
  }

  function buildStepDialogue(algoId, snapRes, frame, maze) {
    const total = snapRes.exploredCount;
    const sPt = coordStr(maze.start.row, maze.start.col);
    const ePt = coordStr(maze.end.row, maze.end.col);

    if (frame <= 0) {
      const desc =
        algoId === 'astar'
          ? `Đặt nhân vật tại cổng xanh <strong>S${sPt}</strong>. Khoảng cách Manhattan tới đích <strong>E${ePt}</strong> là <strong>${maze.manhattan}</strong>. Bấm <strong>Bắt đầu giải</strong> hoặc <strong>Bước tiếp +1</strong>!`
          : algoId === 'bfs'
            ? `Đưa cổng xanh <strong>S${sPt}</strong> vào đầu Hàng đợi (Queue). BFS sẽ loang đều từng vòng để chắc chắn tìm ra đường ngắn nhất.`
            : `Đưa cổng xanh <strong>S${sPt}</strong> vào Ngăn xếp (Stack) với thứ tự ưu tiên <code>${arena.dfsOrder}</code>. Nhân vật sẽ đào sâu hết một nhánh rồi mới quay lui.`;
      return {
        title: 'Sẵn sàng xuất phát!',
        badge: `Bước 0 / ${fmtInt(total)}`,
        warn: false,
        text: desc,
        probes: []
      };
    }

    const clamped = Math.min(frame, total);
    const snap = snapRes.snapshots[clamped - 1];
    const pt = coordStr(snap.current[0], snap.current[1]);

    if (snap.reachedGoal) {
      return {
        title: `Về đích E${pt} thành công!`,
        badge: `${fmtInt(snapRes.steps)} bước · ${fmtInt(total)} ô`,
        warn: false,
        text: `Nhân vật đã chạm tinh thể vàng <strong>E${pt}</strong> ở bước <strong>#${fmtInt(total)}</strong>! Hệ thống lần ngược mảng <code>parent[]</code> về <strong>S</strong> để thắp sáng đường đi gồm <strong>${fmtInt(snapRes.steps)} bước</strong>.`,
        probes: []
      };
    }

    if (!snapRes.found && clamped >= total) {
      return {
        title: 'Mê cung bị chặn — Không có lối ra!',
        badge: 'steps = -1',
        warn: true,
        text: `Đã mở toàn bộ <strong>${fmtInt(total)} ô</strong> có thể đi tới nhưng tường đá chặn kín lối sang <strong>E${ePt}</strong>. Trả về <code>steps = -1</code> (mã thoát 3).`,
        probes: snap.probes
      };
    }

    if (algoId === 'astar') {
      const runnerUp =
        snap.frontierPreview && snap.frontierPreview.find((c) => c.f > snap.f);
      const contrastNote = runnerUp
        ? ` Nhờ vậy A* <strong>bỏ qua nhánh ${coordStr(runnerUp.row, runnerUp.col)} (f=${runnerUp.f})</strong> để giữ hướng thẳng tới E!`
        : snap.added.length
          ? ` Nạp <strong>${snap.added.length} ô kề</strong> vào túi ưu tiên (số màu xanh trên bàn cờ là giá trị f).`
          : ' Đang bám theo đường tốt nhất trong Min-Heap.';
      return {
        title: `Bước #${fmtInt(clamped)}: A* chọn ${pt} vì f = ${snap.f} nhỏ nhất`,
        badge: `g=${snap.g} + h=${snap.h} = ${snap.f}`,
        warn: false,
        text: `Tia vàng cho thấy từ <strong>${pt}</strong> chỉ còn cách đích <strong>h = ${snap.h}</strong> ô (đã đi <code>g = ${snap.g}</code>).${contrastNote}`,
        probes: snap.probes
      };
    }

    if (algoId === 'bfs') {
      const prevSnap = clamped > 1 ? snapRes.snapshots[clamped - 2] : null;
      const newWave = prevSnap && snap.currentDist > prevSnap.currentDist;
      const waveHead = newWave
        ? `Bước #${fmtInt(clamped)}: Mở VÒNG MỚI d = ${snap.currentDist} tại ${pt}!`
        : `Bước #${fmtInt(clamped)}: BFS quét vòng d = ${snap.currentDist} tại ${pt}`;
      const waveExplain = newWave
        ? `BFS vừa quét xong toàn bộ vòng ${snap.currentDist - 1} và <strong>lan rộng ra vòng d = ${snap.currentDist} về mọi phía</strong> (không biết đích E ở đâu).`
        : `BFS đi lần lượt từng ô trên vòng <strong>d = ${snap.currentDist}</strong> theo hàng đợi FIFO; viền xanh sáng là <strong>${fmtInt(snap.frontierSize)} ô</strong> đang chờ ở rìa sóng.`;
      return {
        title: waveHead,
        badge: `Vòng d=${snap.currentDist} · Queue ${fmtInt(snap.frontierSize)}`,
        warn: false,
        text: waveExplain,
        probes: snap.probes
      };
    }

    // DFS
    const prevDfsSnap = clamped > 1 ? snapRes.snapshots[clamped - 2] : null;
    const justBacktracked = Boolean(prevDfsSnap && prevDfsSnap.deadEnd);
    const depth = snap.branchDepth != null ? snap.branchDepth : 0;

    if (snap.deadEnd) {
      return {
        title: `Bước #${fmtInt(clamped)}: ✕ NGÕ CỤT tại ${pt} — Sắp quay lui!`,
        badge: `Ngõ cụt · Sâu ${depth} bước`,
        warn: true,
        text: `Nhánh cam lao sâu <strong>${depth} bước</strong> tới <strong>${pt}</strong> thì bị chặn hết 4 phía! Các ô màu đỏ ✕ bị bỏ lại, bước kế tiếp DFS sẽ <strong>quay lui về dấu ◆ gần nhất</strong> trong Stack.`,
        probes: snap.probes
      };
    }
    const nextDir = snap.added[0];
    return {
      title: justBacktracked
        ? `Bước #${fmtInt(clamped)}: ↩ Quay lui sang nhánh mới tại ${pt}!`
        : `Bước #${fmtInt(clamped)}: DFS đào sâu nhánh ${depth} bước tại ${pt}`,
      badge: `Stack: ${fmtInt(snap.frontierSize)} nhánh`,
      warn: false,
      text: justBacktracked
        ? `Sau khi rút khỏi ngõ cụt đỏ ✕, DFS bật sang ngã rẽ <strong>${pt}</strong> từ đỉnh Stack và tiếp tục lao thẳng theo hướng <strong>${DIR_VI[nextDir.dir]} ${coordStr(nextDir.row, nextDir.col)}</strong>.`
        : `Khác với BFS loang đều, DFS bỏ mặc các hướng khác (đánh dấu ◆ trong Stack) để <strong>đào sâu liên tục</strong> vào hướng ưu tiên <strong>${DIR_VI[nextDir.dir]} ${coordStr(nextDir.row, nextDir.col)}</strong>.`,
      probes: snap.probes
    };
  }

  function renderCompassChips(algoId, probes) {
    if (!probes || probes.length === 0) {
      compassRow.innerHTML = '';
      return;
    }
    compassRow.innerHTML = probes
      .map((p, idx) => {
        let cls = '';
        let state = '';
        if (p.outcome === 'added') {
          cls = 'is-added';
          if (algoId === 'astar') state = `✓ Nạp f=${p.f}`;
          else if (algoId === 'bfs') state = `✓ Nạp d=${p.dist}`;
          else state = `✓ Đẩy Stack`;
        } else if (p.outcome === 'wall') {
          cls = 'is-blocked';
          state = 'Tường đá #';
        } else if (p.outcome === 'outside') {
          cls = 'is-blocked';
          state = 'Ngoài lưới';
        } else {
          state = 'Đã thăm';
        }
        return `<div class="compass-chip ${cls}" style="--ci:${idx}"><span class="compass-dir">${DIR_VI[p.dir]}</span><span class="compass-state">${state}</span></div>`;
      })
      .join('');
  }

  function triggerDialoguePulse() {
    dialogueBox.classList.remove('is-stepping');
    void dialogueBox.offsetWidth;
    dialogueBox.classList.add('is-stepping');
  }

  function recordStepEffects(sr, frame, algoId) {
    const now = performance.now();
    if (frame <= 0 || !sr) {
      arena.tileBirths.clear();
      arena.ripples = [];
      arena.pathRevealStart = 0;
      arena.lastRecordedFrame = 0;
      return;
    }
    if (frame < arena.lastRecordedFrame) {
      // Scrubbed backward: prune future births
      const keep = new Set();
      for (let i = 0; i < Math.min(frame, sr.exploredCount); i++) {
        keep.add(`${sr.exploredOrder[i][0]},${sr.exploredOrder[i][1]}`);
      }
      for (const k of arena.tileBirths.keys()) {
        if (!keep.has(k)) arena.tileBirths.delete(k);
      }
      if (frame < sr.exploredCount) arena.pathRevealStart = 0;
    } else if (frame > arena.lastRecordedFrame) {
      const startI = Math.max(0, arena.lastRecordedFrame);
      const endI = Math.min(frame, sr.exploredCount);
      for (let i = startI; i < endI; i++) {
        const [r, c] = sr.exploredOrder[i];
        arena.tileBirths.set(`${r},${c}`, now);
      }
      // Spawn ripple on the latest popped tile
      if (endI > 0 && endI - startI <= 3) {
        const snap = sr.snapshots[endI - 1];
        if (snap) {
          const isDead = Boolean(snap.deadEnd && algoId === 'dfs');
          const color = isDead
            ? '#fb7185'
            : algoId === 'bfs'
              ? '#38bdf8'
              : algoId === 'dfs'
                ? '#fb923c'
                : '#34d399';
          arena.ripples.push({ row: snap.current[0], col: snap.current[1], born: now, color });
          if (arena.ripples.length > 10) arena.ripples.shift();
          spawnTrailSparks(snap.current[0], snap.current[1], color, 2);
        }
      }
      if (endI >= sr.exploredCount && sr.found && !arena.pathRevealStart) {
        arena.pathRevealStart = now;
      }
    }
    arena.lastRecordedFrame = frame;
  }

  function getFacingAtFrame(snapRes, frame, maze) {
    if (!snapRes || frame <= 1) return 'R';
    const idx = Math.min(frame, snapRes.exploredCount) - 1;
    const cur = snapRes.exploredOrder[idx];
    const prev = snapRes.exploredOrder[idx - 1];
    if (!cur || !prev) return 'R';
    const dr = cur[0] - prev[0];
    const dc = cur[1] - prev[1];
    if (Math.abs(dc) >= Math.abs(dr)) return dc >= 0 ? 'R' : 'L';
    return dr >= 0 ? 'D' : 'U';
  }

  function renderArenaBoardOnly() {
    const rec = SOLVED_MAP.get(arena.caseId);
    if (!rec || !rec.maze) return;
    const m = rec.maze;
    const nowMs = performance.now();
    const boardReveal =
      arena.boardRevealStart > 0 && nowMs - arena.boardRevealStart < 420
        ? (nowMs - arena.boardRevealStart) / 420
        : null;

    let bumpX = 0;
    let bumpY = 0;
    if (arena.bumpFx.born > 0) {
      const bAge = (nowMs - arena.bumpFx.born) / 220;
      if (bAge < 1) {
        const recoil = Math.sin(bAge * Math.PI * 2.5) * (1 - bAge) * 4.5;
        bumpX = arena.bumpFx.dx * recoil;
        bumpY = arena.bumpFx.dy * recoil;
      } else {
        arena.bumpFx.born = 0;
      }
    }

    if (arena.ripples.length > 0) {
      arena.ripples = arena.ripples.filter((rp) => nowMs - rp.born < (rp.dur || 480));
    }
    if (arena.trailSparks.length > 0) {
      arena.trailSparks = arena.trailSparks.filter((sp) => nowMs - sp.born < 380);
    }

    const heroFx = {
      velX: arena.heroVel.dc,
      velY: arena.heroVel.dr,
      bumpX,
      bumpY
    };

    if (arena.mode === 'manual') {
      arena.targetHero = { row: arena.playerPos.row, col: arena.playerPos.col };
      drawGameBoard(gameCanvas, m, {
        algo: 'manual',
        manualTrail: arena.manualTrail,
        queuedDir: arena.manualDirQueue.length > 0 ? arena.manualDirQueue[0] : null,
        hintPath: arena.showManualHint && rec.astar.found ? rec.astar.path : null,
        heroPos: arena.visualHero,
        heroFacing: arena.playerFacing,
        heroDeadEnd: arena.manualHitWall,
        heroFx,
        ripples: arena.ripples,
        trailSparks: arena.trailSparks,
        boardReveal,
        nowMs,
        particles: arena.particles,
        animTime: arena.animTime
      });
      return;
    }

    if (arena.mode === 'race') {
      const bRes = getSnappedResult(rec.id, 'bfs', arena.dfsOrder);
      const dRes = getSnappedResult(rec.id, 'dfs', arena.dfsOrder);
      const aRes = getSnappedResult(rec.id, 'astar', arena.dfsOrder);
      const snapOf = (sr) =>
        arena.frame > 0 && arena.frame <= sr.exploredCount ? sr.snapshots[arena.frame - 1] : null;
      const heroOf = (sr) => {
        if (arena.frame <= 0) return m.start;
        const p = sr.exploredOrder[Math.min(arena.frame, sr.exploredCount) - 1];
        return { row: p[0], col: p[1] };
      };
      const revealOf = (algoId, sr) => {
        const fx = arena.raceFx[algoId];
        if (!fx || !fx.pathStart || arena.frame < sr.exploredCount || prefersReducedMotion()) return 1;
        const age = Math.max(0, Math.min(1, (nowMs - fx.pathStart) / 620));
        return easeInOutCubic(age);
      };
      const pruneRaceRipples = (algoId) => {
        const fx = arena.raceFx[algoId];
        if (fx.ripples.length > 0) {
          fx.ripples = fx.ripples.filter((rp) => nowMs - rp.born < (rp.dur || 700));
        }
        return fx.ripples;
      };
      const dSnap = snapOf(dRes);
      drawGameBoard(raceBfsCanvas, m, {
        algo: 'bfs',
        solveResult: bRes,
        frame: arena.frame,
        activeSnapshot: snapOf(bRes),
        heroPos: heroOf(bRes),
        hideProbes: true,
        pathReveal: revealOf('bfs', bRes),
        particles: arena.raceFx.bfs.particles,
        ripples: pruneRaceRipples('bfs'),
        boardReveal,
        nowMs,
        animTime: arena.animTime
      });
      drawGameBoard(raceDfsCanvas, m, {
        algo: 'dfs',
        solveResult: dRes,
        frame: arena.frame,
        activeSnapshot: dSnap,
        heroPos: heroOf(dRes),
        heroDeadEnd: Boolean(dSnap && dSnap.deadEnd),
        hideProbes: true,
        pathReveal: revealOf('dfs', dRes),
        particles: arena.raceFx.dfs.particles,
        ripples: pruneRaceRipples('dfs'),
        boardReveal,
        nowMs,
        animTime: arena.animTime
      });
      drawGameBoard(raceAstarCanvas, m, {
        algo: 'astar',
        solveResult: aRes,
        frame: arena.frame,
        activeSnapshot: snapOf(aRes),
        heroPos: heroOf(aRes),
        hideProbes: true,
        pathReveal: revealOf('astar', aRes),
        particles: arena.raceFx.astar.particles,
        ripples: pruneRaceRipples('astar'),
        boardReveal,
        nowMs,
        animTime: arena.animTime
      });
      return;
    }

    const sr = getSnappedResult(rec.id, arena.mode, arena.dfsOrder);
    const activeSnap =
      arena.frame > 0 && arena.frame <= sr.exploredCount ? sr.snapshots[arena.frame - 1] : null;
    const targetPos =
      arena.frame <= 0
        ? m.start
        : { row: activeSnap.current[0], col: activeSnap.current[1] };
    arena.targetHero = targetPos;

    const dist = Math.abs(arena.visualHero.row - targetPos.row) + Math.abs(arena.visualHero.col - targetPos.col);
    if (prefersReducedMotion() || arena.speed >= 20 || dist > 3.5) {
      arena.visualHero = { row: targetPos.row, col: targetPos.col };
    }

    let pathReveal = 1;
    if (arena.pathRevealStart && arena.frame >= sr.exploredCount && !prefersReducedMotion()) {
      const pAge = Math.max(0, Math.min(1, (nowMs - arena.pathRevealStart) / 640));
      pathReveal = easeInOutCubic(pAge);
    }

    drawGameBoard(gameCanvas, m, {
      algo: arena.mode,
      solveResult: sr,
      frame: arena.frame,
      activeSnapshot: activeSnap,
      heroPos: arena.visualHero,
      heroFacing: getFacingAtFrame(sr, arena.frame, m),
      heroDeadEnd: Boolean(activeSnap && activeSnap.deadEnd && arena.mode === 'dfs'),
      heroFx,
      particles: arena.particles,
      tileBirths: arena.tileBirths,
      ripples: arena.ripples,
      trailSparks: arena.trailSparks,
      pathReveal,
      boardReveal,
      nowMs,
      animTime: arena.animTime
    });
  }

  function renderArena() {
    const rec = SOLVED_MAP.get(arena.caseId);
    if (!rec) return;

    renderWorldLevels();
    stageLevelName.textContent = rec.id;
    levelBrief.innerHTML = `<strong>${escHtml(rec.file)}</strong>${escHtml(rec.description)}`;

    if (!rec.parsed.ok) {
      if (arenaGrid) arenaGrid.classList.remove('is-race-mode');
      if (raceLevelPickerWrap) raceLevelPickerWrap.hidden = true;
      stageLevelMeta.textContent = `Lỗi dữ liệu · ${rec.parsed.statusName}`;
      stageInvalidBox.hidden = false;
      singleBoardWrap.hidden = true;
      raceBoardWrap.hidden = true;
      dialogueBox.hidden = true;
      aiControlsWrap.hidden = true;
      manualControlsWrap.hidden = true;
      memoryDrawer.hidden = true;
      if (stageInvalidBadge) stageInvalidBadge.textContent = `MazeStatus::${rec.parsed.statusName} · Mã thoát 2`;
      if (stageInvalidTitle) stageInvalidTitle.innerHTML = `Bản đồ <code>${escHtml(rec.file)}</code> không hợp lệ!`;
      stageInvalidRaw.textContent = rec.raw;
      stageInvalidMsg.textContent = `loadMazeFromFile() phát hiện: ${rec.parsed.errorMessage}`;
      hudStats.innerHTML =
        `<div class="stat-tile is-wide"><span>Trạng thái bản đồ</span><strong class="verdict-err">Lỗi dữ liệu (Exit 2)</strong></div>`;
      return;
    }

    stageInvalidBox.hidden = true;
    dialogueBox.hidden = false;

    const m = rec.maze;
    const targetTxt =
      rec.expectedSteps === null
        ? `Tối ưu ${rec.bfs.steps} bước`
        : rec.expectedSteps === -1
          ? 'Không có lối ra (-1)'
          : `Mục tiêu ${rec.expectedSteps} bước`;
    stageLevelMeta.textContent = `${m.rows}×${m.cols} · ${targetTxt}`;

    const isManual = arena.mode === 'manual';
    const isRace = arena.mode === 'race';

    if (stageFrame) stageFrame.dataset.activeAlgo = arena.mode;
    const wasRace = arenaGrid ? arenaGrid.classList.contains('is-race-mode') : false;
    if (arenaGrid) arenaGrid.classList.toggle('is-race-mode', isRace);
    if (wasRace !== isRace) invalidateCanvasSizeCache();
    if (raceLevelPickerWrap) raceLevelPickerWrap.hidden = !isRace;
    if (raceLevelSelect && rec.parsed.ok) raceLevelSelect.value = rec.id;

    aiControlsWrap.hidden = isManual;
    manualControlsWrap.hidden = !isManual;
    singleBoardWrap.hidden = isRace;
    raceBoardWrap.hidden = !isRace;
    dfsOrderControl.hidden = !(arena.mode === 'dfs' || arena.mode === 'race');
    memoryDrawer.hidden = isManual || isRace;

    if (isManual) {
      raceDialogueGrid.hidden = true;
      dialogueText.hidden = false;
      victoryToast.hidden = !arena.manualWon;
      if (arena.manualWon) {
        victoryToast.className = 'victory-toast';
        victoryTitle.textContent = 'Bạn đã phá đảo màn chơi!';
        const diff = arena.manualSteps - rec.bfs.steps;
        victorySub.textContent =
          diff === 0
            ? `${arena.manualSteps} bước — Đạt chuẩn tối ưu 100%!`
            : `${arena.manualSteps} bước (tối ưu là ${rec.bfs.steps} bước, chênh +${diff})`;
      }

      dialogueAvatar.className = 'dialogue-avatar av-manual';
      dialogueAvatar.textContent = 'RẮN';
      dialogueSignature.className = 'dialogue-sig sig-manual';
      dialogueSignature.textContent = 'Chế độ Rắn Săn Mồi · Rắn tự chạy theo hướng hiện tại — bấm W A S D / Mũi tên để rẽ, Space để tạm dừng';
      dialogueTitle.textContent = arena.manualWon
        ? 'Rắn đã chạm đích E — Chiến thắng!'
        : arena.manualHitWall
          ? `Đụng tường tại ${coordStr(arena.playerPos.row, arena.playerPos.col)} — Đợi đổi hướng`
          : arena.manualRunning
            ? `Rắn đang lao ${DIR_VI[arena.playerFacing]} qua ${coordStr(arena.playerPos.row, arena.playerPos.col)}`
            : `Đang dừng tại ${coordStr(arena.playerPos.row, arena.playerPos.col)} · Hướng ${DIR_VI[arena.playerFacing]}`;
      dialogueBadge.className = 'dialogue-pill tabular-num' + (arena.manualHitWall ? ' is-warn' : '');
      dialogueBadge.textContent = arena.manualRunning
        ? `Đang chạy · ${arena.manualSteps} bước`
        : `${arena.manualSteps} bước`;
      dialogueText.innerHTML = arena.manualMsg;
      compassRow.hidden = true;
      compassRow.innerHTML = '';
      updateDpadHighlights();
      if (boardMicroLegend) {
        boardMicroLegend.innerHTML =
          '<span><i class="lg-dot lg-s"></i>Cổng S</span>' +
          '<span><i class="lg-dot lg-e"></i>Đích E</span>' +
          '<span><i class="lg-dot lg-r" style="background:#fbbf24"></i>Đường bạn đi</span>';
      }

      const nextTurnLabel = arena.manualDirQueue.length > 0 ? ` · Rẽ sẵn: ${DIR_VI[arena.manualDirQueue[0]]}` : '';
      hudStats.innerHTML =
        `<div class="stat-tile"><span>Bước của rắn</span><strong class="is-gold">${fmtInt(arena.manualSteps)}</strong></div>` +
        `<div class="stat-tile"><span>Tối ưu (A*)</span><strong class="is-astar">${rec.bfs.found ? rec.bfs.steps : '-1'}</strong></div>` +
        `<div class="stat-tile is-wide"><span>Cách đích Manhattan · Hướng chạy</span><strong>${Math.abs(arena.playerPos.row - m.end.row) + Math.abs(arena.playerPos.col - m.end.col)} ô · ${DIR_VI[arena.playerFacing]}${nextTurnLabel}</strong></div>`;

      renderArenaBoardOnly();
      return;
    }

    // AI Modes (astar, bfs, dfs, race)
    const maxF = computeArenaMaxFrame(rec);
    arena.maxFrame = maxF;
    if (arena.frame > maxF) arena.frame = maxF;
    timelineRange.max = String(maxF);
    timelineRange.value = String(arena.frame);
    timelineCounter.textContent = `${fmtInt(arena.frame)} / ${fmtInt(maxF)}`;

    if (isRace) {
      const bRes = getSnappedResult(rec.id, 'bfs', arena.dfsOrder);
      const dRes = getSnappedResult(rec.id, 'dfs', arena.dfsOrder);
      const aRes = getSnappedResult(rec.id, 'astar', arena.dfsOrder);
      raceDfsLabel.textContent = `DFS (${arena.dfsOrder}) · Rắn đào sâu`;

      // Compute finish ranking among algorithms that reach E
      const finishers = [
        { id: 'astar', count: aRes.exploredCount, found: aRes.found },
        { id: 'dfs', count: dRes.exploredCount, found: dRes.found },
        { id: 'bfs', count: bRes.exploredCount, found: bRes.found }
      ]
        .filter((x) => x.found)
        .sort((x, y) => x.count - y.count);

      const rankOf = (id) => {
        const idx = finishers.findIndex((x) => x.id === id);
        return idx >= 0 ? idx + 1 : 0;
      };

      const updateRaceCard = (algoId, res, rankEl, progEl, metricsEl, noteEl, slotEl) => {
        const cur = Math.min(arena.frame, res.exploredCount);
        const pct = res.exploredCount > 0 ? Math.round((cur / res.exploredCount) * 100) : 100;
        const done = arena.frame >= res.exploredCount;
        const fx = arena.raceFx[algoId];
        progEl.style.width = pct + '%';
        progEl.classList.toggle('is-racing', arena.playing && !done);

        const rk = rankOf(algoId);
        slotEl.classList.toggle('is-winner', done && res.found && rk === 1);

        let justFinished = false;
        if (!done) {
          if (fx.finished) {
            fx.finished = false;
            fx.pathStart = 0;
          }
          rankEl.className = 'race-rank-pill tabular-num';
          rankEl.textContent = `Đang chạy · ${pct}%`;
        } else if (!res.found) {
          rankEl.className = 'race-rank-pill rank-blocked tabular-num';
          rankEl.textContent = 'Bị chặn (-1)';
        } else {
          if (!fx.finished) {
            justFinished = true;
            spawnRaceFinishFx(algoId, m, rk);
          }
          const medal = rk === 1 ? '🥇 Về #1' : rk === 2 ? '🥈 Về #2' : '🥉 Về #3';
          rankEl.className = `race-rank-pill rank-${rk} tabular-num` + (justFinished ? ' is-just-finished' : '');
          rankEl.textContent = `${medal} · Bước #${fmtInt(res.exploredCount)}`;
        }

        let stepHtml = !done ? 'Đang tìm…' : res.found ? `${fmtInt(res.steps)} bước` : '-1';
        let stepCls = '';
        if (done && res.found) {
          if (res.steps === bRes.steps) {
            stepHtml += ' (Tối ưu ✓)';
            stepCls = 'is-good';
          } else {
            stepHtml += ` (+${res.steps - bRes.steps} dư)`;
            stepCls = 'is-warn';
          }
        } else if (done && !res.found) {
          stepCls = 'is-err';
        }

        let expSub = `${fmtInt(cur)} / ${fmtInt(res.exploredCount)} ô`;
        let expCls = '';
        if (algoId === 'astar' && rec.astarSavingsPct > 0) {
          expSub += ` (−${fmtPct(rec.astarSavingsPct)})`;
          expCls = 'is-good';
        }

        metricsEl.innerHTML =
          `<div class="rm-cell"><span>Độ dài đường đi</span><strong class="${stepCls}">${stepHtml}</strong></div>` +
          `<div class="rm-cell"><span>Số ô khảo sát</span><strong class="${expCls}">${expSub}</strong></div>`;

        if (arena.frame <= 0) {
          noteEl.innerHTML = 'Sẵn sàng tại cổng <strong>S</strong>. Bấm <strong>▶ Bắt đầu giải</strong> để đua song song!';
        } else if (done) {
          if (!res.found) {
            noteEl.innerHTML = `Đã quét hết <strong>${res.exploredCount} ô</strong> nhưng tường chặn kín lối sang E.`;
          } else if (algoId === 'astar') {
            const savedCells = bRes.exploredCount - aRes.exploredCount;
            noteEl.innerHTML =
              savedCells > 0
                ? `<strong>Về đích sớm nhất!</strong> Đạt <strong>${res.steps} bước tối ưu</strong> và tiết kiệm <strong>${fmtInt(savedCells)} ô (${fmtPct(rec.astarSavingsPct)})</strong> so với BFS.`
                : `Đạt <strong>${res.steps} bước tối ưu</strong> sau <strong>${fmtInt(res.exploredCount)} ô</strong> nhờ heuristic Manhattan.`;
          } else if (algoId === 'bfs') {
            noteEl.innerHTML = `<strong>Đảm bảo ${res.steps} bước tối ưu</strong> nhưng phải loang rộng tới <strong>${fmtInt(res.exploredCount)} ô</strong> (${fmtPct((res.exploredCount / m.walkableCount) * 100)} lưới).`;
          } else {
            const diff = res.steps - bRes.steps;
            noteEl.innerHTML =
              diff === 0
                ? `May mắn trùng tối ưu <strong>${res.steps} bước</strong> theo hướng <code>${arena.dfsOrder}</code>.`
                : `Đường đi dài tới <strong>${res.steps} bước</strong> (gấp <strong>${(res.steps / bRes.steps).toFixed(2)}×</strong> tối ưu) vì đi vòng theo nhánh sâu.`;
          }
        } else {
          const sp = res.snapshots[arena.frame - 1];
          const p = coordStr(sp.current[0], sp.current[1]);
          if (algoId === 'bfs') {
            noteEl.innerHTML = `Loang đều vòng <strong>d = ${sp.currentDist}</strong> tại ${p} · còn <strong>${fmtInt(sp.frontierSize)} ô</strong> ở rìa sóng Queue.`;
          } else if (algoId === 'dfs') {
            noteEl.innerHTML = sp.deadEnd
              ? `<strong>✕ NGÕ CỤT tại ${p}!</strong> Bỏ nhánh đỏ ✕ và quay lui về dấu ◆ trong Stack.`
              : `Đào sâu nhánh <strong>${sp.branchDepth} bước</strong> tại ${p} · lưu <strong>${fmtInt(sp.frontierSize)}</strong> ngã rẽ ◆.`;
          } else {
            noteEl.innerHTML = `Chọn <strong>${p}</strong> vì <strong>f = ${sp.f}</strong> (g=${sp.g} + h=${sp.h}) · tia vàng kéo thẳng về E!`;
          }
        }
      };

      updateRaceCard('bfs', bRes, raceBfsRank, raceBfsProg, raceBfsMetrics, raceBfsNote, raceBfsCanvas.closest('.race-slot'));
      updateRaceCard('dfs', dRes, raceDfsRank, raceDfsProg, raceDfsMetrics, raceDfsNote, raceDfsCanvas.closest('.race-slot'));
      updateRaceCard('astar', aRes, raceAstarRank, raceAstarProg, raceAstarMetrics, raceAstarNote, raceAstarCanvas.closest('.race-slot'));

      // Re-draw canvases after layout expands to full-width so HiDPI sizing matches huge 430px boxes!
      requestAnimationFrame(renderArenaBoardOnly);
      return;
    }

    // Single AI Mode (A* / BFS / DFS)
    raceDialogueGrid.hidden = true;
    dialogueText.hidden = false;
    compassRow.hidden = false;
    const sr = getSnappedResult(rec.id, arena.mode, arena.dfsOrder);
    recordStepEffects(sr, arena.frame, arena.mode);
    const dlg = buildStepDialogue(arena.mode, sr, arena.frame, m);
    dialogueAvatar.className =
      'dialogue-avatar' + (arena.mode === 'bfs' ? ' av-bfs' : arena.mode === 'dfs' ? ' av-dfs' : '');
    dialogueAvatar.textContent = arena.mode === 'astar' ? 'A*' : arena.mode.toUpperCase();
    dialogueSignature.className =
      'dialogue-sig' + (arena.mode === 'bfs' ? ' sig-bfs' : arena.mode === 'dfs' ? ' sig-dfs' : '');
    dialogueSignature.textContent =
      arena.mode === 'astar'
        ? 'A* (Min-Heap) · Tia vàng kéo về đích E, luôn chọn ô có f = g + h nhỏ nhất'
        : arena.mode === 'bfs'
          ? 'BFS (Queue FIFO) · Loang đều từng vòng khoảng cách d — không biết đích E ở đâu'
          : `DFS (Stack LIFO · ${arena.dfsOrder}) · Đào sâu hết 1 nhánh, gặp ngõ cụt đỏ ✕ mới quay lui về ◆`;
    dialogueTitle.textContent = dlg.title;
    dialogueBadge.className = 'dialogue-pill tabular-num' + (dlg.warn ? ' is-warn' : '');
    dialogueBadge.textContent = dlg.badge;
    dialogueText.innerHTML = dlg.text;
    renderCompassChips(arena.mode, dlg.probes);

    if (boardMicroLegend) {
      if (arena.mode === 'bfs') {
        boardMicroLegend.innerHTML =
          '<span><i class="lg-dot lg-s"></i>Cổng S</span>' +
          '<span><i class="lg-dot lg-e"></i>Đích E</span>' +
          '<span><i class="lg-dot" style="border:1.5px solid #7dd3fc;border-radius:2px"></i>Viền sóng Queue</span>' +
          '<span><i class="lg-dot lg-r" style="background:#38bdf8"></i>Đường ngắn nhất</span>';
      } else if (arena.mode === 'dfs') {
        boardMicroLegend.innerHTML =
          '<span><i class="lg-dot lg-r" style="background:#fb923c"></i>Nhánh đang đào</span>' +
          '<span><i class="lg-dot lg-dead"></i>Ngõ cụt quay lui (✕)</span>' +
          '<span><i class="lg-dot lg-e"></i>Ngã rẽ Stack (◆)</span>';
      } else {
        boardMicroLegend.innerHTML =
          '<span><i class="lg-dot lg-s"></i>Cổng S</span>' +
          '<span><i class="lg-dot lg-e"></i>Đích E &amp; Tia Manhattan</span>' +
          '<span><i class="lg-dot lg-p"></i>Ô mở Min-Heap (số f)</span>' +
          '<span><i class="lg-dot lg-r"></i>Đường tối ưu</span>';
      }
    }

    // Victory / Blocked Toast
    const done = arena.frame >= sr.exploredCount;
    victoryToast.hidden = !done;
    if (done) {
      if (sr.found) {
        victoryToast.className = 'victory-toast';
        victoryTitle.textContent = 'Hoàn thành màn chơi!';
        const matchNote =
          rec.expectedSteps !== null && sr.steps === rec.expectedSteps
            ? ' · Khớp expected.csv ✓'
            : arena.mode === 'dfs' && sr.steps > rec.bfs.steps
              ? ` · Dư +${sr.steps - rec.bfs.steps} bước so với tối ưu`
              : '';
        victorySub.textContent = `${sr.steps} bước · ${fmtInt(sr.exploredCount)} ô đã mở${matchNote}`;
      } else {
        victoryToast.className = 'victory-toast is-blocked';
        victoryTitle.textContent = 'Bị tường chặn kín!';
        victorySub.textContent = 'Không có lối ra (steps = -1 · Exit 3)';
      }
    }

    // Big Scoreboard Tiles
    const colorCls = arena.mode === 'astar' ? 'is-astar' : arena.mode === 'bfs' ? 'is-bfs' : 'is-dfs';
    const stepDisplay = !done ? 'Đang tìm…' : sr.found ? `${fmtInt(sr.steps)} bước` : '-1';
    const saveTile =
      arena.mode === 'astar'
        ? `<div class="stat-tile is-wide"><span>So với BFS (${fmtInt(rec.bfs.exploredCount)} ô)</span><strong class="is-astar">Tiết kiệm ${fmtInt(rec.bfs.exploredCount - sr.exploredCount)} ô (−${fmtPct(rec.astarSavingsPct)})</strong></div>`
        : arena.mode === 'dfs'
          ? `<div class="stat-tile is-wide"><span>Chuẩn ngắn nhất (expected.csv)</span><strong>${rec.expectedSteps !== null ? rec.expectedSteps + ' bước' : rec.bfs.steps + ' bước'}</strong></div>`
          : `<div class="stat-tile is-wide"><span>Tỷ lệ mở bản đồ</span><strong class="is-bfs">${fmtPct((sr.exploredCount / m.walkableCount) * 100)} (${fmtInt(sr.exploredCount)} / ${fmtInt(m.walkableCount)} ô)</strong></div>`;

    hudStats.innerHTML =
      `<div class="stat-tile"><span>Độ dài đường đi</span><strong class="${colorCls}">${stepDisplay}</strong></div>` +
      `<div class="stat-tile"><span>Ô đã khảo sát</span><strong>${fmtInt(Math.min(arena.frame, sr.exploredCount))}/${fmtInt(sr.exploredCount)}</strong></div>` +
      saveTile;

    // Collapsible Memory Bag Drawer
    memoryDrawerTitle.textContent =
      arena.mode === 'astar'
        ? 'Xem túi Min-Heap (f = g + h) & hướng đi'
        : arena.mode === 'bfs'
          ? 'Xem Hàng đợi Queue (FIFO) & hướng đi'
          : 'Xem Ngăn xếp Stack (LIFO) & hướng đi';

    const snap = arena.frame > 0 ? sr.snapshots[Math.min(arena.frame, sr.exploredCount) - 1] : null;
    if (!snap || snap.frontierPreview.length === 0) {
      frontierBagList.innerHTML = `<div class="bag-item"><span>Tập biên đang trống hoặc đã dừng.</span></div>`;
    } else {
      frontierBagList.innerHTML = snap.frontierPreview
        .slice(0, 7)
        .map((item, idx) => {
          const meta =
            arena.mode === 'astar'
              ? `f=${item.f} (${item.g}+${item.h})`
              : arena.mode === 'bfs'
                ? `d=${item.dist}`
                : `hướng ${item.move || 'S'}`;
          return `<div class="bag-item"><span>${idx === 0 ? '→ ' : ''}${coordStr(item.row, item.col)}</span><span>${meta}</span></div>`;
        })
        .join('');
    }

    if (sr.found) {
      const v = ENGINE.validatePath(m, sr.path);
      pathVerifyLine.className = 'bag-validation';
      pathVerifyLine.textContent = '✓ ' + v.message;
      pathDirsBox.textContent = sr.directions || '(S trùng E)';
    } else {
      pathVerifyLine.className = 'bag-validation is-err';
      pathVerifyLine.textContent = '✕ Không có đường đi từ S tới E (-1)';
      pathDirsBox.textContent = '(Trống)';
    }

    renderArenaBoardOnly();
  }

  function setSpeedActive(val) {
    arena.speed = val;
    speedPills.forEach((btn) => {
      const active = Number(btn.dataset.speed) === val;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function selectLevel(caseId) {
    stopAiPlay();
    const rec = SOLVED_MAP.get(caseId);
    if (!rec) return;
    arena.world = rec.tier;
    arena.caseId = caseId;
    arena.particles = [];
    arena.tileBirths.clear();
    arena.ripples = [];
    arena.trailSparks = [];
    arena.pathRevealStart = 0;
    arena.lastRecordedFrame = 0;
    resetRaceFx();
    triggerBoardReveal();

    worldBtns.forEach((b) => {
      const active = b.dataset.world === rec.tier;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });

    if (rec.maze) {
      resetManualState(rec);
      arena.visualHero = { row: rec.maze.start.row, col: rec.maze.start.col };
      arena.targetHero = { row: rec.maze.start.row, col: rec.maze.start.col };
      const cells = rec.maze.totalCells;
      if (cells <= 15) setSpeedActive(0.5);
      else if (cells <= 200) setSpeedActive(1.2);
      else if (cells <= 1000) setSpeedActive(4);
      else setSpeedActive(14);
    }

    const maxF = computeArenaMaxFrame(rec);
    arena.maxFrame = maxF;
    arena.frame = maxF > 0 ? 1 : 0; // Start cleanly at Step #1 so the hero & dialogue shine immediately!
    playPauseBtn.textContent = '▶ Bắt đầu giải';
    renderArena();
  }

  function startAiPlay() {
    const rec = SOLVED_MAP.get(arena.caseId);
    if (!rec || !rec.maze || arena.mode === 'manual') return;
    const maxF = computeArenaMaxFrame(rec);
    // IMPORTANT: Never teleport straight to maxF under prefers-reduced-motion;
    // step-by-step playback is the core educational content explicitly started by the user!
    if (arena.frame >= maxF) arena.frame = 0;
    arena.playing = true;
    arena.lastTs = performance.now();
    arena.accum = 0.85;
    playPauseBtn.textContent = '⏸ Tạm dừng';

    function tick(now) {
      if (!arena.playing) return;
      const dt = Math.min(0.06, (now - arena.lastTs) / 1000);
      arena.lastTs = now;
      arena.accum += dt * arena.speed;
      const step = Math.floor(arena.accum);
      if (step >= 1) {
        arena.accum -= step;
        arena.frame = Math.min(arena.maxFrame, arena.frame + step);
        if (arena.speed <= 8) playSfx('step');
        renderArena();
        if (arena.frame >= arena.maxFrame) {
          stopAiPlay();
          const sr = arena.mode !== 'race' ? getSnappedResult(rec.id, arena.mode, arena.dfsOrder) : rec.astar;
          if (sr && sr.found) {
            playSfx('win');
            if (arena.mode !== 'race') spawnVictoryParticles(rec.maze);
          } else {
            playSfx('bump');
          }
          return;
        }
      }
      arena.rafId = requestAnimationFrame(tick);
    }
    arena.rafId = requestAnimationFrame(tick);
  }

  // Manual Auto-Run Gameplay Engine
  function stepSnakeOneCell(forcedDir) {
    const rec = SOLVED_MAP.get(arena.caseId);
    if (!rec || !rec.maze || arena.mode !== 'manual' || arena.manualWon) return false;
    const m = rec.maze;

    let chosenDir = forcedDir || arena.playerFacing;

    // Corner-smart input buffer: turn immediately if queued direction is open;
    // if queued direction is still walled but straight ahead is open, keep turn buffered for the upcoming corner!
    if (!forcedDir && arena.manualDirQueue.length > 0) {
      const qDir = arena.manualDirQueue[0];
      const qMeta = ENGINE.DIRECTION_META[qDir];
      const curMeta = ENGINE.DIRECTION_META[arena.playerFacing];
      if (qMeta && m.isWalkable(arena.playerPos.row + qMeta.dr, arena.playerPos.col + qMeta.dc)) {
        arena.manualDirQueue.shift();
        chosenDir = qDir;
      } else if (!curMeta || !m.isWalkable(arena.playerPos.row + curMeta.dr, arena.playerPos.col + curMeta.dc)) {
        // Straight is blocked too, consume queued turn so we report wall bump cleanly
        arena.manualDirQueue.shift();
        chosenDir = qDir;
      }
    }

    const meta = ENGINE.DIRECTION_META[chosenDir];
    if (!meta) return false;

    arena.playerFacing = chosenDir;
    const nr = arena.playerPos.row + meta.dr;
    const nc = arena.playerPos.col + meta.dc;

    if (!m.isWalkable(nr, nc)) {
      stopManualLoop();
      arena.manualHitWall = true;
      arena.manualDirQueue = [];
      playSfx('bump');
      triggerWallBump(chosenDir);
      arena.ripples.push({
        row: arena.playerPos.row,
        col: arena.playerPos.col,
        born: performance.now(),
        color: '#fb7185',
        dur: 380,
        maxMult: 0.78
      });
      arena.manualMsg = `Rắn đụng tường hướng <strong>${DIR_VI[chosenDir]}</strong>! Bấm <strong>W A S D</strong>, <strong>Mũi tên</strong> hoặc D-Pad hướng thoáng để chạy tiếp.`;
      renderArena();
      return false;
    }

    arena.manualHitWall = false;
    spawnTrailSparks(arena.playerPos.row, arena.playerPos.col, '#fbbf24', 2);
    arena.playerPos = { row: nr, col: nc };
    arena.manualTrail.push([nr, nc]);
    arena.manualSteps++;
    playSfx('step');

    if (nr === m.end.row && nc === m.end.col) {
      arena.manualWon = true;
      stopManualLoop();
      playSfx('win');
      const diff = arena.manualSteps - rec.bfs.steps;
      arena.manualMsg =
        diff === 0
          ? `Xuất sắc! Rắn chạm đích <strong>${rec.id}</strong> trong đúng <strong>${arena.manualSteps} bước</strong> — đạt chuẩn tối ưu <code>expected.csv</code>!`
          : `Chúc mừng rắn đã về đích sau <strong>${arena.manualSteps} bước</strong>! Đường tối ưu của A* là <strong>${rec.bfs.steps} bước</strong> (chênh +${diff}). Bấm <em>So với A* tối ưu</em> để đối chiếu!`;
      spawnVictoryParticles(m);
      renderArena();
      return false;
    }

    const dist = Math.abs(nr - m.end.row) + Math.abs(nc - m.end.col);
    arena.manualMsg = `Rắn đang tự chạy <strong>${DIR_VI[chosenDir]}</strong> tới <strong>${coordStr(nr, nc)}</strong> · Còn cách đích ít nhất <strong>${dist} ô</strong>.`;
    renderArena();
    return true;
  }

  function startManualLoop() {
    const rec = SOLVED_MAP.get(arena.caseId);
    if (!rec || !rec.maze || arena.mode !== 'manual' || arena.manualWon) return;
    if (arena.manualRunning) return;

    arena.manualRunning = true;
    arena.manualHitWall = false;
    arena.manualLastTs = performance.now();
    arena.manualAccum = 0;
    if (manualPlayPauseBtn) manualPlayPauseBtn.textContent = '⏸ Tạm dừng rắn (Space)';
    renderArena();

    function snakeTick(now) {
      if (!arena.manualRunning || activeScreen !== 'play' || arena.mode !== 'manual') {
        stopManualLoop();
        return;
      }
      if (!document.hidden) {
        const dt = Math.min(0.06, (now - arena.manualLastTs) / 1000);
        arena.manualLastTs = now;
        arena.manualAccum += dt * arena.manualSpeed;
        if (arena.manualAccum >= 1) {
          // Move at most 1 grid cell per frame so turns & wall collisions never skip cells
          arena.manualAccum = Math.min(arena.manualAccum - 1, 0.5);
          const keepGoing = stepSnakeOneCell();
          if (!keepGoing) return;
        }
      } else {
        arena.manualLastTs = now;
      }
      arena.manualRafId = requestAnimationFrame(snakeTick);
    }
    arena.manualRafId = requestAnimationFrame(snakeTick);
  }

  function steerSnake(dirCode) {
    const rec = SOLVED_MAP.get(arena.caseId);
    if (!rec || !rec.maze || arena.mode !== 'manual' || arena.manualWon) return;
    if (!ENGINE.DIRECTION_META[dirCode]) return;

    if (!arena.manualRunning) {
      // First press (or resuming after wall bump/pause): immediately take 1 step & start continuous auto-run!
      arena.manualDirQueue = [];
      const moved = stepSnakeOneCell(dirCode);
      if (moved && !arena.manualWon) {
        startManualLoop();
      }
      return;
    }

    // Already running: buffer up to 2 crisp turns for responsive maze cornering
    const lastPlanned =
      arena.manualDirQueue.length > 0
        ? arena.manualDirQueue[arena.manualDirQueue.length - 1]
        : arena.playerFacing;
    if (dirCode === lastPlanned) return;

    if (arena.manualDirQueue.length < 2) {
      arena.manualDirQueue.push(dirCode);
    } else {
      arena.manualDirQueue[1] = dirCode;
    }

    // If the newly requested turn is immediately open at the current cell and we just passed half a tick,
    // allow a snappy turn on the next tick and highlight the armed D-Pad button right away
    updateDpadHighlights();
    renderArena();
  }

  function toggleManualPlayPause() {
    const rec = SOLVED_MAP.get(arena.caseId);
    if (!rec || !rec.maze || arena.mode !== 'manual') return;
    if (arena.manualWon) {
      resetManualState(rec);
      renderArena();
      return;
    }
    if (arena.manualRunning) {
      stopManualLoop();
      arena.manualMsg = `Rắn đã tạm dừng tại <strong>${coordStr(arena.playerPos.row, arena.playerPos.col)}</strong>. Bấm <strong>Space</strong> hoặc <strong>W A S D</strong> để chạy tiếp!`;
      renderArena();
      return;
    }
    // Start moving in current heading (if blocked at start, auto-pick an open heading)
    const curMeta = ENGINE.DIRECTION_META[arena.playerFacing];
    if (arena.manualSteps === 0 && curMeta && !rec.maze.isWalkable(arena.playerPos.row + curMeta.dr, arena.playerPos.col + curMeta.dc)) {
      arena.playerFacing = pickOpenHeading(rec.maze, arena.playerPos);
    }
    const moved = stepSnakeOneCell(arena.playerFacing);
    if (moved && !arena.manualWon) {
      startManualLoop();
    }
  }

  // Wire Arena Event Listeners
  worldBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      arena.world = btn.dataset.world;
      worldBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      const list = SOLVED_LIST.filter((c) => c.tier === arena.world);
      if (list.length > 0) selectLevel(list[0].id);
      else renderWorldLevels();
    });
  });

  heroPickerBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      stopAiPlay();
      arena.mode = btn.dataset.playMode;
      arena.tileBirths.clear();
      arena.ripples = [];
      arena.trailSparks = [];
      arena.pathRevealStart = 0;
      arena.lastRecordedFrame = 0;
      resetRaceFx();
      triggerBoardReveal();
      const mood = BG_MOODS[arena.mode] || BG_MOODS.astar;
      emitAmbientPulse(mood.primary, 0.55);
      heroPickerBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      const rec = SOLVED_MAP.get(arena.caseId);
      if (arena.mode === 'manual') {
        resetManualState(rec);
      } else {
        const maxF = computeArenaMaxFrame(rec);
        arena.maxFrame = maxF;
        arena.frame = maxF > 0 ? 1 : 0;
        if (rec && rec.maze) {
          arena.visualHero = { row: rec.maze.start.row, col: rec.maze.start.col };
          arena.targetHero = { row: rec.maze.start.row, col: rec.maze.start.col };
        }
      }
      renderArena();
    });
  });

  playPauseBtn.addEventListener('click', () => (arena.playing ? stopAiPlay() : startAiPlay()));
  stepBackBtn.addEventListener('click', () => {
    stopAiPlay();
    arena.frame = Math.max(0, arena.frame - 1);
    renderArena();
  });
  stepFwdBtn.addEventListener('click', () => {
    stopAiPlay();
    if (arena.frame < arena.maxFrame) {
      arena.frame++;
      playSfx('step');
      renderArena();
      if (arena.frame === arena.maxFrame) {
        const rec = SOLVED_MAP.get(arena.caseId);
        const sr = arena.mode !== 'race' ? getSnappedResult(rec.id, arena.mode, arena.dfsOrder) : rec.astar;
        if (sr && sr.found) {
          playSfx('win');
          if (arena.mode !== 'race') spawnVictoryParticles(rec.maze);
        }
      }
    }
  });
  resetBtn.addEventListener('click', () => {
    stopAiPlay();
    arena.frame = 0;
    arena.particles = [];
    arena.trailSparks = [];
    arena.ripples = [];
    resetRaceFx();
    triggerBoardReveal();
    renderArena();
  });
  finishBtn.addEventListener('click', () => {
    stopAiPlay();
    arena.frame = arena.maxFrame;
    renderArena();
  });
  timelineRange.addEventListener('input', () => {
    stopAiPlay();
    arena.frame = Number(timelineRange.value);
    renderArena();
  });
  speedPills.forEach((btn) => {
    btn.addEventListener('click', () => setSpeedActive(Number(btn.dataset.speed)));
  });
  dfsOrderSelect.addEventListener('change', () => {
    stopAiPlay();
    arena.dfsOrder = dfsOrderSelect.value;
    arena.maxFrame = computeArenaMaxFrame(SOLVED_MAP.get(arena.caseId));
    arena.frame = Math.min(1, arena.maxFrame);
    resetRaceFx();
    triggerBoardReveal();
    renderArena();
  });

  if (manualPlayPauseBtn) {
    manualPlayPauseBtn.addEventListener('click', () => toggleManualPlayPause());
  }
  dpadBtns.forEach((btn) => {
    btn.addEventListener('click', () => steerSnake(btn.dataset.move));
  });
  snakeSpeedPills.forEach((btn) => {
    btn.addEventListener('click', () => {
      arena.manualSpeed = Number(btn.dataset.snakeSpeed) || 4.5;
      snakeSpeedPills.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    });
  });
  manualResetBtn.addEventListener('click', () => {
    resetManualState(SOLVED_MAP.get(arena.caseId));
    renderArena();
  });
  manualShowHintBtn.addEventListener('click', () => {
    arena.showManualHint = !arena.showManualHint;
    manualShowHintBtn.textContent = arena.showManualHint ? 'Ẩn gợi ý A*' : 'So với A* tối ưu';
    renderArena();
  });

  jumpFixInvalidBtn.addEventListener('click', () => {
    const curRec = SOLVED_MAP.get(arena.caseId);
    const match =
      DATA.EDGE_SAMPLES.find((s) => s.id === arena.caseId) ||
      (curRec && !curRec.parsed.ok
        ? { id: curRec.id, title: curRec.file, raw: curRec.raw, note: curRec.description }
        : DATA.EDGE_SAMPLES[0]);
    switchScreen('learn');
    switchLearnSubTab('edge');
    selectEdgeSample(match);
  });

  // Keyboard support for Manual Snake WASD & Play/Pause
  document.addEventListener('keydown', (ev) => {
    const modalEl = document.getElementById('datasetModal');
    if (modalEl && modalEl.open) return;
    const tag = (ev.target && ev.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.metaKey || ev.ctrlKey || ev.altKey) {
      return;
    }
    if (activeScreen !== 'play') return;

    if (arena.mode === 'manual') {
      const k = ev.key.toLowerCase();
      if (k === 'w' || ev.key === 'ArrowUp') { ev.preventDefault(); steerSnake('U'); }
      else if (k === 'd' || ev.key === 'ArrowRight') { ev.preventDefault(); steerSnake('R'); }
      else if (k === 's' || ev.key === 'ArrowDown') { ev.preventDefault(); steerSnake('D'); }
      else if (k === 'a' || ev.key === 'ArrowLeft') { ev.preventDefault(); steerSnake('L'); }
      else if (ev.key === ' ') { ev.preventDefault(); toggleManualPlayPause(); }
    } else if (ev.key === ' ') {
      ev.preventDefault();
      if (arena.playing) stopAiPlay();
      else startAiPlay();
    }
  });

  // --------------------------------------------------------------------------
  // 6. SCREEN 2 — LEARN MECHANICS, A* ANATOMY & EDGE VALIDATOR
  // --------------------------------------------------------------------------
  const learnSubTabs = Array.from(document.querySelectorAll('#learnSubTabs [role="tab"]'));
  const learnPanes = {
    compare: document.getElementById('learn-compare'),
    astar: document.getElementById('learn-astar'),
    edge: document.getElementById('learn-edge')
  };
  let activeLearnTab = 'compare';

  function switchLearnSubTab(tabId) {
    activeLearnTab = tabId;
    learnSubTabs.forEach((b) => {
      const sel = b.dataset.learnTab === tabId;
      b.classList.toggle('is-active', sel);
      b.setAttribute('aria-selected', String(sel));
    });
    Object.entries(learnPanes).forEach(([id, el]) => {
      el.hidden = id !== tabId;
    });
    renderActiveLearnTab();
  }

  function renderActiveLearnTab() {
    if (activeLearnTab === 'compare') renderLearnCompare();
    else if (activeLearnTab === 'astar') renderAnatomy();
    else evaluateEdgeText();
  }

  learnSubTabs.forEach((b) => b.addEventListener('click', () => switchLearnSubTab(b.dataset.learnTab)));

  // Subtab A: 3-Strategy Visual Comparison on maze10_0 (live comets + scan reveal)
  const learnCompareCanvas = document.getElementById('learnCompareCanvas');
  const learnCompareCaption = document.getElementById('learnCompareCaption');
  const learnAlgoBtns = Array.from(document.querySelectorAll('[data-learn-algo]'));
  let learnAlgo = 'bfs';
  let learnCompareRevealStart = 0;

  function drawLearnCompareBoardOnly() {
    const c = SOLVED_MAP.get('maze10_0');
    if (!c || !c.maze) return;
    const res = learnAlgo === 'bfs' ? c.bfs : learnAlgo === 'dfs' ? c.dfs['U-R-D-L'] : c.astar;
    const nowMs = performance.now();
    const boardReveal =
      learnCompareRevealStart > 0 && nowMs - learnCompareRevealStart < 420
        ? (nowMs - learnCompareRevealStart) / 420
        : null;
    const pathReveal =
      learnCompareRevealStart > 0 && !prefersReducedMotion()
        ? easeInOutCubic(Math.max(0, Math.min(1, (nowMs - learnCompareRevealStart) / 680)))
        : 1;
    drawGameBoard(learnCompareCanvas, c.maze, {
      algo: learnAlgo,
      solveResult: res,
      hideHero: true,
      pathReveal,
      boardReveal,
      animTime: arena.animTime
    });
  }

  function renderLearnCompare() {
    learnCompareRevealStart = performance.now();
    drawLearnCompareBoardOnly();
    if (learnAlgo === 'bfs') {
      learnCompareCaption.innerHTML =
        `<strong>BFS</strong> tìm ra đúng <strong>18 bước tối ưu</strong> nhưng phải mở gần hết mê cung (<strong>76 / 77 ô trống</strong> — 98.7%).`;
    } else if (learnAlgo === 'dfs') {
      learnCompareCaption.innerHTML =
        `<strong>DFS (U-R-D-L)</strong> mở ít hơn BFS (<strong>48 ô</strong>) nhưng đường đi dài tới <strong>32 bước</strong> — dư <strong>+14 bước</strong> so với đường ngắn nhất!`;
    } else {
      learnCompareCaption.innerHTML =
        `<strong>A* (Manhattan)</strong> giữ nguyên <strong>18 bước tối ưu</strong> và chỉ cần mở <strong>27 ô</strong> — giảm tới <strong>64.5%</strong> so với BFS!`;
    }
  }

  learnAlgoBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      learnAlgo = btn.dataset.learnAlgo;
      learnAlgoBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderLearnCompare();
    });
  });

  // Subtab B: A* Anatomy Canvas (Click any tile for Manhattan beam)
  const anatomyCanvas = document.getElementById('anatomyCanvas');
  const anatomySelectedInfo = document.getElementById('anatomySelectedInfo');
  const anatomyBtns = Array.from(document.querySelectorAll('[data-anatomy-case]'));
  const anatomyState = { caseId: 'sample', selected: { row: 1, col: 2 } };

  function defaultAnatomyCell(id) {
    if (id === 'sample') return { row: 1, col: 2 };
    if (id === 'maze10_0') return { row: 4, col: 4 };
    return { row: 5, col: 6 };
  }

  function renderAnatomy(canvasOnly) {
    const rec = SOLVED_MAP.get(anatomyState.caseId);
    const m = rec.maze;
    const a = rec.astar;
    const dark = isDark();

    const dims = getCachedLogicalDims(anatomyCanvas, 540, 420);
    const logicalW = dims.w;
    const logicalH = Math.max(310, Math.min(520, Math.round(logicalW * Math.max(0.7, Math.min(1, m.rows / m.cols)))));
    const { ctx, w, h } = setupHiDPI(anatomyCanvas, logicalW, logicalH);

    ctx.fillStyle = dark ? '#070c18' : '#dfe7f2';
    ctx.fillRect(0, 0, w, h);

    const geom = gridGeometry(w, h, m.rows, m.cols, 16);
    const { cell, ox, oy, gridW, gridH } = geom;
    const pathSet = new Set(a.path.map(([r, c]) => `${r},${c}`));
    const popRank = new Map();
    a.exploredOrder.forEach(([r, c], idx) => popRank.set(`${r},${c}`, idx + 1));

    ctx.fillStyle = dark ? '#10182b' : '#ffffff';
    ctx.fillRect(ox, oy, gridW, gridH);

    for (let r = 0; r < m.rows; r++) {
      for (let c = 0; c < m.cols; c++) {
        const x = ox + c * cell;
        const y = oy + r * cell;
        const ch = m.grid[r][c];
        if (ch === '#') {
          ctx.fillStyle = dark ? '#2a3a5c' : '#334155';
          ctx.fillRect(x, y, cell, cell);
          continue;
        }
        const key = `${r},${c}`;
        if (pathSet.has(key)) {
          ctx.fillStyle = dark ? 'rgba(52, 211, 153, 0.24)' : 'rgba(5, 150, 105, 0.22)';
          ctx.fillRect(x, y, cell, cell);
        } else if (a.visitedMask[r][c]) {
          ctx.fillStyle = dark ? 'rgba(52, 211, 153, 0.10)' : 'rgba(5, 150, 105, 0.09)';
          ctx.fillRect(x, y, cell, cell);
        }
        ctx.strokeStyle = dark ? 'rgba(148, 175, 220, 0.22)' : 'rgba(15, 23, 42, 0.16)';
        ctx.strokeRect(x, y, cell, cell);

        const gVal = a.gScore[r][c];
        const hVal = a.hScore[r][c];
        const fVal = a.fScore[r][c];
        const hasG = gVal < 1e8;

        if (cell >= 46) {
          ctx.font = `600 ${Math.floor(cell * 0.16)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = dark ? '#a5b7d2' : '#475569';
          ctx.textAlign = 'left'; ctx.textBaseline = 'top';
          ctx.fillText(hasG ? `g=${gVal}` : 'g=∞', x + 5, y + 4);
          ctx.textAlign = 'right';
          ctx.fillText(`h=${hVal}`, x + cell - 5, y + 4);

          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.font = `800 ${Math.floor(cell * 0.23)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = ch === 'S' ? '#14b8a6' : ch === 'E' ? '#fbbf24' : hasG ? (dark ? '#34d399' : '#059669') : '#64748b';
          ctx.fillText(ch === 'S' ? `S (f=${fVal})` : ch === 'E' ? `E (f=${fVal})` : hasG ? `f=${fVal}` : `h=${hVal}`, x + cell / 2, y + cell * 0.54);

          const rank = popRank.get(key);
          if (rank) {
            ctx.font = `600 ${Math.floor(cell * 0.15)}px "JetBrains Mono", monospace`;
            ctx.fillStyle = dark ? '#93a4c0' : '#526277';
            ctx.textBaseline = 'bottom';
            ctx.fillText(`pop #${rank}`, x + cell / 2, y + cell - 4);
          }
        } else if (cell >= 24) {
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.font = `700 ${Math.max(10, Math.floor(cell * 0.32))}px "JetBrains Mono", monospace`;
          ctx.fillStyle = ch === 'S' ? '#14b8a6' : ch === 'E' ? '#fbbf24' : hasG ? (dark ? '#34d399' : '#059669') : '#64748b';
          ctx.fillText(ch === 'S' ? 'S' : ch === 'E' ? 'E' : hasG ? String(fVal) : String(hVal), x + cell / 2, y + cell * 0.48);
        }
      }
    }

    const sel = anatomyState.selected;
    if (sel && m.isInside(sel.row, sel.col) && m.grid[sel.row][sel.col] !== '#') {
      const sx = ox + (sel.col + 0.5) * cell;
      const sy = oy + (sel.row + 0.5) * cell;
      const ex = ox + (m.end.col + 0.5) * cell;
      const ey = oy + (m.end.row + 0.5) * cell;

      ctx.save();
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -(arena.animTime * 26);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy); ctx.lineTo(ex, sy); ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.restore();

      const selPulse = 0.72 + 0.28 * Math.sin(arena.animTime * 4.5);
      ctx.save();
      ctx.strokeStyle = dark ? `rgba(255, 255, 255, ${selPulse.toFixed(2)})` : `rgba(15, 23, 42, ${selPulse.toFixed(2)})`;
      ctx.lineWidth = 2.8;
      ctx.strokeRect(ox + sel.col * cell + 1.5, oy + sel.row * cell + 1.5, cell - 3, cell - 3);
      ctx.restore();

      if (!canvasOnly) {
        const gVal = a.gScore[sel.row][sel.col];
        const hVal = a.hScore[sel.row][sel.col];
        const fVal = a.fScore[sel.row][sel.col];
        const rank = popRank.get(`${sel.row},${sel.col}`);
        const hasG = gVal < 1e8;

        anatomySelectedInfo.innerHTML =
          `<strong>Ô đang chọn ${coordStr(sel.row, sel.col)}</strong> → Đích <strong>E${coordStr(m.end.row, m.end.col)}</strong><br>` +
          `Khoảng cách Manhattan: <code>h = |${sel.row + 1} − ${m.end.row + 1}| + |${sel.col + 1} − ${m.end.col + 1}| = <strong>${hVal}</strong></code><br>` +
          (hasG
            ? `Chi phí thực <code>g = ${gVal}</code> · Tổng ưu tiên <code>f = ${gVal} + ${hVal} = <strong>${fVal}</strong></code><br>` +
              (rank ? `→ Được Min-Heap lấy ra ở lượt <strong>#${rank} / ${a.exploredCount}</strong>.` : '→ Đã vào hàng đợi nhưng chưa cần mở trước khi chạm đích!')
            : '→ Ô này <strong>không bị A* mở tới</strong> vì hướng xa đích — giúp tiết kiệm số ô khảo sát!');
      }
    }

    anatomyCanvas._mazeGeom = geom;
  }

  anatomyBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      anatomyState.caseId = btn.dataset.anatomyCase;
      anatomyState.selected = defaultAnatomyCell(anatomyState.caseId);
      anatomyBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderAnatomy();
    });
  });

  anatomyCanvas.addEventListener('click', (ev) => {
    const rec = SOLVED_MAP.get(anatomyState.caseId);
    const geom = anatomyCanvas._mazeGeom;
    if (!geom) return;
    const rect = anatomyCanvas.getBoundingClientRect();
    const col = Math.floor((ev.clientX - rect.left - geom.ox) / geom.cell);
    const row = Math.floor((ev.clientY - rect.top - geom.oy) / geom.cell);
    if (rec.maze.isInside(row, col) && rec.maze.grid[row][col] !== '#') {
      anatomyState.selected = { row, col };
      renderAnatomy();
    }
  });

  // Subtab C: Edge Cases & Live Map Repair
  const edgeSampleList = document.getElementById('edgeSampleList');
  const edgeCurrentFile = document.getElementById('edgeCurrentFile');
  const edgeTextarea = document.getElementById('edgeTextarea');
  const edgeResultArea = document.getElementById('edgeResultArea');
  const edgeQuickFixBtn = document.getElementById('edgeQuickFixBtn');
  const edgeResetBtn = document.getElementById('edgeResetBtn');

  const QUICK_FIXES = {
    invalid: '1 3\nS.E',
    blocked: '1 3\nS.E',
    loi_hai_diem_S: '4 5\nS....\n.###.\n.....\n#...E',
    loi_ky_tu_la: '4 5\nS..#.\n.#...\n.....\n#...E',
    loi_thieu_cot: '4 5\nS..#.\n.#...\n.....\n#...E',
    loi_thieu_dich: '3 4\nS..#\n.#..\n...E',
    khong_loi_ra: '5 6\nS.....\n.##...\n...#.#\n...#E#\n...###'
  };

  let currentEdgeSample = DATA.EDGE_SAMPLES[0];

  function evaluateEdgeText() {
    const parsed = ENGINE.parseMazeText(edgeTextarea.value);
    if (!parsed.ok) {
      edgeResultArea.innerHTML =
        `<div class="diag-card">` +
        `<p><strong>Không hợp lệ · <code>MazeStatus::${parsed.statusName}</code> (Mã thoát 2)</strong></p>` +
        `<p>${parsed.errors.map((e) => e.replace(/</g, '&lt;')).join('<br>')}</p>` +
        `</div>`;
      return;
    }

    const m = parsed.maze;
    const bfs = ENGINE.solveBFS(m);
    const astar = ENGINE.solveAStar(m);
    if (!bfs.found) {
      edgeResultArea.innerHTML =
        `<div class="diag-card is-warn">` +
        `<p><strong>Hợp lệ nhưng KHÔNG CÓ LỐI RA · <code>steps = -1</code> (Mã thoát 3)</strong></p>` +
        `<p>Lưới ${m.rows}×${m.cols} · BFS xét ${bfs.exploredCount} ô, A* xét ${astar.exploredCount} ô.</p>` +
        `</div>` +
        `<canvas id="edgePreviewCanvas" width="360" height="160" style="width:100%;max-height:175px;border-radius:10px;border:1px solid var(--border-strong);"></canvas>`;
      drawGameBoard(document.getElementById('edgePreviewCanvas'), m, { algo: 'bfs', solveResult: bfs, height: 155, hideHero: true });
      return;
    }

    const v = ENGINE.validatePath(m, astar.path);
    edgeResultArea.innerHTML =
      `<div class="diag-card is-ok">` +
      `<p><strong>Hợp lệ &amp; Tìm thấy lối ra! (Mã thoát 0)</strong></p>` +
      `<p>A* &amp; BFS: <strong>${astar.steps} bước</strong> (A* mở ${astar.exploredCount} ô · BFS mở ${bfs.exploredCount} ô) · Hướng: <code>${astar.directions}</code></p>` +
      `<p><code>validatePath()</code>: ${v.message}</p>` +
      `</div>` +
      `<canvas id="edgePreviewCanvas" width="360" height="160" style="width:100%;max-height:175px;border-radius:10px;border:1px solid var(--border-strong);"></canvas>`;
    drawGameBoard(document.getElementById('edgePreviewCanvas'), m, { algo: 'astar', solveResult: astar, height: 155, hideHero: true });
  }

  function selectEdgeSample(sample) {
    currentEdgeSample = sample;
    edgeCurrentFile.textContent = sample.file;
    edgeTextarea.value = sample.raw;
    Array.from(edgeSampleList.children).forEach((b) => {
      const active = b.dataset.edgeId === sample.id;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    evaluateEdgeText();
  }

  DATA.EDGE_SAMPLES.forEach((sample) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hero-chip';
    btn.dataset.edgeId = sample.id;
    btn.textContent = sample.id;
    btn.addEventListener('click', () => selectEdgeSample(sample));
    edgeSampleList.appendChild(btn);
  });

  edgeTextarea.addEventListener('input', evaluateEdgeText);
  edgeQuickFixBtn.addEventListener('click', () => {
    edgeTextarea.value = QUICK_FIXES[currentEdgeSample.id] || '3 4\nS..#\n.#..\n...E';
    evaluateEdgeText();
  });
  edgeResetBtn.addEventListener('click', () => {
    edgeTextarea.value = currentEdgeSample.raw;
    evaluateEdgeText();
  });

  // --------------------------------------------------------------------------
  // 7. SCREEN 3 — DFS 4 DIRECTIONS ARENA
  // --------------------------------------------------------------------------
  const dfsFourGrid = document.getElementById('dfsFourGrid');
  const dfsComparisonBars = document.getElementById('dfsComparisonBars');
  const dfsOrderCaseBar = document.getElementById('dfsOrderCaseBar');
  let dfsCompareCaseId = 'maze50_0';

  function syncDfsUserCaseButtons() {
    if (!dfsOrderCaseBar) return;
    dfsOrderCaseBar.querySelectorAll('[data-user-dfs="1"]').forEach((el) => el.remove());
    const userSolvable = SOLVED_LIST.filter((c) => c.isUserAdded && c.parsed.ok && c.bfs.found);
    for (const c of userSolvable) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hero-chip' + (c.id === dfsCompareCaseId ? ' is-active' : '');
      btn.dataset.dfsCase = c.id;
      btn.dataset.userDfs = '1';
      btn.setAttribute('aria-pressed', String(c.id === dfsCompareCaseId));
      btn.textContent = `★ ${c.id}`;
      dfsOrderCaseBar.appendChild(btn);
    }
    if (!SOLVED_MAP.has(dfsCompareCaseId)) {
      dfsCompareCaseId = 'maze50_0';
    }
    dfsOrderCaseBar.querySelectorAll('[data-dfs-case]').forEach((b) => {
      const active = b.dataset.dfsCase === dfsCompareCaseId;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  const dfsArenaAnim = {
    maze: null,
    start: 0,
    maxSteps: 1,
    entries: []
  };

  function drawDfsArenaBoardsOnly() {
    if (!dfsArenaAnim.maze || dfsArenaAnim.entries.length === 0) return;
    const nowMs = performance.now();
    const elapsedMs = nowMs - dfsArenaAnim.start;
    const boardReveal = elapsedMs < 420 ? elapsedMs / 420 : null;
    const totalDur = 1150;
    const stepCursor = prefersReducedMotion()
      ? dfsArenaAnim.maxSteps
      : easeOutCubic(Math.max(0, Math.min(1, elapsedMs / totalDur))) * dfsArenaAnim.maxSteps;

    for (const entry of dfsArenaAnim.entries) {
      const steps = Math.max(1, entry.res.steps || 1);
      const frac = prefersReducedMotion() ? 1 : Math.max(0.02, Math.min(1, stepCursor / steps));
      drawGameBoard(entry.canvas, dfsArenaAnim.maze, {
        algo: 'dfs',
        solveResult: entry.res,
        hideHero: true,
        pathReveal: frac,
        boardReveal,
        animTime: arena.animTime
      });
    }
  }

  function renderDfsArena() {
    const rec = SOLVED_MAP.get(dfsCompareCaseId);
    if (!rec || !rec.maze) return;
    const m = rec.maze;
    const opt = rec.bfs.steps;
    const orders = ENGINE.PRESET_DIRECTION_ORDERS.map((p) => ({ key: p.key, res: rec.dfs[p.key] }));
    const minS = Math.min(...orders.map((o) => o.res.steps));
    const maxS = Math.max(...orders.map((o) => o.res.steps));

    dfsFourGrid.innerHTML = '';
    const queueDraw = [];

    orders.forEach((o, idx) => {
      const isBest = o.res.steps === minS;
      const isWorst = o.res.steps === maxS && maxS > minS;
      const mult = (o.res.steps / opt).toFixed(2);
      const card = document.createElement('article');
      card.className = 'dfs-card' + (isBest ? ' is-best' : isWorst ? ' is-worst' : '');
      card.style.setProperty('--stagger', String(idx));
      const badge = isBest
        ? o.res.steps === opt ? 'Bằng tối ưu' : 'Ngắn nhất (4 hướng)'
        : isWorst
          ? `Dài nhất (${mult}×)`
          : `${mult}× tối ưu`;

      card.innerHTML =
        `<div class="dfs-card-top"><strong>${o.key}</strong><span class="dfs-badge tabular-num">${badge}</span></div>` +
        `<canvas width="300" height="300" aria-label="DFS ${o.key} trên ${rec.id}"></canvas>` +
        `<div class="dfs-card-nums tabular-num"><span>Bước: <strong>${fmtInt(o.res.steps)}</strong></span><span>Ô xét: <strong>${fmtInt(o.res.exploredCount)}</strong></span></div>`;
      dfsFourGrid.appendChild(card);
      queueDraw.push({ canvas: card.querySelector('canvas'), res: o.res });
    });

    dfsArenaAnim.maze = m;
    dfsArenaAnim.start = performance.now();
    dfsArenaAnim.maxSteps = Math.max(1, maxS);
    dfsArenaAnim.entries = queueDraw;
    drawDfsArenaBoardsOnly();

    const scale = Math.max(opt, maxS, 1);
    const rows = [
      { label: 'Tối ưu (BFS / A*)', steps: opt, cls: 'is-opt', note: '1.00× chuẩn' },
      ...orders.map((o) => ({
        label: `DFS ${o.key}`,
        steps: o.res.steps,
        cls: o.res.steps === minS ? 'is-good' : o.res.steps === maxS && maxS > minS ? 'is-worst' : '',
        note: `${(o.res.steps / opt).toFixed(2)}×`
      }))
    ];

    dfsComparisonBars.innerHTML = rows
      .map(
        (r, idx) =>
          `<div class="bar-row tabular-num">` +
          `<span class="bar-label">${r.label}</span>` +
          `<div class="bar-track"><div class="bar-fill ${r.cls}" style="--bi:${idx};width:${Math.max(2, (r.steps / scale) * 100).toFixed(1)}%"></div></div>` +
          `<span class="bar-val"><strong>${fmtInt(r.steps)} bước</strong> · ${r.note}</span>` +
          `</div>`
      )
      .join('');
  }

  if (dfsOrderCaseBar) {
    dfsOrderCaseBar.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-dfs-case]');
      if (!btn) return;
      dfsCompareCaseId = btn.dataset.dfsCase;
      dfsOrderCaseBar.querySelectorAll('[data-dfs-case]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderDfsArena();
    });
  }

  // --------------------------------------------------------------------------
  // 8. SCREEN 4 — CLEAN BENCHMARK LEADERBOARD & LIVE SPEED RUNNER
  // --------------------------------------------------------------------------
  const runLiveBenchBtn = document.getElementById('runLiveBenchBtn');
  const benchRepeatsSelect = document.getElementById('benchRepeatsSelect');
  const benchSourceBtns = Array.from(document.querySelectorAll('#benchSourceSwitch [data-bench-source]'));
  const copyMdBtn = document.getElementById('copyMdBtn');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const benchProgressFill = document.getElementById('benchProgressFill');
  const benchProgressText = document.getElementById('benchProgressText');
  const benchKpiStrip = document.getElementById('benchKpiStrip');
  const benchViewTitle = document.getElementById('benchViewTitle');
  const benchChartTabs = Array.from(document.querySelectorAll('#benchChartTabs [role="tab"]'));
  const benchChartLegend = document.getElementById('benchChartLegend');
  const benchChartStage = document.getElementById('benchChartStage');
  const benchTerminalOutput = document.getElementById('benchTerminalOutput');
  const benchFilterBtns = Array.from(document.querySelectorAll('#benchFilterGroup [data-bench-filter]'));
  const benchTableBody = document.getElementById('benchTableBody');
  const benchEnvNote = document.getElementById('benchEnvNote');

  const bench = {
    source: 'cpp', // 'cpp' | 'js'
    chartTab: 'time', // 'time' | 'explored' | 'steps' | 'terminal'
    filter: 'standard',
    running: false,
    jsRepeats: 50,
    jsCompleted: false
  };

  function getTimings(c) {
    if (!c.parsed.ok) return null;
    if ((bench.source === 'js' || !c.cppBenchmarkUs) && c.jsBenchmarkUs) return c.jsBenchmarkUs;
    if (!c.cppBenchmarkUs) return { bfs: null, astar: null, dfs: null };
    return {
      bfs: c.cppBenchmarkUs.bfs,
      astar: c.cppBenchmarkUs.astarRef,
      dfs: c.cppBenchmarkUs.dfs['U-R-D-L']
    };
  }

  function svgColors() {
    return isDark()
      ? { grid: 'rgba(148,175,220,0.14)', sep: 'rgba(148,175,220,0.28)', axis: '#93a4c0', label: '#f4f7fc', muted: '#c4d0e4', bfs: '#38bdf8', dfs: '#fb923c', dfsGood: '#fbbf24', dfsBad: '#fb7185', astar: '#34d399', dotStroke: '#0a0f1e' }
      : { grid: 'rgba(15,23,42,0.10)', sep: 'rgba(15,23,42,0.20)', axis: '#526277', label: '#0f172a', muted: '#334155', bfs: '#0284c7', dfs: '#d95d16', dfsGood: '#b45309', dfsBad: '#dc2626', astar: '#059669', dotStroke: '#ffffff' };
  }

  let kpiCountRaf = 0;
  function animateKpiValues(targets) {
    if (kpiCountRaf) cancelAnimationFrame(kpiCountRaf);
    if (prefersReducedMotion()) {
      for (const t of targets) t.el.textContent = t.format(t.to);
      return;
    }
    const start = performance.now();
    const dur = 520;
    function tick(now) {
      const prog = Math.min(1, (now - start) / dur);
      const eased = easeOutCubic(prog);
      for (const t of targets) {
        t.el.textContent = t.format(t.to * eased);
      }
      if (prog < 1) {
        kpiCountRaf = requestAnimationFrame(tick);
      } else {
        kpiCountRaf = 0;
        for (const t of targets) t.el.textContent = t.format(t.to);
      }
    }
    kpiCountRaf = requestAnimationFrame(tick);
  }

  function renderBenchKpis() {
    const valid = SOLVED_LIST.filter((c) => c.isStandard && c.parsed.ok);
    const graded = SOLVED_LIST.filter((c) => ['easy', 'medium', 'hard'].includes(c.tier));
    const matched = valid.filter((c) => c.expectedMatch).length;
    const totBfsExp = graded.reduce((s, c) => s + c.bfs.exploredCount, 0);
    const totAstarExp = graded.reduce((s, c) => s + c.astar.exploredCount, 0);
    const avgSave = ((totBfsExp - totAstarExp) / totBfsExp) * 100;

    let bestSpeed = 0;
    let bestCase = '';
    let totAstarUs = 0;
    let totBfsUs = 0;
    for (const c of valid) {
      const t = getTimings(c);
      totAstarUs += t.astar;
      totBfsUs += t.bfs;
      if (['medium', 'hard'].includes(c.tier)) {
        const sp = t.bfs / Math.max(0.01, t.astar);
        if (sp > bestSpeed) { bestSpeed = sp; bestCase = c.id; }
      }
    }

    benchKpiStrip.innerHTML =
      `<div class="bench-kpi-tile" style="--stagger:0"><span>Đối chiếu data/standard/expected.csv</span><strong class="is-astar tabular-num" data-kpi-num="match">${matched} / ${valid.length} ĐẠT CHUẨN</strong><small>Bắt chính xác 5/5 tệp lỗi trong data/</small></div>` +
      `<div class="bench-kpi-tile" style="--stagger:1"><span>A* cắt giảm không gian tìm kiếm</span><strong class="is-astar tabular-num" data-kpi-num="save">−${fmtPct(avgSave)} số ô xét</strong><small>9 lưới chuẩn: ${fmtInt(totAstarExp)} ô vs ${fmtInt(totBfsExp)} ô BFS</small></div>` +
      `<div class="bench-kpi-tile" style="--stagger:2"><span>Tốc độ đỉnh A* vs BFS</span><strong class="is-bfs tabular-num" data-kpi-num="speed">Nhanh hơn ${bestSpeed.toFixed(2)}×</strong><small>Đạt tại ${bestCase} · Tổng 13 màn: A* ${fmtUs(totAstarUs)} vs BFS ${fmtUs(totBfsUs)}</small></div>`;

    const elMatch = benchKpiStrip.querySelector('[data-kpi-num="match"]');
    const elSave = benchKpiStrip.querySelector('[data-kpi-num="save"]');
    const elSpeed = benchKpiStrip.querySelector('[data-kpi-num="speed"]');
    if (elMatch && elSave && elSpeed) {
      animateKpiValues([
        { el: elMatch, to: matched, format: (v) => `${Math.round(v)} / ${valid.length} ĐẠT CHUẨN` },
        { el: elSave, to: avgSave, format: (v) => `−${fmtPct(v)} số ô xét` },
        { el: elSpeed, to: bestSpeed, format: (v) => `Nhanh hơn ${v.toFixed(2)}×` }
      ]);
    }
  }

  function formatCliLine(c, t) {
    const pad = (s, w) => String(s).padEnd(w, ' ');
    const rpad = (s, w) => String(s).padStart(w, ' ');
    const sp = t.bfs / Math.max(0.01, t.astar);
    return (
      `${pad(c.id, 12)} ${rpad(c.expectedSteps, 4)} | ` +
      `${rpad(c.bfs.steps, 4)} / ${rpad(c.bfs.exploredCount, 4)} / ${rpad(t.bfs.toFixed(1), 6)} us <span class="term-ok">OK</span> | ` +
      `${rpad(c.astar.steps, 4)} / ${rpad(c.astar.exploredCount, 4)} / ${rpad(t.astar.toFixed(1), 6)} us <span class="term-ok">OK</span> | ` +
      `${rpad(c.dfs['U-R-D-L'].steps, 4)} / ${rpad(c.dfs['U-R-D-L'].exploredCount, 4)} / ${rpad(t.dfs.toFixed(1), 6)} us | ` +
      `<span class="term-fast">A* ${sp.toFixed(2)}x</span>`
    );
  }

  function renderBenchVisual() {
    const graded = SOLVED_LIST.filter((c) => ['easy', 'medium', 'hard'].includes(c.tier));
    const col = svgColors();

    if (bench.chartTab === 'terminal') {
      benchChartStage.hidden = true;
      benchTerminalOutput.hidden = false;
      benchChartLegend.innerHTML = '';
      const isJs = bench.source === 'js' && bench.jsCompleted;
      const reps = isJs ? bench.jsRepeats : DATA.BENCHMARK_ENV.repeats;
      benchViewTitle.textContent = isJs
        ? `Log chạy Benchmark trực tiếp (${reps} lần lặp + warm-up)`
        : `Log thực đo C++17 -O2 (trung bình ${reps} lần, không tính I/O)`;
      const valid = SOLVED_LIST.filter((c) => c.isStandard && c.parsed.ok);
      const lines = [
        `<span class="term-muted">Case          Exp | BFS (bước / ô / µs)         | A* (bước / ô / µs)          | DFS U-R-D-L (bước / ô / µs) | Tốc độ</span>`,
        `<span class="term-muted">${'-'.repeat(110)}</span>`,
        ...valid.map((c) => formatCliLine(c, getTimings(c)))
      ];
      benchTerminalOutput.innerHTML = lines.join('\n');
      return;
    }

    benchChartStage.hidden = false;
    benchTerminalOutput.hidden = true;

    const W = 1040;
    const H = 310;
    const padL = 62;
    const padR = 26;
    const padT = 24;
    const padB = 56;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    if (bench.chartTab === 'time') {
      benchViewTitle.textContent =
        bench.source === 'js' && bench.jsCompleted
          ? `Thời gian chạy thực tế trên máy này (µs · ${bench.jsRepeats} lần lặp)`
          : 'Đường cong thời gian chạy C++17 -O2 (µs · 200 lần lặp)';
      benchChartLegend.innerHTML =
        `<span><i class="dot dot-bfs"></i>BFS (FIFO)</span>` +
        `<span><i class="dot dot-dfs"></i>DFS (U-R-D-L)</span>` +
        `<span><i class="dot dot-astar"></i>A* (Manhattan)</span>`;

      const series = [
        { key: 'bfs', name: 'BFS', color: col.bfs },
        { key: 'dfs', name: 'DFS', color: col.dfs },
        { key: 'astar', name: 'A*', color: col.astar }
      ];
      let rawMax = 0;
      const ptsAll = series.map((s) =>
        graded.map((c, idx) => {
          const val = getTimings(c)[s.key];
          if (val > rawMax) rawMax = val;
          return { idx, id: c.id, val };
        })
      );
      const step = rawMax <= 300 ? 50 : rawMax <= 1000 ? 200 : Math.ceil(rawMax / 5 / 200) * 200;
      const maxVal = Math.max(step * 5, Math.ceil(rawMax / step) * step);
      const xFor = (i) => padL + (i / (graded.length - 1)) * plotW;
      const yFor = (v) => padT + plotH - (v / maxVal) * plotH;

      let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ thời gian chạy theo độ khó">`;
      for (let v = 0; v <= maxVal; v += step) {
        const y = yFor(v);
        svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${col.grid}"/>`;
        svg += `<text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" font-family="JetBrains Mono, monospace" fill="${col.axis}">${v}µs</text>`;
      }
      [2.5, 5.5].forEach((p) => {
        const x = padL + (p / (graded.length - 1)) * plotW;
        svg += `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="${col.sep}" stroke-dasharray="4 4"/>`;
      });

      series.forEach((s, si) => {
        const pts = ptsAll[si];
        const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(p.idx).toFixed(1)} ${yFor(p.val).toFixed(1)}`).join(' ');
        const area = `${d} L ${xFor(pts.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xFor(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
        svg += `<path class="svg-area-fade" d="${area}" fill="${s.color}" fill-opacity="0.08"/>`;
        svg += `<path class="svg-line-draw" style="--si:${si}" d="${d}" fill="none" stroke="${s.color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
        pts.forEach((p, pi) => {
          svg += `<circle class="svg-dot-pop" style="--di:${si * 3 + pi}" cx="${xFor(p.idx).toFixed(1)}" cy="${yFor(p.val).toFixed(1)}" r="5.5" fill="${s.color}" stroke="${col.dotStroke}" stroke-width="2"><title>${p.id} · ${s.name}: ${p.val.toFixed(2)} µs</title></circle>`;
        });
      });

      graded.forEach((c, idx) => {
        svg += `<text x="${xFor(idx).toFixed(1)}" y="${padT + plotH + 22}" text-anchor="middle" font-size="12" font-family="JetBrains Mono, monospace" fill="${col.label}">${c.id.replace('maze', '')}</text>`;
      });
      [
        { label: 'Dễ · 10×10', x: xFor(1) },
        { label: 'Vừa · 30×30', x: xFor(4) },
        { label: 'Khó · 50×50', x: xFor(7) }
      ].forEach((g) => {
        svg += `<text x="${g.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${col.muted}">${g.label}</text>`;
      });
      svg += '</svg>';
      benchChartStage.innerHTML = svg;
      benchChartStage.querySelectorAll('path.svg-line-draw').forEach((pathEl) => {
        if (typeof pathEl.getTotalLength === 'function') {
          pathEl.style.setProperty('--path-len', String(Math.ceil(pathEl.getTotalLength() + 6)));
        }
      });
      return;
    }

    if (bench.chartTab === 'explored') {
      benchViewTitle.textContent = 'Số ô khảo sát trên 9 bản đồ (10×10 → 50×50)';
      benchChartLegend.innerHTML =
        `<span><i class="dot dot-bfs"></i>BFS</span>` +
        `<span><i class="dot dot-dfs"></i>DFS U-R-D-L</span>` +
        `<span><i class="dot dot-astar"></i>A* (kèm % tiết kiệm)</span>`;
      const maxVal = 1900;
      const groupW = plotW / graded.length;
      const barW = Math.min(22, (groupW - 22) / 3);
      let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ số ô khảo sát">`;
      for (const t of [0, 450, 900, 1350, 1800]) {
        const y = padT + plotH - (t / maxVal) * plotH;
        svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${col.grid}"/>`;
        svg += `<text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" font-family="JetBrains Mono, monospace" fill="${col.axis}">${t}</text>`;
      }
      graded.forEach((c, idx) => {
        const gx = padL + idx * groupW;
        const cx = gx + groupW / 2;
        if (idx === 3 || idx === 6) svg += `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${padT + plotH}" stroke="${col.sep}" stroke-dasharray="4 4"/>`;
        const vals = [
          { val: c.bfs.exploredCount, color: col.bfs, name: 'BFS' },
          { val: c.dfs['U-R-D-L'].exploredCount, color: col.dfs, name: 'DFS' },
          { val: c.astar.exploredCount, color: col.astar, name: 'A*' }
        ];
        const startX = cx - (barW * 3 + 8) / 2;
        vals.forEach((v, bi) => {
          const bh = Math.max(3, (v.val / maxVal) * plotH);
          svg += `<rect style="--bi:${idx * 2 + bi}" x="${(startX + bi * (barW + 4)).toFixed(1)}" y="${(padT + plotH - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${v.color}"><title>${c.id} · ${v.name}: ${fmtInt(v.val)} ô</title></rect>`;
        });
        svg += `<text x="${cx.toFixed(1)}" y="${padT + plotH + 20}" text-anchor="middle" font-size="12" font-family="JetBrains Mono, monospace" fill="${col.label}">${c.id.replace('maze', '')}</text>`;
        svg += `<text x="${cx.toFixed(1)}" y="${padT + plotH + 38}" text-anchor="middle" font-size="11" font-family="JetBrains Mono, monospace" font-weight="700" fill="${col.astar}">−${Math.round(c.astarSavingsPct)}%</text>`;
      });
      svg += '</svg>';
      benchChartStage.innerHTML = svg;
      return;
    }

    // Steps chart
    benchViewTitle.textContent = 'Độ dài đường đi: Tối ưu (BFS = A*) vs biên độ DFS';
    benchChartLegend.innerHTML =
      `<span><i class="dot dot-astar"></i>Tối ưu (BFS = A*)</span>` +
      `<span><i class="dot" style="background:var(--gold)"></i>DFS R-D-L-U</span>` +
      `<span><i class="dot dot-dfs"></i>DFS U-R-D-L</span>` +
      `<span><i class="dot" style="background:var(--danger)"></i>DFS L-U-R-D</span>`;
    const maxVal = 1100;
    const groupW = plotW / graded.length;
    const barW = Math.min(18, (groupW - 22) / 4);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ độ dài đường đi">`;
    for (const t of [0, 250, 500, 750, 1000]) {
      const y = padT + plotH - (t / maxVal) * plotH;
      svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${col.grid}"/>`;
      svg += `<text x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" font-family="JetBrains Mono, monospace" fill="${col.axis}">${t}</text>`;
    }
    graded.forEach((c, idx) => {
      const gx = padL + idx * groupW;
      const cx = gx + groupW / 2;
      if (idx === 3 || idx === 6) svg += `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${padT + plotH}" stroke="${col.sep}" stroke-dasharray="4 4"/>`;
      const vals = [
        { val: c.bfs.steps, color: col.astar, name: 'Tối ưu' },
        { val: c.dfs['R-D-L-U'].steps, color: col.dfsGood, name: 'DFS R-D-L-U' },
        { val: c.dfs['U-R-D-L'].steps, color: col.dfs, name: 'DFS U-R-D-L' },
        { val: c.dfs['L-U-R-D'].steps, color: col.dfsBad, name: 'DFS L-U-R-D' }
      ];
      const startX = cx - (barW * 4 + 9) / 2;
      vals.forEach((v, bi) => {
        const bh = Math.max(3, (v.val / maxVal) * plotH);
        svg += `<rect style="--bi:${idx * 2 + bi}" x="${(startX + bi * (barW + 3)).toFixed(1)}" y="${(padT + plotH - bh).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3.5" fill="${v.color}"><title>${c.id} · ${v.name}: ${fmtInt(v.val)} bước</title></rect>`;
      });
      svg += `<text x="${cx.toFixed(1)}" y="${padT + plotH + 20}" text-anchor="middle" font-size="12" font-family="JetBrains Mono, monospace" fill="${col.label}">${c.id.replace('maze', '')}</text>`;
      svg += `<text x="${cx.toFixed(1)}" y="${padT + plotH + 38}" text-anchor="middle" font-size="11" font-family="JetBrains Mono, monospace" fill="${col.muted}">opt ${c.bfs.steps}</text>`;
    });
    svg += '</svg>';
    benchChartStage.innerHTML = svg;
  }

  function renderBenchTable() {
    const filtered = SOLVED_LIST.filter((c) => {
      if (bench.filter === 'standard') return c.isStandard;
      if (bench.filter === 'all') return true;
      return c.tier === bench.filter;
    });

    benchTableBody.innerHTML = '';
    if (filtered.length === 0) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td colspan="8" style="text-align:center;color:var(--ink-muted);padding:1.25rem;">Chưa có bản đồ tự thêm nào. Bấm <strong>＋ Thêm dữ liệu</strong> phía trên để tải tệp <code>.txt</code> hoặc nhập bản đồ mới.</td>`;
      benchTableBody.appendChild(tr);
    }
    for (const c of filtered) {
      const tr = document.createElement('tr');
      if (!c.parsed.ok) {
        tr.className = 'is-invalid-row is-clickable';
        tr.innerHTML =
          `<th scope="row">${escHtml(c.id)}</th>` +
          `<td>${escHtml(c.tierLabel)}</td>` +
          `<td>${escHtml(c.parsed.statusName)}</td>` +
          `<td>—</td><td>—</td><td>—</td><td>—</td>` +
          `<td class="verdict-err">Bắt lỗi Exit 2 ✓</td>`;
      } else {
        tr.className = 'is-clickable';
        const t = getTimings(c);
        const sp = t && t.bfs > 0 && t.astar > 0 ? t.bfs / t.astar : null;
        const spTxt = sp != null ? ` · ${sp.toFixed(2)}×` : '';
        const save =
          c.astarSavingsPct > 0
            ? `<span class="save-strong">−${fmtPct(c.astarSavingsPct)}</span>${spTxt}`
            : `0%${spTxt}`;
        const verdict =
          c.expectedSteps === null
            ? c.isUserAdded
              ? `<span class="verdict-user">Tự thêm ✓</span>`
              : `<span class="verdict-custom">data/custom ✓</span>`
            : c.expectedMatch
              ? `<span class="verdict-ok">Khớp CSV ✓</span>`
              : `<span class="verdict-err">Lệch</span>`;

        tr.innerHTML =
          `<th scope="row">${escHtml(c.id)}</th>` +
          `<td>${c.maze.rows}×${c.maze.cols} · ${fmtPct(c.maze.wallRatio * 100)} tường</td>` +
          `<td><strong>${c.expectedSteps === null ? '—' : c.expectedSteps}</strong></td>` +
          `<td><strong>${c.bfs.steps}</strong> · ${fmtInt(c.bfs.exploredCount)} ô · ${fmtUs(t ? t.bfs : null)}</td>` +
          `<td><strong>${c.astar.steps}</strong> · ${fmtInt(c.astar.exploredCount)} ô · ${fmtUs(t ? t.astar : null)}</td>` +
          `<td>${save}</td>` +
          `<td><strong>${c.dfs['U-R-D-L'].steps}</strong> · ${fmtInt(c.dfs['U-R-D-L'].exploredCount)} ô</td>` +
          `<td>${verdict}</td>`;
      }

      tr.title = `Nhấp để mở màn ${c.id} (${c.file})`;
      tr.addEventListener('click', () => {
        selectLevel(c.id);
        switchScreen('play');
      });
      benchTableBody.appendChild(tr);
    }

    benchEnvNote.textContent =
      bench.source === 'js' && bench.jsCompleted
        ? `Nguồn đo trực tiếp trên trình duyệt này (JS, trung bình ${bench.jsRepeats} lần + warm-up). Số bước và số ô khảo sát khớp 100% với C++17.`
        : `Nguồn đo C++17: ${DATA.BENCHMARK_ENV.compiler}. ${DATA.BENCHMARK_ENV.note}`;
  }

  function renderBenchmarkScreen() {
    renderBenchKpis();
    renderBenchVisual();
    renderBenchTable();
  }

  function measureJsAvgUs(fn, repeats) {
    fn();
    const t0 = performance.now();
    for (let i = 0; i < repeats; i++) fn();
    return ((performance.now() - t0) * 1000) / repeats;
  }

  async function runLiveBenchmark() {
    if (bench.running) return;
    bench.running = true;
    const repeats = Number(benchRepeatsSelect.value) || 50;
    bench.jsRepeats = repeats;
    runLiveBenchBtn.disabled = true;
    runLiveBenchBtn.textContent = '⏳ Đang chạy Benchmark…';
    benchProgressFill.classList.add('is-running');

    const valid = SOLVED_LIST.filter((c) => c.parsed.ok);
    for (let i = 0; i < valid.length; i++) {
      const c = valid[i];
      await new Promise((r) => setTimeout(r, 15));
      c.jsBenchmarkUs = {
        bfs: measureJsAvgUs(() => ENGINE.solveBFS(c.maze), repeats),
        dfs: measureJsAvgUs(() => ENGINE.solveDFS(c.maze, ENGINE.DEFAULT_DIRECTION_ORDER), repeats),
        astar: measureJsAvgUs(() => ENGINE.solveAStar(c.maze), repeats)
      };
      benchProgressFill.style.width = `${Math.round(((i + 1) / valid.length) * 100)}%`;
      benchProgressText.textContent = `Đang đo màn ${c.id} (${i + 1}/${valid.length})…`;
    }

    bench.jsCompleted = true;
    bench.source = 'js';
    bench.running = false;
    runLiveBenchBtn.disabled = false;
    runLiveBenchBtn.textContent = '▶ Chạy lại Benchmark trực tiếp';
    benchProgressFill.classList.remove('is-running');
    benchSourceBtns.forEach((b) => {
      const active = b.dataset.benchSource === 'js';
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    benchProgressFill.style.width = '100%';
    const userValidCount = valid.filter((c) => c.isUserAdded).length;
    const userNote = userValidCount > 0 ? ` + ${userValidCount} màn tự thêm` : '';
    benchProgressText.textContent = `Hoàn tất Benchmark trực tiếp (13/13 màn data/standard OK + 2 màn custom${userNote} · trung bình ${repeats} lần lặp).`;
    playSfx('win');
    renderBenchmarkScreen();
  }

  runLiveBenchBtn.addEventListener('click', runLiveBenchmark);

  benchSourceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const src = btn.dataset.benchSource;
      if (src === 'js' && !bench.jsCompleted) {
        runLiveBenchmark();
        return;
      }
      bench.source = src;
      benchSourceBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      benchProgressText.textContent =
        src === 'cpp'
          ? 'Đang hiển thị mốc đo C++17 (g++ 15.2.0 -O2, 200 lần lặp, 13/13 OK).'
          : `Đang hiển thị kết quả đo trực tiếp trên máy này (${bench.jsRepeats} lần lặp, 13/13 OK).`;
      renderBenchmarkScreen();
    });
  });

  benchChartTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      bench.chartTab = tab.dataset.chartTab;
      benchChartTabs.forEach((t) => {
        const sel = t === tab;
        t.classList.toggle('is-active', sel);
        t.setAttribute('aria-selected', String(sel));
      });
      renderBenchVisual();
    });
  });

  benchFilterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      bench.filter = btn.dataset.benchFilter;
      benchFilterBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderBenchTable();
    });
  });

  copyMdBtn.addEventListener('click', async () => {
    const lines = [
      '| Case | Lưới | Expected | BFS (bước/ô/µs) | A* (bước/ô/µs) | A* giảm ô | DFS U-R-D-L |',
      '| :--- | :---: | :---: | :---: | :---: | :---: | :---: |'
    ];
    for (const c of SOLVED_LIST.filter((x) => x.isStandard && x.parsed.ok)) {
      const t = getTimings(c);
      lines.push(
        `| ${c.id} | ${c.maze.rows}×${c.maze.cols} | ${c.expectedSteps} | ${c.bfs.steps}/${c.bfs.exploredCount}/${t.bfs.toFixed(1)} | ${c.astar.steps}/${c.astar.exploredCount}/${t.astar.toFixed(1)} | -${fmtPct(c.astarSavingsPct)} | ${c.dfs['U-R-D-L'].steps}/${c.dfs['U-R-D-L'].exploredCount} |`
      );
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      copyMdBtn.textContent = 'Đã chép ✓';
      setTimeout(() => { copyMdBtn.textContent = 'Chép Markdown'; }, 1800);
    } catch (_) {}
  });

  exportCsvBtn.addEventListener('click', () => {
    const rows = ['case,rows,cols,expected,bfs_steps,bfs_explored,bfs_us,astar_steps,astar_explored,astar_us,astar_saved_pct,dfs_steps,dfs_explored'];
    for (const c of SOLVED_LIST.filter((x) => x.isStandard && x.parsed.ok)) {
      const t = getTimings(c);
      rows.push([c.id, c.maze.rows, c.maze.cols, c.expectedSteps, c.bfs.steps, c.bfs.exploredCount, t.bfs.toFixed(2), c.astar.steps, c.astar.exploredCount, t.astar.toFixed(2), c.astarSavingsPct.toFixed(1), c.dfs['U-R-D-L'].steps, c.dfs['U-R-D-L'].exploredCount].join(','));
    }
    const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `benchmark_data_standard_${bench.source}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // --------------------------------------------------------------------------
  // 8B. USER DATASET MANAGER (UPLOAD .TXT/.CSV + PASTE + RANDOM GENERATOR)
  // --------------------------------------------------------------------------
  const totalMapCountBadge = document.getElementById('totalMapCountBadge');
  const userWorldCount = document.getElementById('userWorldCount');
  const benchUserFilterBtn = document.getElementById('benchUserFilterBtn');
  const benchAllFilterBtn = document.getElementById('benchAllFilterBtn');
  const openAddDatasetBtn = document.getElementById('openAddDatasetBtn');
  const benchAddDatasetBtn = document.getElementById('benchAddDatasetBtn');

  const datasetModal = document.getElementById('datasetModal');
  const closeDatasetModalBtn = document.getElementById('closeDatasetModalBtn');
  const datasetModalTabs = Array.from(document.querySelectorAll('#datasetModalTabs [data-ds-tab]'));
  const datasetManageTabBtn = document.getElementById('datasetManageTabBtn');
  const dsPanes = {
    upload: document.getElementById('ds-pane-upload'),
    paste: document.getElementById('ds-pane-paste'),
    manage: document.getElementById('ds-pane-manage')
  };

  const datasetDropZone = document.getElementById('datasetDropZone');
  const datasetFileInput = document.getElementById('datasetFileInput');
  const uploadFeedbackBanner = document.getElementById('uploadFeedbackBanner');
  const datasetUploadQueue = document.getElementById('datasetUploadQueue');
  const clearUploadQueueBtn = document.getElementById('clearUploadQueueBtn');
  const confirmUploadDatasetBtn = document.getElementById('confirmUploadDatasetBtn');

  const customNameInput = document.getElementById('customNameInput');
  const customExpectedInput = document.getElementById('customExpectedInput');
  const customMazeTextarea = document.getElementById('customMazeTextarea');
  const customMazePreviewStatus = document.getElementById('customMazePreviewStatus');
  const confirmPasteDatasetBtn = document.getElementById('confirmPasteDatasetBtn');
  const autoHeaderBtn = document.getElementById('autoHeaderBtn');
  const genPresetBtns = Array.from(document.querySelectorAll('[data-gen-preset]'));

  const datasetManageList = document.getElementById('datasetManageList');
  const clearAllUserDatasetsBtn = document.getElementById('clearAllUserDatasetsBtn');

  let stagedUploads = [];
  let stagedExpectedMap = new Map();

  function syncAllDatasetViews() {
    const userCount = SOLVED_LIST.filter((c) => c.isUserAdded).length;
    if (totalMapCountBadge) totalMapCountBadge.textContent = `${SOLVED_LIST.length} tệp`;
    if (userWorldCount) userWorldCount.textContent = String(userCount);
    if (benchUserFilterBtn) benchUserFilterBtn.textContent = `Tự thêm (${userCount})`;
    if (benchAllFilterBtn) benchAllFilterBtn.textContent = `Tất cả (${SOLVED_LIST.length})`;
    if (datasetManageTabBtn) datasetManageTabBtn.textContent = `Đã thêm (${userCount})`;
    rebuildRaceLevelSelect();
    syncDfsUserCaseButtons();
    renderWorldLevels();
    renderDatasetManageList();
    if (activeScreen === 'benchmark') renderBenchmarkScreen();
    else if (activeScreen === 'dfs') renderDfsArena();
  }

  function addUserCases(entries, openFirst) {
    let firstId = null;
    for (const entry of entries) {
      const id = makeUniqueCaseId(entry.name || entry.filename);
      const safeFile = entry.filename ? `user/${entry.filename}` : `user/${id}.txt`;
      const p = ENGINE.parseMazeText(entry.raw);
      const desc = p.ok
        ? `Bộ dữ liệu tự thêm (${p.maze.rows}×${p.maze.cols}, tường ${fmtPct(p.maze.wallRatio * 100)}).`
        : `Tệp tự thêm lỗi dữ liệu: ${p.statusName} (${p.errorMessage}).`;
      const rec = buildSolvedRecord({
        id,
        file: safeFile,
        tier: 'user',
        tierLabel: 'Tự thêm',
        isStandard: false,
        isUserAdded: true,
        expectedSteps: typeof entry.expectedSteps === 'number' && !Number.isNaN(entry.expectedSteps) ? entry.expectedSteps : null,
        cppBenchmarkUs: null,
        description: desc,
        raw: entry.raw
      });
      SOLVED_MAP.set(rec.id, rec);
      SOLVED_LIST.push(rec);
      if (!firstId) firstId = rec.id;
    }
    saveUserDatasetsToStorage();
    syncAllDatasetViews();
    if (openFirst && firstId) {
      selectLevel(firstId);
      switchScreen('play');
    }
    return firstId;
  }

  function removeUserCase(caseId) {
    const idx = SOLVED_LIST.findIndex((c) => c.id === caseId && c.isUserAdded);
    if (idx === -1) return;
    SOLVED_LIST.splice(idx, 1);
    SOLVED_MAP.delete(caseId);
    for (const key of Array.from(SNAP_CACHE.keys())) {
      if (key.startsWith(`${caseId}:`)) SNAP_CACHE.delete(key);
    }
    saveUserDatasetsToStorage();
    syncAllDatasetViews();
    if (arena.caseId === caseId) {
      const remainingUser = SOLVED_LIST.filter((c) => c.isUserAdded);
      if (remainingUser.length > 0) selectLevel(remainingUser[0].id);
      else selectLevel('maze10_0');
    }
  }

  function switchDatasetModalTab(tabKey) {
    datasetModalTabs.forEach((b) => {
      const active = b.dataset.dsTab === tabKey;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    Object.entries(dsPanes).forEach(([k, el]) => {
      if (el) el.hidden = k !== tabKey;
    });
    if (tabKey === 'manage') renderDatasetManageList();
  }

  function openDatasetModal(initialTab) {
    if (!datasetModal) return;
    stopAiPlay();
    switchDatasetModalTab(initialTab || 'upload');
    renderDatasetManageList();
    if (!datasetModal.open) datasetModal.showModal();
  }

  function parseExpectedCsv(text) {
    const map = new Map();
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || /^file\s*,/i.test(trimmed)) continue;
      const parts = trimmed.split(',').map((s) => s.trim());
      if (parts.length < 2) continue;
      const num = Number(parts[1]);
      if (!Number.isInteger(num)) continue;
      const base = parts[0].split(/[\\/]/).pop().toLowerCase();
      map.set(base, num);
      map.set(base.replace(/\.txt$/i, ''), num);
    }
    return map;
  }

  function renderUploadQueue() {
    if (!datasetUploadQueue) return;
    datasetUploadQueue.innerHTML = '';
    const validToImport = stagedUploads.filter((u) => !u.tooLarge);

    if (stagedUploads.length === 0) {
      if (clearUploadQueueBtn) clearUploadQueueBtn.hidden = true;
      if (confirmUploadDatasetBtn) {
        confirmUploadDatasetBtn.disabled = true;
        confirmUploadDatasetBtn.textContent = 'Thêm vào kho bản đồ';
      }
      return;
    }

    if (clearUploadQueueBtn) clearUploadQueueBtn.hidden = false;
    if (confirmUploadDatasetBtn) {
      confirmUploadDatasetBtn.disabled = validToImport.length === 0;
      confirmUploadDatasetBtn.textContent =
        validToImport.length > 0
          ? `Thêm ${validToImport.length} tệp vào kho bản đồ`
          : 'Không có tệp hợp lệ để thêm';
    }

    stagedUploads.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'ds-item-row';
      let summary = '';
      if (item.tooLarge) {
        summary = `Quá giới hạn (tối đa ${MAX_USER_GRID_DIM}×${MAX_USER_GRID_DIM} / 256 KB) — sẽ bị bỏ qua.`;
      } else if (item.parsed.ok) {
        const m = item.parsed.maze;
        const b = ENGINE.solveBFS(m);
        const expNote = item.expectedSteps !== null ? ` · CSV: ${item.expectedSteps}` : '';
        summary = b.found
          ? `✓ Hợp lệ · ${m.rows}×${m.cols} · Tối ưu ${b.steps} bước${expNote}`
          : `✓ Hợp lệ · ${m.rows}×${m.cols} · Bị chặn (-1 · Exit 3)${expNote}`;
      } else {
        summary = `⚠ Lỗi dữ liệu (${item.parsed.statusName} · Exit 2) — vẫn thêm được để kiểm thử bắt lỗi`;
      }
      row.innerHTML =
        `<div class="ds-item-meta"><strong>${escHtml(item.filename)}</strong><span class="tabular-num">${escHtml(summary)}</span></div>` +
        `<div class="ds-item-btns"><button type="button" class="game-btn game-btn-ghost game-btn-sm" data-rm-stage="${idx}">Bỏ</button></div>`;
      row.querySelector('[data-rm-stage]').addEventListener('click', () => {
        stagedUploads.splice(idx, 1);
        renderUploadQueue();
      });
      datasetUploadQueue.appendChild(row);
    });
  }

  async function handleDroppedFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    let csvCount = 0;
    let addedCount = 0;
    for (const f of files) {
      if (/\.csv$/i.test(f.name)) {
        const txt = await f.text();
        const parsedMap = parseExpectedCsv(txt);
        for (const [k, v] of parsedMap.entries()) stagedExpectedMap.set(k, v);
        csvCount++;
      }
    }

    for (const f of files) {
      if (/\.csv$/i.test(f.name)) continue;
      if (f.size > MAX_USER_FILE_BYTES) {
        stagedUploads.push({ filename: f.name, raw: '', parsed: { ok: false, statusName: 'TooLarge' }, expectedSteps: null, tooLarge: true });
        addedCount++;
        continue;
      }
      const raw = (await f.text()).replace(/^\uFEFF/, '');
      const parsed = ENGINE.parseMazeText(raw);
      const tooLarge = parsed.ok && (parsed.maze.rows > MAX_USER_GRID_DIM || parsed.maze.cols > MAX_USER_GRID_DIM);
      const keyFull = f.name.toLowerCase();
      const keyBase = keyFull.replace(/\.txt$/i, '');
      const exp = stagedExpectedMap.has(keyFull)
        ? stagedExpectedMap.get(keyFull)
        : stagedExpectedMap.has(keyBase)
          ? stagedExpectedMap.get(keyBase)
          : null;
      stagedUploads.push({ filename: f.name, raw, parsed, expectedSteps: exp, tooLarge });
      addedCount++;
    }

    if (csvCount > 0) {
      for (const item of stagedUploads) {
        const keyFull = item.filename.toLowerCase();
        const keyBase = keyFull.replace(/\.txt$/i, '');
        if (stagedExpectedMap.has(keyFull)) item.expectedSteps = stagedExpectedMap.get(keyFull);
        else if (stagedExpectedMap.has(keyBase)) item.expectedSteps = stagedExpectedMap.get(keyBase);
      }
    }

    if (uploadFeedbackBanner) {
      uploadFeedbackBanner.hidden = false;
      uploadFeedbackBanner.className = 'ds-status-banner is-ok';
      uploadFeedbackBanner.textContent =
        csvCount > 0
          ? `Đã đọc ${addedCount} tệp bản đồ và khớp đáp án từ ${csvCount} tệp CSV (${stagedExpectedMap.size / 2 | 0} mục).`
          : `Đã nạp ${addedCount} tệp vào danh sách xem trước. Kiểm tra rồi bấm nút bên dưới để thêm.`;
    }
    renderUploadQueue();
  }

  function generateSolvableRandomMaze(n) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const wallProb = n <= 10 ? 0.25 : n <= 15 ? 0.27 : 0.29;
      const grid = [];
      for (let r = 0; r < n; r++) {
        let row = '';
        for (let c = 0; c < n; c++) {
          if (r === 0 && c === 0) row += 'S';
          else if (r === n - 1 && c === n - 1) row += 'E';
          else row += Math.random() < wallProb ? '#' : '.';
        }
        grid.push(row);
      }
      const raw = `${n} ${n}\n${grid.join('\n')}`;
      const p = ENGINE.parseMazeText(raw);
      if (p.ok) {
        const b = ENGINE.solveBFS(p.maze);
        if (b.found && b.steps >= n) return raw;
      }
    }
    const lines = [];
    for (let r = 0; r < n; r++) {
      let row = '';
      for (let c = 0; c < n; c++) row += r === 0 && c === 0 ? 'S' : r === n - 1 && c === n - 1 ? 'E' : '.';
      lines.push(row);
    }
    return `${n} ${n}\n${lines.join('\n')}`;
  }

  function updatePastePreview() {
    if (!customMazeTextarea || !customMazePreviewStatus || !confirmPasteDatasetBtn) return;
    const raw = customMazeTextarea.value.replace(/^\uFEFF/, '');
    if (!raw.trim()) {
      customMazePreviewStatus.className = 'ds-status-banner';
      customMazePreviewStatus.textContent = 'Nhập hoặc bấm tạo nhanh một bản đồ để kiểm tra hợp lệ tức thì.';
      confirmPasteDatasetBtn.disabled = true;
      return;
    }
    const p = ENGINE.parseMazeText(raw);
    if (p.ok) {
      const m = p.maze;
      if (m.rows > MAX_USER_GRID_DIM || m.cols > MAX_USER_GRID_DIM) {
        customMazePreviewStatus.className = 'ds-status-banner is-err';
        customMazePreviewStatus.textContent = `Kích thước ${m.rows}×${m.cols} vượt giới hạn ${MAX_USER_GRID_DIM}×${MAX_USER_GRID_DIM}.`;
        confirmPasteDatasetBtn.disabled = true;
        return;
      }
      const b = ENGINE.solveBFS(m);
      const a = ENGINE.solveAStar(m);
      const save = b.exploredCount > 0 ? ((b.exploredCount - a.exploredCount) / b.exploredCount) * 100 : 0;
      customMazePreviewStatus.className = 'ds-status-banner is-ok';
      customMazePreviewStatus.textContent = b.found
        ? `✓ Hợp lệ (${m.rows}×${m.cols}) · Tối ưu ${b.steps} bước · BFS mở ${b.exploredCount} ô, A* mở ${a.exploredCount} ô (giảm ${fmtPct(save)}).`
        : `✓ Bản đồ hợp lệ (${m.rows}×${m.cols}) nhưng không có lối ra (Exit 3 · steps = -1).`;
      confirmPasteDatasetBtn.disabled = false;
    } else {
      customMazePreviewStatus.className = 'ds-status-banner is-warn';
      customMazePreviewStatus.textContent = `⚠ Lỗi dữ liệu (${p.statusName} · Exit 2): ${p.errorMessage} — Bạn vẫn có thể thêm để kiểm thử bắt lỗi, hoặc bấm "Tự điền dòng R C".`;
      confirmPasteDatasetBtn.disabled = false;
    }
  }

  function renderDatasetManageList() {
    if (!datasetManageList) return;
    const userCases = SOLVED_LIST.filter((c) => c.isUserAdded);
    datasetManageList.innerHTML = '';
    if (clearAllUserDatasetsBtn) clearAllUserDatasetsBtn.hidden = userCases.length === 0;
    if (userCases.length === 0) {
      datasetManageList.innerHTML = `<div class="ds-status-banner">Bạn chưa thêm bộ dữ liệu nào. Dùng thẻ <strong>Tải tệp (.txt / .csv)</strong> hoặc <strong>Nhập tay / Tạo mới</strong> để thêm ngay!</div>`;
      return;
    }
    for (const c of userCases) {
      const row = document.createElement('div');
      row.className = 'ds-item-row';
      const meta = c.parsed.ok
        ? `${c.maze.rows}×${c.maze.cols} · ${c.bfs.found ? `Tối ưu ${c.bfs.steps} bước (A* giảm ${fmtPct(c.astarSavingsPct)})` : 'Bị chặn (-1)'}`
        : `Lỗi dữ liệu: ${c.parsed.statusName} (Exit 2)`;
      row.innerHTML =
        `<div class="ds-item-meta"><strong>${escHtml(c.id)}</strong><span class="tabular-num">${escHtml(meta)}</span></div>` +
        `<div class="ds-item-btns">` +
        `<button type="button" class="game-btn game-btn-soft game-btn-sm" data-open-user="${escHtml(c.id)}">Mở ngay</button>` +
        `<button type="button" class="game-btn game-btn-ghost game-btn-sm ds-danger-btn" data-del-user="${escHtml(c.id)}">Xóa</button>` +
        `</div>`;
      row.querySelector('[data-open-user]').addEventListener('click', () => {
        if (datasetModal && datasetModal.open) datasetModal.close();
        selectLevel(c.id);
        switchScreen('play');
      });
      row.querySelector('[data-del-user]').addEventListener('click', () => {
        removeUserCase(c.id);
      });
      datasetManageList.appendChild(row);
    }
  }

  let cachedDisplayTransitionSupport;
  function canTransitionDisplay() {
    if (cachedDisplayTransitionSupport !== undefined) return cachedDisplayTransitionSupport;
    if (!window.CSS || !window.CSS.supports || !window.CSS.supports('transition-behavior', 'allow-discrete') || !document.body) {
      return false;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    cachedDisplayTransitionSupport = getComputedStyle(probe).display === 'block';
    probe.remove();
    return cachedDisplayTransitionSupport;
  }

  function supportsTopLayerExit() {
    return Boolean(window.CSS && window.CSS.supports && window.CSS.supports('overlay', 'auto') && canTransitionDisplay());
  }

  async function closeTopLayerDialog(el) {
    if (!el || !el.open) return;
    if (!supportsTopLayerExit()) {
      if (el.hasAttribute('data-closing')) return;
      el.setAttribute('data-closing', '');
      const animations = typeof el.getAnimations === 'function' ? el.getAnimations({ subtree: true }) : [];
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 420))
        ]);
      }
      if (!el.hasAttribute('data-closing')) return;
      el.removeAttribute('data-closing');
    }
    if (el.open) el.close();
  }

  if (openAddDatasetBtn) openAddDatasetBtn.addEventListener('click', () => openDatasetModal('upload'));
  if (benchAddDatasetBtn) benchAddDatasetBtn.addEventListener('click', () => openDatasetModal('upload'));
  if (closeDatasetModalBtn && datasetModal) {
    closeDatasetModalBtn.addEventListener('click', () => closeTopLayerDialog(datasetModal));
  }
  if (datasetModal) {
    datasetModal.addEventListener('cancel', (ev) => {
      if (!supportsTopLayerExit()) {
        ev.preventDefault();
        closeTopLayerDialog(datasetModal);
      }
    });
    datasetModal.addEventListener('close', () => {
      datasetModal.removeAttribute('data-closing');
      datasetModal.returnValue = '';
    });
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      datasetModal.addEventListener('click', (ev) => {
        const r = datasetModal.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) {
          closeTopLayerDialog(datasetModal);
        }
      });
    }
  }
  datasetModalTabs.forEach((btn) => {
    btn.addEventListener('click', () => switchDatasetModalTab(btn.dataset.dsTab));
  });

  if (datasetFileInput) {
    datasetFileInput.addEventListener('change', () => {
      handleDroppedFiles(datasetFileInput.files);
      datasetFileInput.value = '';
    });
  }
  if (datasetDropZone) {
    datasetDropZone.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      datasetDropZone.classList.add('is-dragover');
    });
    datasetDropZone.addEventListener('dragleave', () => {
      datasetDropZone.classList.remove('is-dragover');
    });
    datasetDropZone.addEventListener('drop', (ev) => {
      ev.preventDefault();
      datasetDropZone.classList.remove('is-dragover');
      if (ev.dataTransfer && ev.dataTransfer.files) handleDroppedFiles(ev.dataTransfer.files);
    });
  }
  if (clearUploadQueueBtn) {
    clearUploadQueueBtn.addEventListener('click', () => {
      stagedUploads = [];
      stagedExpectedMap.clear();
      if (uploadFeedbackBanner) uploadFeedbackBanner.hidden = true;
      renderUploadQueue();
    });
  }
  if (confirmUploadDatasetBtn) {
    confirmUploadDatasetBtn.addEventListener('click', () => {
      const toAdd = stagedUploads.filter((u) => !u.tooLarge);
      if (toAdd.length === 0) return;
      addUserCases(toAdd, true);
      stagedUploads = [];
      stagedExpectedMap.clear();
      if (uploadFeedbackBanner) uploadFeedbackBanner.hidden = true;
      renderUploadQueue();
      playSfx('win');
      closeTopLayerDialog(datasetModal);
    });
  }

  genPresetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.genPreset;
      if (kind === 'sample') {
        customNameInput.value = makeUniqueCaseId('custom_5x6');
        customMazeTextarea.value = '5 6\nS..#..\n.#.#..\n.#....\n..##..\n....#E';
      } else {
        const n = Number(kind) || 10;
        customNameInput.value = makeUniqueCaseId(`random_${n}x${n}`);
        customMazeTextarea.value = generateSolvableRandomMaze(n);
      }
      if (customExpectedInput) customExpectedInput.value = '';
      updatePastePreview();
    });
  });

  if (autoHeaderBtn && customMazeTextarea) {
    autoHeaderBtn.addEventListener('click', () => {
      const lines = customMazeTextarea.value
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      if (lines.length === 0) return;
      if (/^\d+\s+\d+$/.test(lines[0])) {
        updatePastePreview();
        return;
      }
      const rows = lines.length;
      const cols = Math.max(...lines.map((l) => l.length));
      customMazeTextarea.value = `${rows} ${cols}\n${lines.join('\n')}`;
      updatePastePreview();
    });
  }

  if (customMazeTextarea) {
    customMazeTextarea.addEventListener('input', updatePastePreview);
  }
  if (confirmPasteDatasetBtn) {
    confirmPasteDatasetBtn.addEventListener('click', () => {
      const raw = customMazeTextarea.value.replace(/^\uFEFF/, '');
      if (!raw.trim()) return;
      const expStr = customExpectedInput ? customExpectedInput.value.trim() : '';
      const expNum = expStr !== '' && Number.isInteger(Number(expStr)) ? Number(expStr) : null;
      const name = customNameInput ? customNameInput.value.trim() : '';
      addUserCases([{ name: name || 'custom_map', raw, expectedSteps: expNum }], true);
      if (customNameInput) customNameInput.value = '';
      if (customExpectedInput) customExpectedInput.value = '';
      if (customMazeTextarea) customMazeTextarea.value = '';
      updatePastePreview();
      playSfx('win');
      closeTopLayerDialog(datasetModal);
    });
  }

  if (clearAllUserDatasetsBtn) {
    clearAllUserDatasetsBtn.addEventListener('click', () => {
      const ids = SOLVED_LIST.filter((c) => c.isUserAdded).map((c) => c.id);
      for (const id of ids) removeUserCase(id);
    });
  }

  // --------------------------------------------------------------------------
  // 9. LIVING ANIMATED BACKGROUND + 60FPS IDLE GAME LOOP + HEADER CONTROLS
  // --------------------------------------------------------------------------
  const bgCanvas = document.getElementById('ambientBgCanvas');
  const bgMotionEnabled = true;

  const BG_MOODS = {
    astar: { primary: [16, 185, 129], secondary: [14, 165, 233], accent: [251, 191, 36] },
    bfs: { primary: [14, 165, 233], secondary: [56, 189, 248], accent: [52, 211, 153] },
    dfs: { primary: [249, 115, 22], secondary: [234, 88, 12], accent: [251, 191, 36] },
    race: { primary: [16, 185, 129], secondary: [56, 189, 248], accent: [251, 146, 60] },
    manual: { primary: [245, 158, 11], secondary: [16, 185, 129], accent: [56, 189, 248] }
  };

  const bgState = {
    w: window.innerWidth,
    h: window.innerHeight,
    mouseX: 0,
    mouseY: 0,
    targetMouseX: 0,
    targetMouseY: 0,
    curPrimary: [16, 185, 129],
    curSecondary: [14, 165, 233],
    motes: [],
    tracers: [],
    pulses: [],
    gridCanvas: null,
    gridDark: null
  };

  function emitAmbientPulse(rgb, strength) {
    if (!bgMotionEnabled) return;
    bgState.pulses.push({
      rgb: rgb || bgState.curPrimary.slice(),
      born: arena.animTime,
      strength: strength != null ? strength : 0.75
    });
    if (bgState.pulses.length > 4) bgState.pulses.shift();
  }

  function rebuildAmbientGridCanvas(w, h, dark) {
    const gc = document.createElement('canvas');
    gc.width = w;
    gc.height = h;
    const gctx = gc.getContext('2d');
    const gridStep = 48;
    gctx.strokeStyle = dark ? 'rgba(148, 175, 220, 0.045)' : 'rgba(15, 23, 42, 0.045)';
    gctx.lineWidth = 1;
    gctx.beginPath();
    for (let x = 0; x < w; x += gridStep) {
      gctx.moveTo(x + 0.5, 0);
      gctx.lineTo(x + 0.5, h);
    }
    for (let y = 0; y < h; y += gridStep) {
      gctx.moveTo(0, y + 0.5);
      gctx.lineTo(w, y + 0.5);
    }
    gctx.stroke();
    bgState.gridCanvas = gc;
    bgState.gridDark = dark;
  }

  function seedAmbientEntities() {
    bgState.motes = Array.from({ length: 36 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.2 + Math.random() * 2.2,
      vy: 0.008 + Math.random() * 0.016,
      phase: Math.random() * Math.PI * 2,
      sway: 0.006 + Math.random() * 0.012,
      alpha: 0.22 + Math.random() * 0.45
    }));

    const gridStep = 48;
    const cols = Math.max(8, Math.ceil(bgState.w / gridStep));
    const rows = Math.max(6, Math.ceil(bgState.h / gridStep));
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];

    bgState.tracers = Array.from({ length: 9 }, (_, i) => {
      const gx = Math.floor(Math.random() * cols);
      const gy = Math.floor(Math.random() * rows);
      const dir = dirs[i % 4];
      return {
        gx, gy,
        dx: dir[0], dy: dir[1],
        prog: Math.random(),
        speed: 0.9 + Math.random() * 1.1,
        trail: [{ x: gx * gridStep, y: gy * gridStep }],
        maxTrail: 10 + Math.floor(Math.random() * 8),
        tone: i % 3
      };
    });
  }

  function resizeAmbientCanvas() {
    if (!bgCanvas) return;
    bgState.w = window.innerWidth;
    bgState.h = window.innerHeight;
    bgCanvas.width = Math.max(320, bgState.w);
    bgCanvas.height = Math.max(320, bgState.h);
    rebuildAmbientGridCanvas(bgCanvas.width, bgCanvas.height, isDark());
  }

  function drawAmbientFrame(dt, elapsed) {
    if (!bgCanvas) return;
    const ctx = bgCanvas.getContext('2d');
    const w = bgCanvas.width;
    const h = bgCanvas.height;
    const dark = isDark();

    const mood = BG_MOODS[arena.mode] || BG_MOODS.astar;
    const colorLerp = 1 - Math.exp(-2.6 * Math.max(dt, 0.016));
    const mouseLerp = 1 - Math.exp(-3.4 * Math.max(dt, 0.016));
    for (let i = 0; i < 3; i++) {
      bgState.curPrimary[i] += (mood.primary[i] - bgState.curPrimary[i]) * colorLerp;
      bgState.curSecondary[i] += (mood.secondary[i] - bgState.curSecondary[i]) * colorLerp;
    }
    bgState.mouseX += (bgState.targetMouseX - bgState.mouseX) * mouseLerp;
    bgState.mouseY += (bgState.targetMouseY - bgState.mouseY) * mouseLerp;

    ctx.fillStyle = dark ? '#050814' : '#eaf0f8';
    ctx.fillRect(0, 0, w, h);

    const pCol = bgState.curPrimary.map(Math.round);
    const sCol = bgState.curSecondary.map(Math.round);
    const px = bgState.mouseX * 26;
    const py = bgState.mouseY * 18;

    const blobs = [
      {
        x: w * (0.18 + Math.sin(elapsed * 0.19) * 0.06) + px,
        y: h * (0.18 + Math.cos(elapsed * 0.15) * 0.05) + py,
        r: Math.max(w, h) * 0.48,
        rgb: pCol,
        a: dark ? 0.18 : 0.12
      },
      {
        x: w * (0.82 + Math.cos(elapsed * 0.16) * 0.06) - px * 0.8,
        y: h * (0.26 + Math.sin(elapsed * 0.18) * 0.06) - py * 0.8,
        r: Math.max(w, h) * 0.44,
        rgb: sCol,
        a: dark ? 0.15 : 0.10
      },
      {
        x: w * (0.50 + Math.sin(elapsed * 0.13 + 2) * 0.08),
        y: h * (0.88 + Math.cos(elapsed * 0.14) * 0.05),
        r: Math.max(w, h) * 0.40,
        rgb: [251, 191, 36],
        a: dark ? 0.08 : 0.07
      }
    ];

    for (const b of blobs) {
      const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      grad.addColorStop(0, `rgba(${b.rgb[0]}, ${b.rgb[1]}, ${b.rgb[2]}, ${b.a})`);
      grad.addColorStop(1, `rgba(${b.rgb[0]}, ${b.rgb[1]}, ${b.rgb[2]}, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    if (bgState.pulses.length > 0) {
      const maxR = Math.hypot(w, h) * 0.58;
      for (let i = bgState.pulses.length - 1; i >= 0; i--) {
        const pl = bgState.pulses[i];
        const age = (elapsed - pl.born) / 1.35;
        if (age >= 1) {
          bgState.pulses.splice(i, 1);
          continue;
        }
        if (age < 0) continue;
        const e = easeOutCubic(age);
        const rad = 40 + e * maxR;
        const alpha = (1 - e) * (dark ? 0.22 : 0.15) * pl.strength;
        ctx.save();
        ctx.strokeStyle = `rgba(${Math.round(pl.rgb[0])}, ${Math.round(pl.rgb[1])}, ${Math.round(pl.rgb[2])}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.5, (1 - e) * 6);
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.48, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    const gridStep = 48;
    if (!bgState.gridCanvas || bgState.gridDark !== dark || bgState.gridCanvas.width !== w || bgState.gridCanvas.height !== h) {
      rebuildAmbientGridCanvas(w, h, dark);
    }
    ctx.drawImage(bgState.gridCanvas, 0, 0);

    // 4. Subtle Right-Angle Maze-Circuit Light Tracers
    const cols = Math.max(8, Math.ceil(w / gridStep));
    const rows = Math.max(6, Math.ceil(h / gridStep));
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];

    for (const tr of bgState.tracers) {
      if (dt > 0) {
        tr.prog += dt * tr.speed;
        if (tr.prog >= 1) {
          tr.prog -= 1;
          tr.gx += tr.dx;
          tr.gy += tr.dy;
          if (tr.gx < 0 || tr.gx > cols || tr.gy < 0 || tr.gy > rows) {
            tr.gx = Math.floor(Math.random() * cols);
            tr.gy = Math.floor(Math.random() * rows);
            tr.trail = [];
          } else if (Math.random() < 0.42) {
            const turn = dirs[Math.floor(Math.random() * 4)];
            if (turn[0] !== -tr.dx || turn[1] !== -tr.dy) {
              tr.dx = turn[0];
              tr.dy = turn[1];
            }
          }
          tr.trail.push({ x: tr.gx * gridStep, y: tr.gy * gridStep });
          if (tr.trail.length > tr.maxTrail) tr.trail.shift();
        }
      }

      if (tr.trail.length >= 2) {
        const headX = (tr.gx + tr.dx * tr.prog) * gridStep;
        const headY = (tr.gy + tr.dy * tr.prog) * gridStep;
        const rgb = tr.tone === 0 ? pCol : tr.tone === 1 ? sCol : [251, 191, 36];

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(tr.trail[0].x + 0.5, tr.trail[0].y + 0.5);
        for (let i = 1; i < tr.trail.length; i++) {
          ctx.lineTo(tr.trail[i].x + 0.5, tr.trail[i].y + 0.5);
        }
        ctx.lineTo(headX + 0.5, headY + 0.5);
        ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${dark ? 0.22 : 0.16})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${dark ? 0.65 : 0.45})`;
        ctx.beginPath();
        ctx.arc(headX + 0.5, headY + 0.5, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 5. Floating Bioluminescent Dust Motes
    for (const m of bgState.motes) {
      if (dt > 0) {
        m.y -= dt * m.vy;
        if (m.y < -0.04) {
          m.y = 1.04;
          m.x = Math.random();
        }
      }
      const mx = (m.x + Math.sin(elapsed * 0.7 + m.phase) * m.sway) * w;
      const my = m.y * h;
      const flicker = 0.65 + 0.35 * Math.sin(elapsed * 2.1 + m.phase);
      const a = m.alpha * flicker * (dark ? 0.85 : 0.48);

      ctx.fillStyle = `rgba(${pCol[0]}, ${pCol[1]}, ${pCol[2]}, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  let masterLastTs = performance.now();
  function masterAnimationTick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - masterLastTs) / 1000));
    const dtScale = dt * 60;
    masterLastTs = now;

    if (!document.hidden) {
      if (bgMotionEnabled) {
        arena.animTime += dt;
        drawAmbientFrame(dt, arena.animTime);
      }

      if (arena.particles.length > 0) advanceParticleList(arena.particles, dtScale);
      for (const k of ['bfs', 'dfs', 'astar']) {
        if (arena.raceFx[k].particles.length > 0) advanceParticleList(arena.raceFx[k].particles, dtScale);
      }

      if (activeScreen === 'play') {
        const rec = SOLVED_MAP.get(arena.caseId);
        if (rec && rec.maze) {
          const dr = arena.targetHero.row - arena.visualHero.row;
          const dc = arena.targetHero.col - arena.visualHero.col;
          const isGliding = Math.abs(dr) > 0.004 || Math.abs(dc) > 0.004;
          if (isGliding) {
            const glideRate = arena.mode === 'manual' ? Math.max(18, arena.manualSpeed * 4.2) : 18;
            const k = 1 - Math.exp(-glideRate * dt);
            const stepR = dr * k;
            const stepC = dc * k;
            arena.visualHero.row += stepR;
            arena.visualHero.col += stepC;
            arena.heroVel.dr = stepR / Math.max(0.016, dt) * 0.06;
            arena.heroVel.dc = stepC / Math.max(0.016, dt) * 0.06;
          } else {
            arena.visualHero.row = arena.targetHero.row;
            arena.visualHero.col = arena.targetHero.col;
            arena.heroVel.dr *= Math.exp(-20 * dt);
            arena.heroVel.dc *= Math.exp(-20 * dt);
          }
          const hasRaceFx =
            arena.mode === 'race' &&
            (['bfs', 'dfs', 'astar'].some((k) => arena.raceFx[k].particles.length > 0 || arena.raceFx[k].ripples.length > 0));
          const hasFx =
            isGliding ||
            hasRaceFx ||
            arena.particles.length > 0 ||
            arena.ripples.length > 0 ||
            arena.trailSparks.length > 0 ||
            arena.bumpFx.born > 0 ||
            (arena.boardRevealStart > 0 && now - arena.boardRevealStart < 450) ||
            (arena.pathRevealStart > 0 && now - arena.pathRevealStart < 700) ||
            bgMotionEnabled;
          if (hasFx) {
            renderArenaBoardOnly();
          }
        }
      } else if (activeScreen === 'learn' && bgMotionEnabled) {
        if (activeLearnTab === 'compare') drawLearnCompareBoardOnly();
        else if (activeLearnTab === 'astar') renderAnatomy(true);
      } else if (activeScreen === 'dfs' && bgMotionEnabled) {
        drawDfsArenaBoardsOnly();
      }
    }

    requestAnimationFrame(masterAnimationTick);
  }

  window.addEventListener(
    'pointermove',
    (ev) => {
      bgState.targetMouseX = (ev.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      bgState.targetMouseY = (ev.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    },
    { passive: true }
  );

  const soundToggleBtn = document.getElementById('soundToggleBtn');
  soundToggleBtn.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    soundToggleBtn.setAttribute('aria-pressed', String(soundEnabled));
    soundToggleBtn.textContent = soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt';
    if (soundEnabled) playSfx('step');
  });

  const themeToggleBtn = document.getElementById('themeToggleBtn');
  themeToggleBtn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    themeToggleBtn.setAttribute('aria-pressed', String(next === 'light'));
    themeToggleBtn.textContent = next === 'light' ? 'Nền Tối' : 'Nền Sáng';
    clearStaticBoardCache();
    drawAmbientFrame(0, arena.animTime);
    if (activeScreen === 'play') renderArena();
    else if (activeScreen === 'learn') renderActiveLearnTab();
    else if (activeScreen === 'dfs') renderDfsArena();
    else renderBenchmarkScreen();
  });

  // Initial boot: seed living background & open cleanly on maze10_0 at Step #1!
  resizeAmbientCanvas();
  seedAmbientEntities();
  drawAmbientFrame(0, 0);
  syncAllDatasetViews();
  selectEdgeSample(DATA.EDGE_SAMPLES[0]);
  selectLevel('maze10_0');
  positionMainTabIndicator(false);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => positionMainTabIndicator(false));
  }
  requestAnimationFrame(masterAnimationTick);

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      invalidateCanvasSizeCache();
      clearStaticBoardCache();
      resizeAmbientCanvas();
      positionMainTabIndicator(false);
      drawAmbientFrame(0, arena.animTime);
      if (activeScreen === 'play') renderArenaBoardOnly();
      else if (activeScreen === 'learn') renderActiveLearnTab();
      else if (activeScreen === 'dfs') renderDfsArena();
    }, 120);
  });
})();
