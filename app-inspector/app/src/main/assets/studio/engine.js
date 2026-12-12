// All geometry is in bubble diameters, independent of device pixels and frame rate.
export const WIDTH = 11;
export const LIMIT = 11; // A bubble that sticks in this row ends the round.
export const ROW_STEP = Math.sqrt(3) / 2;
export const MAX_ANGLE = 1.23;
export const COLORS = ['', 'red', 'yellow', 'green', 'blue', 'purple'];
// A win is always worth at least one star; the rest reward big cascades.
export const STAR_MARKS = [0.92, 1.12, 1.3];
const SIZE = WIDTH * (LIMIT + 1);
const roof = Array.from({length: WIDTH}, (_, i) => i);

function index(r, c) {
  return r >= 0 && r <= LIMIT && c >= 0 && c < WIDTH - (r % 2) ? r * WIDTH + c : -1;
}

// Offset hex lattice. The last position in each odd row is unused.
export const slots = Array.from({length: SIZE}, (_, id) => {
  const r = Math.floor(id / WIDTH), c = id % WIDTH;
  if (index(r, c) < 0) return null;
  const k = c + r % 2;
  return {
    x: c + 0.5 + (r % 2) / 2,
    y: r * ROW_STEP + 0.5,
    neighbors: [index(r, c - 1), index(r, c + 1), index(r - 1, k - 1),
      index(r - 1, k), index(r + 1, k - 1), index(r + 1, k)].filter(n => n >= 0),
  };
});

// Opening position, with a friendly first bank of matches. 0 = open sky.
const opening = [
  '11223445511',
  '1523345221',
  '45531133244',
  '4431553245',
  '02244551150',
  '0243301150',
  '00003001000',
];

// Easy levels are wide and low; later ones grow spires and narrow gaps.
// Heights of each column of the ceiling, and the level's shot budget.
const levels = [
  [null, 30], ['75444544457', 28], ['33566766533', 27], ['66543234566', 26],
  ['47447474474', 27], ['65567776556', 27], ['76330403367', 23], ['45678787654', 29],
  ['88554334558', 27], ['35864246853', 25], ['67550705576', 26], ['67887654322', 26],
  ['44077877044', 24], ['65553345578', 25], ['83838383838', 28], ['86858785868', 31],
  ['34773037743', 23], ['55556778899', 29], ['98704640789', 25], ['87456765478', 27],
  ['49495659494', 28], ['98757475789', 28], ['86689998668', 31], ['97979697979', 32],
];
export const LEVEL_COUNT = levels.length;

// Seeded draws let the same attempt continue after Android reclaims the process.
function pick(state, items) {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return items[Math.floor(state.seed / 4294967296 * items.length)];
}

function fillBoard(state, profile) {
  const {board, level} = state;
  if (!profile) {
    opening.forEach((line, row) => [...line].forEach((digit, c) => {
      board[index(row, c)] = Number(digit);
    }));
    return;
  }

  const open = new Set();
  slots.forEach((slot, id) => {
    if (!slot) return;
    const c = id % WIDTH, r = Math.floor(id / WIDTH);
    const height = Math.max(profile[c], profile[c + r % 2]);
    if (r < height) open.add(id);
  });
  // Grow connected patches rather than scattering single, hard-to-match colors.
  const palette = [1, 2, 3, 4, 5];
  for (const start of open) {
    const touching = slots[start].neighbors.map(n => board[n]);
    const options = palette.filter(color => !touching.includes(color));
    const color = pick(state, options.length ? options : palette);
    const size = pick(state, level < 9 ? [3, 4, 5, 6] : level < 17 ? [2, 3, 4, 5] : [2, 2, 3, 4]);
    let edge = [start];
    for (let i = 0; i < size && edge.length; i++) {
      const id = pick(state, edge);
      board[id] = color;
      open.delete(id);
      edge = [...edge, ...slots[id].neighbors].filter(n => open.has(n));
    }
  }
}

function drawColor(state, avoid) {
  const exposed = new Set();
  state.board.forEach((color, id) => {
    if (color && slots[id].neighbors.some(n => !state.board[n])) exposed.add(color);
  });
  if (exposed.size > 1) exposed.delete(avoid);
  return pick(state, [...exposed]);
}

export function newRound(level) {
  const [profile, moves] = levels[level - 1];
  const state = {
    level, moves, board: Array(SIZE).fill(0), seed: level * 7193,
    score: 0, streak: 0, status: 'playing', rainbow: 1, fire: level <= 6 ? 2 : 1,
  };
  fillBoard(state, profile);
  state.target = Math.ceil(state.board.filter(Boolean).length * 22 / 10) * 10;
  state.current = level === 1 ? 1 : drawColor(state);
  state.next = level === 1 ? 4 : drawColor(state, state.current);
  return state;
}

export function stars(score, target) {
  return STAR_MARKS.filter(mark => score >= mark * target).length;
}

function closestEmpty(board, hit, x, y) {
  let best = -1, bestDist = Infinity;
  for (const id of hit < 0 ? roof : slots[hit].neighbors) {
    if (board[id]) continue;
    const distance = (x - slots[id].x) ** 2 + (y - slots[id].y) ** 2;
    if (distance < bestDist) {
      best = id;
      bestDist = distance;
    }
  }
  return best;
}

// Ray vs. circle intersections, including reflections at the side walls. The
// preview, the flight animation and the final placement use the very same path.
export function trace(board, startY, angle, power = null) {
  angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, angle));
  let x = WIDTH / 2, y = startY, dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const path = [{x, y, distance: 0}];
  const cut = new Set();
  let hit = -1, distance = 0;
  while (true) {
    const ceiling = (0.5 - y) / dy;
    const wall = dx === 0 ? Infinity : ((dx > 0 ? WIDTH - 0.5 : 0.5) - x) / dx;
    let travel = Math.min(ceiling, wall);
    for (let id = 0; id < board.length; id++) {
      if (!board[id]) continue;
      const vx = slots[id].x - x, vy = slots[id].y - y;
      const along = vx * dx + vy * dy;
      // A little forgiveness for grazing shots between two bubbles.
      const discriminant = 0.93 ** 2 - (vx * dy - vy * dx) ** 2;
      if (along < 0 || discriminant < 0) continue;
      const contact = Math.max(0, along - Math.sqrt(discriminant));
      if (contact > travel) continue;
      if (power === 'fire') {
        cut.add(id);
      } else {
        travel = contact;
        hit = id;
      }
    }
    x += travel * dx;
    y += travel * dy;
    distance += travel;
    path.push({x, y, distance});
    if (hit >= 0 || ceiling <= wall) break;
    dx = -dx;
  }
  return {path, distance, hit, cut: [...cut], cell: closestEmpty(board, hit, x, y)};
}

// Flood fill once by color for a match, or from the entire roof to find support.
function flood(board, start, color) {
  const seen = new Set(start.filter(id => board[id]));
  for (const id of seen) {
    for (const n of slots[id].neighbors) {
      if (board[n] && (!color || board[n] === color)) seen.add(n);
    }
  }
  return seen;
}

export function canShoot(state, route, power) {
  if (state.status !== 'playing') return false;
  if (power === 'fire') return state.fire > 0 && route.cut.length > 0;
  if (power === 'rainbow') return state.rainbow > 0 && route.hit >= 0;
  return route.cell >= 0;
}

// Commit exactly once on impact. Removed bubbles carry their original colors
// so the animation can finish independently of the next turn's game state.
export function land(state, route, power = null) {
  if (!canShoot(state, route, power)) return null;
  const {board} = state;
  let matches = [];
  if (power === 'rainbow') {
    const wanted = board[route.hit];
    board.forEach((color, id) => { if (color === wanted) matches.push(id); });
  } else if (power === 'fire') {
    matches = route.cut;
  } else {
    board[route.cell] = state.current;
    const group = flood(board, [route.cell], state.current);
    if (group.size >= 3) matches = [...group];
  }

  const remove = id => {
    const item = {id, color: board[id]};
    board[id] = 0;
    return item;
  };
  const popped = matches.map(remove);
  const dropped = [];
  if (popped.length) {
    const anchored = flood(board, roof);
    board.forEach((color, id) => {
      if (color && !anchored.has(id)) dropped.push(remove(id));
    });
  }
  state.moves--;
  if (power) state[power]--;
  state.streak = popped.length ? state.streak + 1 : 0;
  const combo = Math.max(0, Math.min(5, state.streak - 1)) * 10;
  const gain = 10 * popped.length + 20 * dropped.length + combo;
  state.score += gain;
  if (!board.some(Boolean)) {
    state.status = 'won';
    state.score += state.moves * 15;
  } else if (board.slice(LIMIT * WIDTH).some(Boolean)) {
    state.status = 'low';
  } else if (state.moves === 0) {
    state.status = 'out';
  } else {
    if (!power) state.current = state.next;
    if (!board.includes(state.current)) state.current = drawColor(state);
    if (!power || !board.includes(state.next)) state.next = drawColor(state, state.current);
  }
  return {popped, dropped, gain};
}
