import {COLORS, LEVEL_COUNT, MAX_ANGLE, STAR_MARKS, WIDTH, canShoot, land, newRound, slots, stars, trace} from './engine.js';
import {animate, layout, showAction, showBoard} from './scene.js';
import {icon} from './marbles.js';
import {mute, sound, unlockAudio} from './sound.js';

const $ = selector => document.querySelector(selector);
const game = $('#game'), menu = $('#menu');
const saveKey = 'bubble-skies-v1';
const pageSize = 12;

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(saveKey));
    if (data && data.round.level >= 1 && data.round.level <= LEVEL_COUNT &&
        data.records.length === LEVEL_COUNT && data.round.board.length === slots.length &&
        data.round.board.every((color, i) => !color || (slots[i] && COLORS[color]))) return data;
  } catch { /* A corrupt save, or storage disabled in the browser. */ }
  return {round: newRound(1), records: Array(LEVEL_COUNT).fill(0), mute: false, symbols: false};
}
const data = load();
let round = data.round;
function save() {
  data.round = round;
  try { localStorage.setItem(saveKey, JSON.stringify(data)); } catch { /* Session-only play. */ }
}

const star = on => `<svg class="star${on ? '' : ' off'}" aria-hidden="true"><use href="#star"/></svg>`;
const rating = n => [1, 2, 3].map(i => star(i <= n)).join('');
const format = n => n.toLocaleString('en-US');
// The meter runs from 0 to the score that earns all three stars.
const fullMeter = round => STAR_MARKS.at(-1) * round.target;
for (const mark of STAR_MARKS) {
  $('#meter').insertAdjacentHTML('beforeend', star(false));
  $('#meter').lastElementChild.style.left = mark / STAR_MARKS.at(-1) * 100 + '%';
}
for (const canvas of document.querySelectorAll('#rainbow canvas, .tip canvas')) icon(canvas, 'rainbow');

let geometry;
let angle = 0;
let pointer = null;
let frameId = 0, lastTime = 0;
let page = '', levelsFrom = '', levelPage = 0;
const view = {flight: null, fx: null, route: null, power: null, y: 0};
const ready = () => !menu.open && !view.flight && round.status === 'playing' && !cooling();
const cooling = () => view.fx && view.fx.elapsed < (view.fx.gain ? 245 : 135);
const firstShot = () => round.level === 1 && round.moves === 30;

function hint() {
  let message = '';
  if (view.power === 'rainbow') message = 'Rainbow clears every bubble of one color';
  else if (view.power === 'fire') message = 'Fireball pops everything in its path';
  else if (firstShot() && !view.flight) message = 'Drag to aim  •  Release to shoot';
  $('#hint').textContent = message;
}

function updateSound() {
  mute(data.mute);
  $('#sound use').setAttribute('href', data.mute ? '#quiet' : '#volume');
  $('#sound').setAttribute('aria-label', data.mute ? 'Turn sound on' : 'Mute sound');
}

function updateHUD() {
  $('#level-text').textContent = `Level ${round.level}`;
  $('#score').textContent = format(round.score);
  $('#moves').textContent = round.moves;
  $('#shots').classList.toggle('low', round.moves <= 5);
  $('#fill').style.width = Math.min(round.score / fullMeter(round) * 100, 100) + '%';
  const earned = stars(round.score, round.target);
  // Filled stars grow out of their marks as the score passes them.
  document.querySelectorAll('#meter .star').forEach((s, i) => {
    s.classList.toggle('off', i >= earned);
    s.classList.toggle('lit', i === earned - 1);
  });
  $('#level').setAttribute('aria-label', `Level ${round.level}, ${earned} of 3 stars. Choose level`);
  $('#symbols').setAttribute('aria-pressed', data.symbols);
  $('#swap').setAttribute('aria-label', `Swap ${COLORS[round.current]} for ${COLORS[round.next]}`);
  for (const power of ['fire', 'rainbow']) {
    const button = $('#' + power);
    button.disabled = !round[power];
    button.querySelector('span').textContent = round[power];
    button.setAttribute('aria-pressed', view.power === power);
    const name = power === 'fire' ? 'Fireball' : 'Rainbow';
    button.setAttribute('aria-label', `${name}, ${round[power]} remaining`);
  }
  hint();
}

function aim() {
  view.route = trace(round.board, view.y, angle, view.power);
  showAction(round, view, data.symbols);
}

function resize() {
  geometry = layout();
  view.y = geometry.y;
  // On the first turn the guide points at a playable red cluster.
  if (firstShot() && !pointer && !view.flight) angle = Math.atan2(1.5, view.y - slots[83].y);
  showBoard(round, data.symbols);
  if (view.flight || cooling()) showAction(round, view, data.symbols);
  else aim();
}

function swap() {
  if (!ready() || pointer !== null) return;
  view.power = null;
  [round.current, round.next] = [round.next, round.current];
  sound('swap');
  animate('#swap svg', [{transform: 'rotate(0)'}, {transform: 'rotate(180deg)'}], 280);
  showBoard(round, data.symbols);
  updateHUD();
  aim();
  save();
}

function boost(power) {
  if (!ready() || pointer !== null || !round[power]) return;
  view.power = view.power === power ? null : power;
  sound('swap');
  updateHUD();
  aim();
}

function fire() {
  if (!ready()) return;
  if (!canShoot(round, view.route, view.power)) {
    $('#hint').textContent = 'Aim at a bubble!';
    sound('stick');
    return;
  }
  view.fx = null;
  view.flight = {route: view.route, travel: 0, segment: 0};
  view.route = null;
  game.classList.add('busy');
  $('#hint').textContent = '';
  animate('#cup', [{transform: 'none'}, {transform: 'translateY(6%) scale(1.04,.93)'}, {transform: 'none'}], 210);
  sound('launch');
  requestFrame();
}

function impact() {
  const {route} = view.flight;
  const color = round.current;
  const result = land(round, route, view.power);
  const pos = view.power ? slots[result.popped[0].id] : slots[route.cell];
  view.fx = {...result, color, pos, elapsed: 0};
  view.flight = view.power = null;
  if (result.gain) {
    sound('pop', result.popped.length);
    animate('#pip', [{transform: 'none'}, {transform: 'translateY(-13%) rotate(-6deg)'}, {transform: 'none'}], 390);
    animate('#score', [{transform: 'scale(1.25)'}, {transform: 'none'}], 360);
  } else sound('stick');
  if (round.status === 'won') data.records[round.level - 1] = Math.max(data.records[round.level - 1], round.score);
  save();
  showBoard(round, data.symbols);
  updateHUD();
}

// No polling loop while idle or paused. Animation time is independent of the
// display refresh rate; a long sleep cannot teleport an in-flight bubble.
function requestFrame() {
  if (frameId || menu.open || !(view.flight || view.fx)) return;
  lastTime = performance.now();
  frameId = requestAnimationFrame(frame);
}

function frame(now) {
  frameId = 0;
  const dt = Math.max(0, Math.min(48, now - lastTime));
  lastTime = now;
  const shot = view.flight;
  if (shot) {
    shot.travel += dt * Math.max(.029, view.y * .00245);
    const {path, distance} = shot.route;
    while (shot.segment + 2 < path.length && shot.travel >= path[shot.segment + 1].distance) {
      shot.segment++;
      sound('bounce');
    }
    if (shot.travel >= distance) impact();
  } else if (view.fx) {
    const locked = cooling();
    view.fx.elapsed += dt;
    if (locked && !cooling()) {
      game.classList.remove('busy');
      if (round.status === 'playing') aim();
    }
    if (view.fx.elapsed >= 880) {
      view.fx = null;
      if (round.status !== 'playing') {
        sound(round.status === 'won' ? 'won' : 'lost');
        showResult();
      }
    }
  }
  showAction(round, view, data.symbols);
  if (!menu.open && (view.flight || view.fx)) frameId = requestAnimationFrame(frame);
}

function start(level) {
  view.flight = view.fx = view.power = null;
  round = newRound(level);
  game.classList.remove('busy');
  angle = 0;
  save();
  updateHUD();
  resize();
  closeMenu();
}

// Menus freeze the simulation, including a shot already in flight.
function panel(id, heading) {
  page = id;
  pointer = null;
  cancelAnimationFrame(frameId);
  frameId = 0;
  $('#heading').textContent = heading;
  for (const section of menu.querySelectorAll('section')) section.hidden = section.id !== id;
  $('.dismiss').hidden = id === 'result';
  if (!menu.open) menu.showModal();
  menu.scrollTop = 0;
}

function closeMenu() {
  menu.close();
  page = '';
  requestFrame();
}

function pause() {
  if (round.status !== 'playing') return;
  const high = data.records[round.level - 1];
  $('#personal-best').textContent = `Level ${round.level}   •   ${high ? 'Best ' + format(high) : format(round.score) + ' points'}`;
  panel('paused', 'Paused');
}

function back() {
  if (page === 'result') return;
  if (page === 'rules' || (page === 'levels' && levelsFrom === 'paused')) pause();
  else if (page === 'levels' && levelsFrom === 'result') showResult();
  else if (page) closeMenu();
  else pause();
}

function showResult() {
  const won = round.status === 'won';
  const last = round.level === LEVEL_COUNT;
  const title = won ? (last ? 'Sky champion!' : 'Level clear!') : (round.status === 'low' ? 'Too low!' : 'Out of shots!');
  $('.awards').hidden = !won;
  $('.awards').innerHTML = rating(stars(round.score, round.target));
  $('#summary').textContent = `Level ${round.level} score`;
  $('#final-score').textContent = format(round.score);
  $('#bonus').textContent = won ? `Shot bonus +${round.moves * 15}   •   Best ${format(data.records[round.level - 1])}`
    : 'Try cutting loose a group from the top!';
  $('#continue').textContent = won ? (last ? 'Play again' : 'Next level') : 'Try again';
  $('#result .restart').hidden = !won || last;
  panel('result', title);
}

function chooseLevel() {
  if (!page && round.status !== 'playing') return;
  levelsFrom = page;
  levelPage = Math.floor((round.level - 1) / pageSize);
  drawLevels();
  panel('levels', 'Levels');
}

function drawLevels() {
  const total = Math.ceil(LEVEL_COUNT / pageSize);
  const map = $('#map');
  map.replaceChildren();
  for (let i = levelPage * pageSize; i < Math.min((levelPage + 1) * pageSize, LEVEL_COUNT); i++) {
    const tile = document.createElement('button');
    const level = i + 1;
    const earned = stars(data.records[i], newRound(level).target);
    tile.className = 'tile' + (level === round.level ? ' current' : '');
    tile.disabled = i !== 0 && !data.records[i - 1];
    tile.setAttribute('aria-label', `Level ${level}, ${tile.disabled ? 'locked' : earned + ' stars'}`);
    tile.innerHTML = tile.disabled ? '<svg><use href="#lock"/></svg>'
      : `<span>${level}</span><span>${rating(earned)}</span>`;
    tile.addEventListener('click', () => {
      if (level === round.level && round.status === 'playing') closeMenu();
      else start(level);
    });
    map.appendChild(tile);
  }
  $('#prev').disabled = levelPage === 0;
  $('#next').disabled = levelPage === total - 1;
  $('#page-count').textContent = `${levelPage + 1} / ${total}`;
}

function bind(selector, handle) {
  document.querySelectorAll(selector).forEach(button => button.addEventListener('click', () => {
    sound('tap');
    handle();
  }));
}
bind('#sound', () => {
  data.mute = !data.mute;
  updateSound();
  if (!data.mute) { unlockAudio(); sound('tap'); }
  save();
});
bind('#symbols', () => {
  data.symbols = !data.symbols;
  showBoard(round, data.symbols);
  showAction(round, view, data.symbols);
  updateHUD();
  save();
});
bind('#pause', pause);
bind('#resume', closeMenu);
bind('.dismiss, #got-it', back);
bind('#how', () => panel('rules', 'How to play'));
bind('.restart', () => start(round.level));
bind('#continue', () => start(round.status === 'won' ? round.level % LEVEL_COUNT + 1 : round.level));
bind('#level, .select', chooseLevel);
bind('#prev', () => { levelPage--; drawLevels(); });
bind('#next', () => { levelPage++; drawLevels(); });
bind('#rainbow', () => boost('rainbow'));
bind('#fire', () => boost('fire'));
bind('#swap', swap);
menu.addEventListener('cancel', e => { e.preventDefault(); back(); });

function point(event) {
  const dx = event.clientX - geometry.cx, dy = geometry.cy - event.clientY;
  if (dy > geometry.d * .18 && Math.hypot(dx, dy) > geometry.d * .65) {
    angle = Math.min(MAX_ANGLE, Math.max(-MAX_ANGLE, Math.atan2(dx, dy)));
    aim();
  }
}

document.addEventListener('pointerdown', unlockAudio);
game.addEventListener('pointerdown', event => {
  if (!ready() || pointer !== null || event.button !== 0 || event.target.closest('button')) return;
  if (event.clientY > geometry.cy + geometry.d * .65) return;
  pointer = event.pointerId;
  game.setPointerCapture(pointer);
  point(event);
});
game.addEventListener('pointermove', event => {
  if (!ready()) return;
  const hover = pointer === null && event.pointerType === 'mouse' && !event.target.closest('button') &&
    Math.abs(event.clientX - geometry.cx) < geometry.d * WIDTH / 2 && event.clientY < geometry.cy - geometry.d;
  if (pointer === event.pointerId || hover) point(event);
});
game.addEventListener('pointerup', event => {
  if (event.pointerId !== pointer) return;
  pointer = null;
  if (event.clientY > geometry.cy + geometry.d * .65) return;
  point(event);
  fire();
});
game.addEventListener('lostpointercapture', e => { if (pointer === e.pointerId) pointer = null; });
game.addEventListener('contextmenu', event => event.preventDefault());

document.addEventListener('keydown', event => {
  unlockAudio();
  if (menu.open || event.altKey || event.ctrlKey || event.metaKey) return;
  const key = event.key.toLowerCase();
  if (key === 'escape' || key === 'p') return pause();
  if (!ready()) return;
  if (key === 'arrowleft' || key === 'arrowright') {
    event.preventDefault();
    angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, angle + (key === 'arrowleft' ? -.035 : .035)));
    aim();
  } else if (!event.repeat) {
    if (key === 'x') swap();
    if (key === '1') boost('rainbow');
    if (key === '2') boost('fire');
    if (key === ' ' && !event.target.closest('button')) { event.preventDefault(); fire(); }
  }
});

function suspend() {
  if (!menu.open && (view.flight || !firstShot())) pause();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
window.addEventListener('gamepause', suspend);
window.addEventListener('gameback', back);
// Android's back gesture calls this and only leaves the app when it returns
// false. Back closes a submenu, then pauses, then (from the pause panel) exits.
window.bubbleSkiesBack = () => {
  if (!menu.open) {
    if (round.status !== 'playing') return false;
    pause();
    return true;
  }
  if (page === 'paused' || page === 'result') return false;
  back();
  return true;
};
window.addEventListener('resize', resize);
window.addEventListener('load', () => showAction(round, view, data.symbols));
updateSound();
updateHUD();
resize();
if (round.status !== 'playing') showResult();
