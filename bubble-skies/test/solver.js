// A small greedy reference player. It is deliberately mechanical — it only
// evaluates the slot a shot lands in — so a level it can finish is generous,
// while a style that fails shows the budget is not free.
import {MAX_ANGLE, canShoot, land, slots, stars, trace} from '../web/engine.js';

const STYLES = {
  // Coarse 14° sweep, never swaps, never uses a booster.
  novice: {angles: 15, swap: false, booster: false, name: 'novice'},
  // Fine sweep either side of straight up, automatic swap.
  regular: {angles: 33, swap: true, booster: false, name: 'regular'},
  // Fine sweep plus a last-resort booster when a shot cannot match.
  power: {angles: 33, swap: true, booster: true, name: 'power'},
};

function anglesFor(style) {
  const angles = [];
  for (let i = -style.angles; i <= style.angles; i++) angles.push((0.945 * i) / style.angles);
  return angles;
}

export function choose(state, startY, styleName = 'regular') {
  const style = STYLES[styleName];
  const angles = anglesFor(style);
  const seen = new Set();
  let best = null;

  // The current bubble is swapped from the back for half of the sweep.
  for (const swap of style.swap ? [false, true] : [false]) {
    for (const angle of angles) {
      const route = trace(state.board, startY, angle);
      if (route.cell < 0) continue;
      const key = route.cell * 2 + Number(swap);
      if (seen.has(key)) continue;
      seen.add(key);
      const next = {...state, board: state.board.slice()};
      if (swap) [next.current, next.next] = [next.next, next.current];
      const neighbors = slots[route.cell].neighbors.filter(n => next.board[n] === next.current).length;
      const move = land(next, route);
      if (!move) continue;
      const value = 10000 * (next.status === 'won') - 10000 * (next.status === 'low') +
        move.gain + neighbors * 4 - slots[route.cell].y * 1.4 - Number(swap) - Math.abs(angle);
      if (!best || value > best.value) best = {value, state: next, move, angle, swap, power: null};
    }
  }

  if (style.booster && !best?.move.gain) {
    for (const power of ['rainbow', 'fire']) {
      if (!state[power]) continue;
      for (const angle of angles) {
        const route = trace(state.board, startY, angle, power);
        if (!canShoot(state, route, power)) continue;
        const next = {...state, board: state.board.slice()};
        const move = land(next, route, power);
        const value = 10000 * (next.status === 'won') + move.gain - Math.abs(angle);
        if (!best || value > best.value) best = {value, state: next, move, angle, swap: false, power};
      }
    }
  }

  return best;
}

// Play a whole level without the browser: a smoke test that every round can be
// started, advanced and finished, and a yardstick for shot budgets.
export function playLevel(level, startY = 13.6, styleName = 'regular', makeRound) {
  let state = makeRound(level);
  const start = state;
  const shots = [];
  while (state.status === 'playing') {
    const pick = choose(state, startY, styleName);
    if (!pick) throw new Error(`level ${level}: no legal shot from the launcher at y=${startY}`);
    state = pick.state;
    shots.push({angle: pick.angle, swap: pick.swap, power: pick.power, gain: pick.move.gain});
    if (shots.length > 200) throw new Error(`level ${level}: round never ends`);
  }
  return {level, status: state.status, score: state.score, moves: state.moves, shots,
    stars: stars(state.score, start.target), target: start.target};
}

export {MAX_ANGLE};
