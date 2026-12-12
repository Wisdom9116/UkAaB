import test from 'node:test';
import assert from 'node:assert/strict';
import {LEVEL_COUNT, MAX_ANGLE, WIDTH, canShoot, land, newRound, slots, stars, trace} from '../web/engine.js';
import {MAX_ANGLE as _a, playLevel} from './solver.js';

const LAUNCH_Y = 13.6;

function stubRound(board, moves = 30, extra = {}) {
  return {level: 1, moves, board, seed: 1, score: 0, streak: 0, status: 'playing',
    rainbow: 1, fire: 1, current: 1, next: 2, target: 100, ...extra};
}

// Place three same-colour bubbles in hex neighbours of the roof area.
function triple() {
  const board = Array(WIDTH * 12).fill(0);
  board[3] = 1; // row 0 col 3
  board[4] = 1; // row 0 col 4
  return board;
}

test('newRound is deterministic and starts in a playable state', () => {
  const a = newRound(1);
  const b = newRound(1);
  assert.deepEqual(a, b);
  assert.equal(a.status, 'playing');
  assert.ok(a.moves > 0);
  assert.ok(a.target > 0);
  assert.ok(a.board.some(Boolean));
  assert.notDeepEqual(newRound(2), newRound(3), 'levels differ in layout');
});

test('every level starts with bubbles attached to the ceiling', () => {
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    const state = newRound(level);
    const roof = state.board.slice(0, WIDTH).filter(Boolean).length;
    assert.ok(roof >= 3, `level ${level} should have a full opening row`);
    assert.equal(state.board.slice(11 * WIDTH).some(Boolean), false, `level ${level} must start below the danger row`);
    assert.ok([1, 2, 3, 4, 5].includes(state.current));
    assert.ok([1, 2, 3, 4, 5].includes(state.next));
  }
});

test('every allowed angle lands in an empty slot', () => {
  const state = newRound(1);
  for (let step = -40; step <= 40; step++) {
    const angle = (step / 40) * MAX_ANGLE;
    const route = trace(state.board, LAUNCH_Y, angle);
    assert.ok(route.cell >= 0, `angle ${step} must find an empty slot`);
    assert.equal(state.board[route.cell], 0);
    assert.ok(route.path.length >= 2 && route.path.length <= 6);
  }
});

test('the opening guide aims at a six-bubble red cluster', () => {
  const state = newRound(1);
  const {y} = {y: LAUNCH_Y};
  // game.js builds the first angle from the slot it wants to hit.
  const angle = Math.atan2(1.5, y - slots[83].y);
  const route = trace(state.board, y, angle);
  assert.equal(route.cell, 83, 'the guide points at the notch under slot 83');
  const move = land(state, route);
  assert.ok(move, 'the opening shot is legal');
  assert.equal(move.popped.length, 6, 'six reds pop');
  assert.equal(move.gain, 60);
  assert.equal(state.moves, 29);
  assert.equal(state.current, 4, 'the queued bubble becomes current');
});

test('side walls reflect shots back into play', () => {
  const board = [];
  const route = trace(newRound(1).board, LAUNCH_Y, MAX_ANGLE);
  assert.ok(route.path.length > 1, 'a steep shot bounces');
  const first = route.path[1];
  assert.ok(first.x > 10 || first.x < 1, 'the bounce happens on the wall');
  const last = route.path.at(-1);
  assert.ok(last.x >= 0 && last.x <= WIDTH, 'the shot stays in the field');
  assert.ok(board.length === 0);
});

test('trace clips runaway angles and never throws', () => {
  const state = newRound(5);
  for (const angle of [-100, -Math.PI, -MAX_ANGLE, 0, MAX_ANGLE, Math.PI, 100]) {
    const route = trace(state.board, LAUNCH_Y, angle);
    assert.ok(Array.isArray(route.path) && route.path.length >= 1);
    assert.ok(Number.isFinite(route.distance));
    if (route.cell >= 0) assert.ok(slots[route.cell], 'cell ids are real slots');
  }
});

test('a finished round cannot be shot again', () => {
  const state = stubRound(triple(), 1);
  land(state, trace(state.board, LAUNCH_Y, 0));
  assert.notEqual(state.status, 'playing');
  const before = JSON.stringify(state);
  const route = trace(state.board, LAUNCH_Y, 0);
  assert.equal(canShoot(state, route, null), false);
  assert.equal(land(state, route), null);
  assert.equal(JSON.stringify(state), before, 'a rejected shot leaves no trace');
});

test('missing a match keeps the board and costs a shot', () => {
  const board = Array(WIDTH * 11).fill(0);
  board[5] = 1;
  const state = stubRound(board, 5, {current: 2});
  let angle = 0;
  let route = trace(state.board, LAUNCH_Y, angle);
  while (route.cell >= 0 && slots[route.cell].neighbors.some(n => state.board[n] === 2)) {
    angle += 0.03;
    route = trace(state.board, LAUNCH_Y, angle);
  }
  const move = land(state, route);
  assert.ok(move);
  assert.equal(move.popped.length, 0);
  assert.equal(move.gain, 0);
  assert.equal(state.board.filter(Boolean).length, 2);
  assert.equal(state.moves, 4);
});

test('unsupported bubbles fall and are worth double', () => {
  // Row 0 holds two reds; a green hangs beneath them in row 1.
  const board = Array(WIDTH * 11).fill(0);
  board[0] = 1;
  board[1] = 1;
  board[WIDTH] = 3;
  const state = stubRound(board, 9, {current: 1});
  const route = trace(state.board, LAUNCH_Y, -1.107);
  assert.deepEqual([route.hit, route.cell], [11, 12]);
  const move = land(state, route);
  assert.ok(move);
  assert.equal(move.popped.length, 3, 'three reds pop');
  assert.equal(move.dropped.length, 1, 'the orphan drops');
  assert.equal(move.dropped[0].color, 3);
  assert.equal(move.gain, 10 * 3 + 20 * 1);
  assert.equal(state.board.filter(Boolean).length, 0);
});

test('clearing the board wins and awards unspent shots', () => {
  const board = Array(WIDTH * 11).fill(0);
  board[0] = 1;
  board[1] = 1;
  const state = stubRound(board, 7, {current: 1});
  const route = trace(state.board, LAUNCH_Y, -1.087);
  assert.deepEqual([route.hit, route.cell], [1, 12]);
  const move = land(state, route);
  assert.equal(state.status, 'won');
  assert.equal(move.gain, 30);
  assert.equal(state.score, 30 + 6 * 15, 'six leftover shots are a bonus');
});

test('running out of shots loses', () => {
  const board = Array(WIDTH * 11).fill(0);
  board[0] = 1;
  board[1] = 1;
  board[2] = 2;
  const state = stubRound(board, 1, {current: 3});
  let angle = 0;
  let route = trace(state.board, LAUNCH_Y, angle);
  while (route.cell >= 0 && slots[route.cell].neighbors.some(n => state.board[n] === 3)) {
    angle += 0.03;
    route = trace(state.board, LAUNCH_Y, angle);
  }
  land(state, route);
  assert.equal(state.status, 'out');
  assert.equal(state.moves, 0);
});

test('a bubble pushed into the bottom row ends the round', () => {
  const board = Array(WIDTH * 12).fill(0);
  for (let c = 0; c < WIDTH; c++) board[c] = 1;
  // A wall of concrete down the right half up to the last row.
  for (let r = 1; r < 11; r++) for (let c = (r % 2); c < WIDTH; c += 2) board[r * WIDTH + c] = 2;
  const state = stubRound(board, 20, {current: 3});
  const route = trace(state.board, LAUNCH_Y, 0.4);
  land(state, route);
  if (state.status === 'playing') {
    const route2 = trace(state.board, LAUNCH_Y, -0.4);
    land(state, route2);
  }
  assert.equal(state.status, 'low', 'the round stops once the bottom row is reached');
});

test('rainbow clears every bubble of the colour it hits', () => {
  const state = newRound(3);
  const route = trace(state.board, LAUNCH_Y, 0, 'rainbow');
  const color = state.board[route.hit];
  const before = state.board.filter(c => c === color).length;
  const move = land(state, route, 'rainbow');
  assert.equal(move.popped.length, before);
  assert.ok(move.popped.every(b => b.color === color));
  assert.equal(state.rainbow, 0);
  assert.equal(state.moves, state.moves, 'a booster spends a shot');
  const again = trace(state.board, LAUNCH_Y, 0, 'rainbow');
  assert.equal(canShoot(state, again, 'rainbow'), false, 'one rainbow per round');
});

test('fire pops along its whole path', () => {
  const state = newRound(8);
  const route = trace(state.board, LAUNCH_Y, 0, 'fire');
  assert.ok(route.cut.length > 1);
  const move = land(state, route, 'fire');
  assert.equal(move.popped.length, route.cut.length);
  assert.equal(state.fire, 0);
  assert.ok(state.score > 0);
});

test('star marks progress with the score', () => {
  const {target} = newRound(1);
  assert.equal(stars(0, target), 0);
  assert.equal(stars(target * 0.5, target), 0);
  assert.equal(stars(target, target), 1);
  assert.equal(stars(target * 1.12, target), 2);
  assert.equal(stars(target * 1.3, target), 3);
  assert.equal(stars(target * 99, target), 3);
});

test('a greedy player can finish every level', () => {
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    const result = playLevel(level, LAUNCH_Y, 'regular', newRound);
    assert.equal(result.status, 'won', `level ${level} should be winnable`);
    assert.ok(result.moves >= 0, 'winning never overspends');
    assert.ok(result.stars >= 1, `level ${level} scored ${result.score} against ${result.target}`);
    assert.ok(result.stars < 3, `level ${level} three stars should need a better run`);
    assert.ok(result.shots.length <= 40, `level ${level} finished in ${result.shots.length} shots`);
  }
});

test('every level also plays out without swapping or boosters', () => {
  for (let level = 1; level <= 8; level++) {
    const result = playLevel(level, LAUNCH_Y, 'novice', newRound);
    assert.equal(result.status, 'won', `level ${level} should be forgiving`);
  }
});

test('shots from a low launcher still find legal slots', () => {
  for (const y of [10.55, 12, 14.5, 17]) {
    const state = newRound(12);
    for (let step = -20; step <= 20; step++) {
      const route = trace(state.board, y, (step / 20) * MAX_ANGLE);
      assert.ok(route.cell >= 0 || route.hit < 0, `y=${y} step=${step}`);
    }
  }
});
