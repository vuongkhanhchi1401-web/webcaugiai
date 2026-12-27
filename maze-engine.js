// Exact JavaScript port of the C++17 maze solver suite:
// - parseMazeText: matches src/maze_io.cpp (loadMazeFromFile)
// - solveBFS:      matches src/bfs_solver.cpp (solveBFS)
// - solveDFS:      matches src/dfs_solver.cpp (solveDFS & 4 preset direction orders)
// - solveAStar:    matches src/astar_solver.cpp specification (Manhattan heuristic + min-heap)
// - validatePath:  matches src/astar_solver.cpp specification (step-by-step path validator)
// - exploredJunctions & renderAsciiResult: matches src/maze_io.cpp

(function (root) {
  'use strict';

  const DIRECTION_META = {
    U: { code: 'U', name: 'Lên', dr: -1, dc: 0 },
    R: { code: 'R', name: 'Phải', dr: 0, dc: 1 },
    D: { code: 'D', name: 'Xuống', dr: 1, dc: 0 },
    L: { code: 'L', name: 'Trái', dr: 0, dc: -1 }
  };

  const DEFAULT_DIRECTION_ORDER = ['U', 'R', 'D', 'L'];

  const PRESET_DIRECTION_ORDERS = [
    { key: 'U-R-D-L', order: ['U', 'R', 'D', 'L'], label: 'U-R-D-L (Mặc định · Lên → Phải → Xuống → Trái)' },
    { key: 'R-D-L-U', order: ['R', 'D', 'L', 'U'], label: 'R-D-L-U (Phải → Xuống → Trái → Lên)' },
    { key: 'D-L-U-R', order: ['D', 'L', 'U', 'R'], label: 'D-L-U-R (Xuống → Trái → Lên → Phải)' },
    { key: 'L-U-R-D', order: ['L', 'U', 'R', 'D'], label: 'L-U-R-D (Trái → Lên → Phải → Xuống)' }
  ];

  const MAZE_STATUS = {
    Valid: 0,
    FileOpenError: 1,
    InvalidHeader: 2,
    DimensionMismatch: 3,
    InvalidCharacter: 4,
    MissingStart: 5,
    MultipleStarts: 6,
    MissingEnd: 7,
    MultipleEnds: 8
  };

  const MAZE_STATUS_NAME = {
    0: 'Valid',
    1: 'FileOpenError',
    2: 'InvalidHeader',
    3: 'DimensionMismatch',
    4: 'InvalidCharacter',
    5: 'MissingStart',
    6: 'MultipleStarts',
    7: 'MissingEnd',
    8: 'MultipleEnds'
  };

  function pointTo1Based(p) {
    return '(' + (p.row + 1) + ', ' + (p.col + 1) + ')';
  }

  function describeChar(ch) {
    if (ch === ' ') return 'khoảng trắng';
    if (ch === '\t') return 'dấu tab';
    const cp = ch.codePointAt(0);
    if (cp < 0x20 || cp === 0x7f) {
      return 'ký tự điều khiển 0x' + cp.toString(16).toUpperCase().padStart(2, '0');
    }
    return "'" + ch + "'";
  }

  // Exact mirror of loadMazeFromFile in src/maze_io.cpp
  function parseMazeText(rawText) {
    const result = {
      ok: false,
      status: MAZE_STATUS.Valid,
      statusName: 'Valid',
      errors: [],
      errorMessage: '',
      maze: null
    };

    function addError(status, message) {
      if (result.status === MAZE_STATUS.Valid) {
        result.status = status;
        result.statusName = MAZE_STATUS_NAME[status];
      }
      result.errors.push(message);
    }

    const normalized = String(rawText ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const allLines = normalized.split('\n');
    const header = allLines.length > 0 ? allLines[0] : '';

    const tokens = header.trim().split(/\s+/).filter(Boolean);
    const intRe = /^[+-]?\d+$/;
    let rows = 0;
    let cols = 0;
    const headerOk =
      tokens.length === 2 &&
      intRe.test(tokens[0]) &&
      intRe.test(tokens[1]) &&
      (rows = parseInt(tokens[0], 10)) > 0 &&
      (cols = parseInt(tokens[1], 10)) > 0;

    if (!headerOk) {
      addError(
        MAZE_STATUS.InvalidHeader,
        'Dòng đầu phải là hai số nguyên dương "R C", nhưng đọc được "' + header + '".'
      );
      result.errorMessage = result.errors.join('\n');
      return result;
    }

    const grid = [];
    const starts = [];
    const ends = [];
    let rowCount = 0;
    let pendingBlank = 0;

    function checkRow(line, rowIndex) {
      const chars = Array.from(line);
      if (chars.length !== cols) {
        addError(
          MAZE_STATUS.DimensionMismatch,
          'Hàng ' + (rowIndex + 1) + ' có ' + chars.length + ' ký tự, khai báo là ' + cols + '.'
        );
      }
      for (let col = 0; col < chars.length; col++) {
        const ch = chars[col];
        if (ch === 'S') {
          starts.push({ row: rowIndex, col });
        } else if (ch === 'E') {
          ends.push({ row: rowIndex, col });
        } else if (ch !== '#' && ch !== '.') {
          addError(
            MAZE_STATUS.InvalidCharacter,
            'Ký tự lạ ' + describeChar(ch) + ' tại ô ' + pointTo1Based({ row: rowIndex, col }) + '. Chỉ dùng S, E, # và dấu chấm.'
          );
        }
      }
    }

    function addRow(line) {
      if (rowCount < rows) {
        checkRow(line, rowCount);
        grid.push(line);
      }
      rowCount++;
    }

    for (let i = 1; i < allLines.length; i++) {
      const line = allLines[i];
      if (/^[ \t]*$/.test(line)) {
        pendingBlank++;
        continue;
      }
      while (pendingBlank > 0) {
        addRow('');
        pendingBlank--;
      }
      addRow(line);
    }

    if (rowCount !== rows) {
      addError(
        MAZE_STATUS.DimensionMismatch,
        'Bản đồ có ' + rowCount + ' hàng, khai báo là ' + rows + '.'
      );
    }

    if (starts.length === 0) {
      addError(MAZE_STATUS.MissingStart, 'Thiếu điểm xuất phát S.');
    } else if (starts.length > 1) {
      addError(
        MAZE_STATUS.MultipleStarts,
        'Có ' + starts.length + ' điểm xuất phát S tại ' + starts.map(pointTo1Based).join(', ') + '. Chỉ được có một.'
      );
    }

    if (ends.length === 0) {
      addError(MAZE_STATUS.MissingEnd, 'Thiếu đích E.');
    } else if (ends.length > 1) {
      addError(
        MAZE_STATUS.MultipleEnds,
        'Có ' + ends.length + ' đích E tại ' + ends.map(pointTo1Based).join(', ') + '. Chỉ được có một.'
      );
    }

    result.errorMessage = result.errors.join('\n');
    if (result.status !== MAZE_STATUS.Valid) {
      return result;
    }

    let wallCount = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === '#') wallCount++;
      }
    }

    const totalCells = rows * cols;
    const walkableCount = totalCells - wallCount;
    const start = starts[0];
    const end = ends[0];
    const manhattan = Math.abs(start.row - end.row) + Math.abs(start.col - end.col);

    result.ok = true;
    result.maze = {
      rows,
      cols,
      grid,
      start,
      end,
      totalCells,
      wallCount,
      walkableCount,
      wallRatio: wallCount / totalCells,
      manhattan,
      isInside(r, c) {
        return r >= 0 && r < rows && c >= 0 && c < cols;
      },
      isWalkable(r, c) {
        return r >= 0 && r < rows && c >= 0 && c < cols && grid[r][c] !== '#';
      }
    };

    return result;
  }

  function create2D(rows, cols, fillVal) {
    const arr = new Array(rows);
    for (let r = 0; r < rows; r++) {
      arr[r] = new Array(cols).fill(fillVal);
    }
    return arr;
  }

  function traceCurrentBranch(parent, row, col, start) {
    const branch = [];
    let r = row;
    let c = col;
    let guard = 0;
    while (guard < 10000) {
      branch.push([r, c]);
      if (r === start.row && c === start.col) break;
      const p = parent[r][c];
      if (!p) break;
      r = p.row;
      c = p.col;
      guard++;
    }
    branch.reverse();
    return branch;
  }

  // Exact mirror of solveBFS in src/bfs_solver.cpp
  // Optional recordSnapshots=true captures compact frontier preview for educational playback.
  function solveBFS(maze, options) {
    const captureSnapshots = Boolean(options && options.captureSnapshots);
    const result = {
      algorithmId: 'bfs',
      algorithmName: 'BFS',
      found: false,
      steps: -1,
      path: [],
      directions: '',
      visitedMask: create2D(maze.rows, maze.cols, false),
      exploredOrder: [],
      exploredCount: 0,
      distances: create2D(maze.rows, maze.cols, -1),
      snapshots: captureSnapshots ? [] : null
    };

    if (!maze.isWalkable(maze.start.row, maze.start.col) || !maze.isWalkable(maze.end.row, maze.end.col)) {
      return result;
    }

    const parent = create2D(maze.rows, maze.cols, null);
    const moveTaken = create2D(maze.rows, maze.cols, '');
    const queue = [];
    let head = 0;

    result.visitedMask[maze.start.row][maze.start.col] = true;
    result.distances[maze.start.row][maze.start.col] = 0;
    queue.push({ row: maze.start.row, col: maze.start.col });

    while (head < queue.length) {
      const current = queue[head++];
      result.exploredOrder.push([current.row, current.col]);
      result.exploredCount++;

      const reachedGoal = current.row === maze.end.row && current.col === maze.end.col;
      if (reachedGoal) {
        result.found = true;
        if (captureSnapshots) {
          result.snapshots.push({
            stepIndex: result.exploredCount,
            current: [current.row, current.col],
            currentDist: result.distances[current.row][current.col],
            reachedGoal: true,
            deadEnd: false,
            probes: [],
            added: [],
            frontierCells: [],
            frontierSize: queue.length - head,
            frontierPreview: queue.slice(head, head + 10).map((p) => ({
              row: p.row,
              col: p.col,
              dist: result.distances[p.row][p.col]
            }))
          });
        }
        break;
      }

      const curDist = result.distances[current.row][current.col];
      const probes = captureSnapshots ? [] : null;
      const added = captureSnapshots ? [] : null;
      for (let i = 0; i < DEFAULT_DIRECTION_ORDER.length; i++) {
        const code = DEFAULT_DIRECTION_ORDER[i];
        const dir = DIRECTION_META[code];
        const nr = current.row + dir.dr;
        const nc = current.col + dir.dc;
        if (!maze.isInside(nr, nc)) {
          if (probes) probes.push({ dir: code, row: nr, col: nc, outcome: 'outside' });
          continue;
        }
        if (maze.grid[nr][nc] === '#') {
          if (probes) probes.push({ dir: code, row: nr, col: nc, outcome: 'wall' });
          continue;
        }
        if (result.visitedMask[nr][nc]) {
          if (probes) probes.push({ dir: code, row: nr, col: nc, outcome: 'visited' });
          continue;
        }
        result.visitedMask[nr][nc] = true;
        result.distances[nr][nc] = curDist + 1;
        parent[nr][nc] = current;
        moveTaken[nr][nc] = code;
        queue.push({ row: nr, col: nc });
        if (probes) probes.push({ dir: code, row: nr, col: nc, outcome: 'added', dist: curDist + 1 });
        if (added) added.push({ dir: code, row: nr, col: nc, dist: curDist + 1 });
      }

      if (captureSnapshots) {
        result.snapshots.push({
          stepIndex: result.exploredCount,
          current: [current.row, current.col],
          currentDist: curDist,
          reachedGoal: false,
          deadEnd: added.length === 0,
          probes,
          added,
          frontierCells: queue.slice(head).map((p) => [p.row, p.col, result.distances[p.row][p.col]]),
          frontierSize: queue.length - head,
          frontierPreview: queue.slice(head, head + 10).map((p) => ({
            row: p.row,
            col: p.col,
            dist: result.distances[p.row][p.col]
          }))
        });
      }
    }

    if (result.found) {
      const pathRev = [];
      const dirsRev = [];
      let cur = maze.end;
      while (cur.row !== maze.start.row || cur.col !== maze.start.col) {
        pathRev.push([cur.row, cur.col]);
        dirsRev.push(moveTaken[cur.row][cur.col]);
        cur = parent[cur.row][cur.col];
      }
      pathRev.push([maze.start.row, maze.start.col]);
      pathRev.reverse();
      dirsRev.reverse();
      result.path = pathRev;
      result.directions = dirsRev.join('');
      result.steps = result.path.length - 1;
    }

    return result;
  }

  // Exact mirror of solveDFS in src/dfs_solver.cpp (iterative std::stack, reverse push)
  function solveDFS(maze, order, options) {
    const dirOrder = Array.isArray(order) && order.length === 4 ? order : DEFAULT_DIRECTION_ORDER;
    const orderKey = dirOrder.join('-');
    const captureSnapshots = Boolean(options && options.captureSnapshots);

    const result = {
      algorithmId: 'dfs',
      orderKey,
      algorithmName: 'DFS (' + orderKey + ')',
      found: false,
      steps: -1,
      path: [],
      directions: '',
      visitedMask: create2D(maze.rows, maze.cols, false),
      exploredOrder: [],
      exploredCount: 0,
      snapshots: captureSnapshots ? [] : null
    };

    if (!maze.isWalkable(maze.start.row, maze.start.col) || !maze.isWalkable(maze.end.row, maze.end.col)) {
      return result;
    }

    const parent = create2D(maze.rows, maze.cols, null);
    const moveTaken = create2D(maze.rows, maze.cols, '');
    const stack = [{ row: maze.start.row, col: maze.start.col, parent: null, move: '' }];

    while (stack.length > 0) {
      const frame = stack.pop();
      if (result.visitedMask[frame.row][frame.col]) {
        continue;
      }

      result.visitedMask[frame.row][frame.col] = true;
      parent[frame.row][frame.col] = frame.parent;
      moveTaken[frame.row][frame.col] = frame.move;
      result.exploredOrder.push([frame.row, frame.col]);
      result.exploredCount++;

      if (frame.row === maze.end.row && frame.col === maze.end.col) {
        result.found = true;
        if (captureSnapshots) {
          result.snapshots.push({
            stepIndex: result.exploredCount,
            current: [frame.row, frame.col],
            moveFromParent: frame.move,
            activeBranch: traceCurrentBranch(parent, frame.row, frame.col, maze.start),
            reachedGoal: true,
            deadEnd: false,
            probes: [],
            added: [],
            frontierCells: [],
            frontierSize: stack.length,
            frontierPreview: stack.slice(-10).reverse().map((s) => ({
              row: s.row,
              col: s.col,
              move: s.move
            }))
          });
        }
        break;
      }

      // LIFO reverse push: index 3 down to 0 so index 0 stays at top of stack
      const probes = captureSnapshots ? [] : null;
      const added = captureSnapshots ? [] : null;
      for (let i = dirOrder.length - 1; i >= 0; i--) {
        const code = dirOrder[i];
        const dir = DIRECTION_META[code];
        const nr = frame.row + dir.dr;
        const nc = frame.col + dir.dc;
        if (maze.isWalkable(nr, nc) && !result.visitedMask[nr][nc]) {
          stack.push({ row: nr, col: nc, parent: { row: frame.row, col: frame.col }, move: code });
        }
      }

      if (captureSnapshots) {
        // Record 4-direction probes in priority order (index 0 -> 3) for human narration
        for (let i = 0; i < dirOrder.length; i++) {
          const code = dirOrder[i];
          const dir = DIRECTION_META[code];
          const nr = frame.row + dir.dr;
          const nc = frame.col + dir.dc;
          if (!maze.isInside(nr, nc)) {
            probes.push({ dir: code, row: nr, col: nc, outcome: 'outside' });
          } else if (maze.grid[nr][nc] === '#') {
            probes.push({ dir: code, row: nr, col: nc, outcome: 'wall' });
          } else if (result.visitedMask[nr][nc]) {
            probes.push({ dir: code, row: nr, col: nc, outcome: 'visited' });
          } else {
            probes.push({ dir: code, row: nr, col: nc, outcome: 'added' });
            added.push({ dir: code, row: nr, col: nc });
          }
        }
        const pendingStack = [];
        const seenStack = new Set();
        for (let si = stack.length - 1; si >= 0; si--) {
          const stItem = stack[si];
          if (result.visitedMask[stItem.row][stItem.col]) continue;
          const sk = stItem.row * maze.cols + stItem.col;
          if (!seenStack.has(sk)) {
            seenStack.add(sk);
            pendingStack.push([stItem.row, stItem.col]);
          }
        }
        const activeBranch = traceCurrentBranch(parent, frame.row, frame.col, maze.start);
        result.snapshots.push({
          stepIndex: result.exploredCount,
          current: [frame.row, frame.col],
          moveFromParent: frame.move,
          activeBranch,
          branchDepth: activeBranch.length - 1,
          reachedGoal: false,
          deadEnd: added.length === 0,
          probes,
          added,
          frontierCells: pendingStack,
          frontierSize: stack.length,
          frontierPreview: stack.slice(-10).reverse().map((s) => ({
            row: s.row,
            col: s.col,
            move: s.move
          }))
        });
      }
    }

    if (result.found) {
      const pathRev = [];
      const dirsRev = [];
      let cur = maze.end;
      while (cur.row !== maze.start.row || cur.col !== maze.start.col) {
        pathRev.push([cur.row, cur.col]);
        dirsRev.push(moveTaken[cur.row][cur.col]);
        cur = parent[cur.row][cur.col];
      }
      pathRev.push([maze.start.row, maze.start.col]);
      pathRev.reverse();
      dirsRev.reverse();
      result.path = pathRev;
      result.directions = dirsRev.join('');
      result.steps = result.path.length - 1;
    }

    return result;
  }

  // Binary Min-Heap matching C++ std::priority_queue<AStarNode, vector, greater>
  class MinHeap {
    constructor(compare) {
      this.items = [];
      this.compare = compare;
    }
    get size() {
      return this.items.length;
    }
    push(item) {
      this.items.push(item);
      this._siftUp(this.items.length - 1);
    }
    pop() {
      const top = this.items[0];
      const last = this.items.pop();
      if (this.items.length > 0) {
        this.items[0] = last;
        this._siftDown(0);
      }
      return top;
    }
    _siftUp(idx) {
      while (idx > 0) {
        const parentIdx = (idx - 1) >> 1;
        if (this.compare(this.items[idx], this.items[parentIdx]) < 0) {
          const tmp = this.items[idx];
          this.items[idx] = this.items[parentIdx];
          this.items[parentIdx] = tmp;
          idx = parentIdx;
        } else {
          break;
        }
      }
    }
    _siftDown(idx) {
      const n = this.items.length;
      while (true) {
        let smallest = idx;
        const left = (idx << 1) + 1;
        const right = left + 1;
        if (left < n && this.compare(this.items[left], this.items[smallest]) < 0) {
          smallest = left;
        }
        if (right < n && this.compare(this.items[right], this.items[smallest]) < 0) {
          smallest = right;
        }
        if (smallest !== idx) {
          const tmp = this.items[idx];
          this.items[idx] = this.items[smallest];
          this.items[smallest] = tmp;
          idx = smallest;
        } else {
          break;
        }
      }
    }
    topPreview(limit, isClosedFn) {
      const sorted = this.items
        .filter((item) => !isClosedFn(item.row, item.col))
        .sort(this.compare);
      return sorted.slice(0, limit).map((n) => ({
        row: n.row,
        col: n.col,
        g: n.g,
        h: n.h,
        f: n.f
      }));
    }
  }

  // Exact match to A* spec in src/astar_solver.cpp & verify_cpp.cpp
  // Tie-break: min f, then min h (closer to goal), then insertion sequence seq
  function solveAStar(maze, options) {
    const captureSnapshots = Boolean(options && options.captureSnapshots);
    const INF = 1e9;
    const gScore = create2D(maze.rows, maze.cols, INF);
    const hScore = create2D(maze.rows, maze.cols, 0);
    const fScore = create2D(maze.rows, maze.cols, INF);

    for (let r = 0; r < maze.rows; r++) {
      for (let c = 0; c < maze.cols; c++) {
        hScore[r][c] = Math.abs(r - maze.end.row) + Math.abs(c - maze.end.col);
      }
    }

    const result = {
      algorithmId: 'astar',
      algorithmName: 'A* (Manhattan)',
      found: false,
      steps: -1,
      path: [],
      directions: '',
      visitedMask: create2D(maze.rows, maze.cols, false),
      exploredOrder: [],
      exploredCount: 0,
      gScore,
      hScore,
      fScore,
      snapshots: captureSnapshots ? [] : null
    };

    if (!maze.isWalkable(maze.start.row, maze.start.col) || !maze.isWalkable(maze.end.row, maze.end.col)) {
      return result;
    }

    const parent = create2D(maze.rows, maze.cols, null);
    const moveTaken = create2D(maze.rows, maze.cols, '');

    const pq = new MinHeap((a, b) => {
      if (a.f !== b.f) return a.f - b.f;
      if (a.h !== b.h) return a.h - b.h;
      return a.seq - b.seq;
    });

    let seq = 0;
    const h0 = hScore[maze.start.row][maze.start.col];
    gScore[maze.start.row][maze.start.col] = 0;
    fScore[maze.start.row][maze.start.col] = h0;
    pq.push({ row: maze.start.row, col: maze.start.col, g: 0, h: h0, f: h0, seq: seq++ });

    const isClosed = (r, c) => result.visitedMask[r][c];

    while (pq.size > 0) {
      const top = pq.pop();
      if (result.visitedMask[top.row][top.col]) {
        continue;
      }

      result.visitedMask[top.row][top.col] = true;
      result.exploredOrder.push([top.row, top.col]);
      result.exploredCount++;

      if (top.row === maze.end.row && top.col === maze.end.col) {
        result.found = true;
        if (captureSnapshots) {
          result.snapshots.push({
            stepIndex: result.exploredCount,
            current: [top.row, top.col],
            g: gScore[top.row][top.col],
            h: hScore[top.row][top.col],
            f: fScore[top.row][top.col],
            activeBranch: traceCurrentBranch(parent, top.row, top.col, maze.start),
            reachedGoal: true,
            deadEnd: false,
            probes: [],
            added: [],
            frontierCells: [],
            frontierSize: pq.items.filter((x) => !isClosed(x.row, x.col)).length,
            frontierPreview: pq.topPreview(10, isClosed)
          });
        }
        break;
      }

      const curG = gScore[top.row][top.col];
      const probes = captureSnapshots ? [] : null;
      const added = captureSnapshots ? [] : null;
      for (let i = 0; i < DEFAULT_DIRECTION_ORDER.length; i++) {
        const code = DEFAULT_DIRECTION_ORDER[i];
        const dir = DIRECTION_META[code];
        const nr = top.row + dir.dr;
        const nc = top.col + dir.dc;
        if (!maze.isInside(nr, nc)) {
          if (probes) probes.push({ dir: code, row: nr, col: nc, outcome: 'outside' });
          continue;
        }
        if (maze.grid[nr][nc] === '#') {
          if (probes) probes.push({ dir: code, row: nr, col: nc, outcome: 'wall' });
          continue;
        }
        if (result.visitedMask[nr][nc]) {
          if (probes) probes.push({ dir: code, row: nr, col: nc, outcome: 'visited' });
          continue;
        }
        const tentativeG = curG + 1;
        if (tentativeG < gScore[nr][nc]) {
          gScore[nr][nc] = tentativeG;
          const nh = hScore[nr][nc];
          const nf = tentativeG + nh;
          fScore[nr][nc] = nf;
          parent[nr][nc] = { row: top.row, col: top.col };
          moveTaken[nr][nc] = code;
          pq.push({ row: nr, col: nc, g: tentativeG, h: nh, f: nf, seq: seq++ });
          if (probes) probes.push({ dir: code, row: nr, col: nc, outcome: 'added', g: tentativeG, h: nh, f: nf });
          if (added) added.push({ dir: code, row: nr, col: nc, g: tentativeG, h: nh, f: nf });
        } else if (probes) {
          probes.push({ dir: code, row: nr, col: nc, outcome: 'worse_g', g: gScore[nr][nc] });
        }
      }

      if (captureSnapshots) {
        const openDedup = [];
        const seenOpen = new Set();
        for (let oi = 0; oi < pq.items.length; oi++) {
          const item = pq.items[oi];
          if (result.visitedMask[item.row][item.col]) continue;
          const okKey = item.row * maze.cols + item.col;
          if (!seenOpen.has(okKey)) {
            seenOpen.add(okKey);
            openDedup.push([item.row, item.col, gScore[item.row][item.col], hScore[item.row][item.col], fScore[item.row][item.col]]);
          }
        }
        const preview = pq.topPreview(10, isClosed);
        result.snapshots.push({
          stepIndex: result.exploredCount,
          current: [top.row, top.col],
          g: curG,
          h: hScore[top.row][top.col],
          f: fScore[top.row][top.col],
          activeBranch: traceCurrentBranch(parent, top.row, top.col, maze.start),
          reachedGoal: false,
          deadEnd: added.length === 0,
          probes,
          added,
          frontierCells: openDedup,
          frontierSize: openDedup.length,
          frontierPreview: preview
        });
      }
    }

    if (result.found) {
      const pathRev = [];
      const dirsRev = [];
      let cur = maze.end;
      while (cur.row !== maze.start.row || cur.col !== maze.start.col) {
        pathRev.push([cur.row, cur.col]);
        dirsRev.push(moveTaken[cur.row][cur.col]);
        cur = parent[cur.row][cur.col];
      }
      pathRev.push([maze.start.row, maze.start.col]);
      pathRev.reverse();
      dirsRev.reverse();
      result.path = pathRev;
      result.directions = dirsRev.join('');
      result.steps = result.path.length - 1;
    }

    return result;
  }

  // Exact spec from src/astar_solver.cpp (TV4: validatePath)
  function validatePath(maze, path) {
    if (!path || path.length === 0) {
      return { valid: false, message: 'Đường đi rỗng (không có tọa độ).' };
    }
    const first = path[0];
    const last = path[path.length - 1];
    if (first[0] !== maze.start.row || first[1] !== maze.start.col) {
      return { valid: false, message: 'Điểm đầu không trùng S.' };
    }
    if (last[0] !== maze.end.row || last[1] !== maze.end.col) {
      return { valid: false, message: 'Điểm cuối không trùng E.' };
    }
    for (let i = 0; i < path.length; i++) {
      const [r, c] = path[i];
      if (!maze.isInside(r, c)) {
        return { valid: false, message: 'Ô tại bước ' + i + ' nằm ngoài bản đồ.' };
      }
      if (!maze.isWalkable(r, c)) {
        return { valid: false, message: 'Ô tại bước ' + i + ' đi xuyên tường (#).' };
      }
      if (i > 0) {
        const [pr, pc] = path[i - 1];
        const dist = Math.abs(r - pr) + Math.abs(c - pc);
        if (dist !== 1) {
          return {
            valid: false,
            message: 'Bước ' + i + ' không hợp lệ (|Δr| + |Δc| = ' + dist + ' ≠ 1).'
          };
        }
      }
    }
    return {
      valid: true,
      message: 'Hợp lệ · ' + (path.length - 1) + ' bước liên tiếp 4 hướng, không xuyên tường'
    };
  }

  // Exact mirror of exploredJunctions in src/maze_io.cpp
  function exploredJunctions(maze, solveResult) {
    const junctions = [];
    for (let i = 0; i < solveResult.exploredOrder.length; i++) {
      const [r, c] = solveResult.exploredOrder[i];
      let exits = 0;
      for (let d = 0; d < DEFAULT_DIRECTION_ORDER.length; d++) {
        const meta = DIRECTION_META[DEFAULT_DIRECTION_ORDER[d]];
        if (maze.isWalkable(r + meta.dr, c + meta.dc)) {
          exits++;
        }
      }
      if (exits >= 3) {
        junctions.push([r, c]);
      }
    }
    return junctions;
  }

  // Exact mirror of renderMazeResult in src/maze_io.cpp (* path, + explored non-path)
  function renderAsciiResult(maze, solveResult) {
    const canvas = maze.grid.map((row) => row.split(''));
    for (let i = 0; i < solveResult.exploredOrder.length; i++) {
      const [r, c] = solveResult.exploredOrder[i];
      if (canvas[r][c] !== 'S' && canvas[r][c] !== 'E') {
        canvas[r][c] = '+';
      }
    }
    for (let i = 0; i < solveResult.path.length; i++) {
      const [r, c] = solveResult.path[i];
      if (canvas[r][c] !== 'S' && canvas[r][c] !== 'E') {
        canvas[r][c] = '*';
      }
    }
    return canvas.map((row) => row.join(''));
  }

  const engine = {
    DIRECTION_META,
    DEFAULT_DIRECTION_ORDER,
    PRESET_DIRECTION_ORDERS,
    MAZE_STATUS,
    MAZE_STATUS_NAME,
    parseMazeText,
    solveBFS,
    solveDFS,
    solveAStar,
    validatePath,
    exploredJunctions,
    renderAsciiResult
  };

  root.MAZE_ENGINE = engine;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = engine;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
