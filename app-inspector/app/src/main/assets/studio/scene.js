import {LIMIT, ROW_STEP, WIDTH, slots} from './engine.js';
import {ball, glow, icon} from './marbles.js';

const center = WIDTH / 2;
const game = document.getElementById('game');
const board = document.getElementById('board').getContext('2d');
const action = document.getElementById('action').getContext('2d');
const reserve = document.querySelector('#swap canvas');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const unit = n => clamp(n, 0, 1);

// Size the HUD and tray before measuring the available flight path. Even in
// landscape, all safe rows have room above the launcher.
export function layout() {
  const {width: w, height: h, left, top} = game.getBoundingClientRect();
  const compact = w <= h * 1.2;
  const brandRow = compact ? Math.min(w * .246, h * .121) : 0;
  const hud = compact ? Math.min(w * .21, h * .102) : h * .129;
  const ceiling = hud + brandRow;
  const tray = compact ? Math.min(w * .305, h * .14) : h * .131;
  const run = h - tray - ceiling;
  const d = Math.min(w / (WIDTH + .45), run / 10.55);
  const x = (w - d * WIDTH) / 2;
  const y = run / d;
  const button = Math.min(brandRow * .62, w * .133);
  const style = {unit: d, ceiling, run, hud, brand: brandRow * 1.42, 'brand-y': brandRow * .1,
    button, 'button-y': (brandRow - button) / 2};
  for (const [key, value] of Object.entries(style)) game.style.setProperty('--' + key, value + 'px');
  game.classList.toggle('compact', compact);
  game.classList.add('ready');
  const density = Math.min(devicePixelRatio || 1, 2.5, 2400 / Math.max(w, h));
  for (const ctx of [board, action]) {
    ctx.canvas.width = Math.round(w * density);
    ctx.canvas.height = Math.round(h * density);
    ctx.setTransform(d * density, 0, 0, d * density, x * density, ceiling * density);
  }
  return {y, d, cx: left + w / 2, cy: top + h - tray};
}

function clear(ctx) {
  ctx.save();
  ctx.resetTransform();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

function dot(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function draw(ctx, sprite, pos, size = 1) {
  ctx.drawImage(sprite, pos.x - size / 2, pos.y - size / 2, size, size);
}

// Static layer: no need to repaint the whole board when just moving the aim.
export function showBoard(round, symbols) {
  clear(board);
  if (round.board.slice((LIMIT - 2) * WIDTH).some(Boolean)) {
    const danger = LIMIT * ROW_STEP + .17;
    board.save();
    board.setLineDash([.23, .15]);
    board.strokeStyle = '#ff4053c4';
    board.lineWidth = .055;
    board.beginPath();
    board.moveTo(0, danger);
    board.lineTo(WIDTH, danger);
    board.stroke();
    board.restore();
  }
  round.board.forEach((color, i) => {
    if (color) dot(board, slots[i].x, slots[i].y + .058, .498, '#12084459');
  });
  round.board.forEach((color, i) => {
    if (color) draw(board, ball(color, symbols), slots[i]);
  });
  icon(reserve, round.next, symbols);
}

function pointAt(path, distance) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    if (distance > b.distance) continue;
    const t = (distance - a.distance) / (b.distance - a.distance || 1);
    return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t};
  }
  return path[path.length - 1];
}

function guide(ctx, route, power, round) {
  const {cell, distance, path, hit} = route;
  ctx.save();
  if (!power && cell >= 0) {
    const {x, y} = slots[cell];
    ctx.globalAlpha = .36;
    dot(ctx, x, y, .45, glow[round.current]);
    ctx.globalAlpha = .93;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = .039;
    ctx.setLineDash([.13, .082]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (power && (hit >= 0 || route.cut.length)) {
    const selected = power === 'rainbow' ? round.board[hit] : -1;
    round.board.forEach((color, id) => {
      if (color !== selected && !route.cut.includes(id)) return;
      ctx.beginPath();
      ctx.arc(slots[id].x, slots[id].y, .466, 0, Math.PI * 2);
      ctx.lineWidth = .06;
      ctx.strokeStyle = '#fffbc7';
      ctx.stroke();
    });
  }
  const length = distance - (power ? .05 : .5);
  const count = Math.ceil((length - .93) / .372);
  ctx.shadowColor = '#3e239aaa';
  ctx.shadowBlur = 4;
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const {x, y} = pointAt(path, .98 + (length - .93) * t);
    dot(ctx, x, y, .091 - .037 * t, power === 'fire' ? '#fff179' : '#fffefa');
  }
  for (const bounce of path.slice(1, -1)) {
    dot(ctx, bounce.x, bounce.y, .18, '#ffffff7a');
    dot(ctx, bounce.x, bounce.y, .117, '#fff9d3');
  }
  ctx.restore();
}

function projectile(ctx, shot, color, symbols) {
  const {path} = shot.route;
  const pos = pointAt(path, shot.travel);
  const sprite = ball(color, symbols);
  ctx.save();
  for (let n = 5; n > 0; n--) {
    const d = shot.travel - n * .22;
    if (d < 0) continue;
    const p = pointAt(path, d);
    ctx.globalAlpha = (6 - n) * .09;
    dot(ctx, p.x, p.y, .47 - .05 * n, glow[color] || '#fff07c');
  }
  ctx.globalAlpha = 1;
  if (color === 'fire') {
    const a = path[shot.segment], b = path[shot.segment + 1];
    ctx.translate(pos.x, pos.y);
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x) - 3 * Math.PI / 4);
    ctx.drawImage(sprite, -.47, -1.18, 1.65, 1.65);
  } else {
    draw(ctx, sprite, pos, 1.01);
  }
  ctx.restore();
}

function burst(ctx, pos, color, time, symbols) {
  if (time < 115) {
    draw(ctx, ball(color, symbols), pos, 1 + .18 * Math.sin(unit(time / 115) * Math.PI));
    return;
  }
  const t = unit((time - 115) / 335);
  if (t >= 1) return;
  ctx.save();
  ctx.globalAlpha = 1 - t;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, .45 + .3 * t, 0, Math.PI * 2);
  ctx.lineWidth = .085 * (1 - t);
  ctx.strokeStyle = glow[color];
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4 + pos.y;
    const radius = .24 + (1 - (1 - t) ** 3) * (i % 2 ? .71 : 1.09);
    const x = pos.x + radius * Math.cos(angle), y = pos.y + radius * Math.sin(angle) + t * t * .6;
    dot(ctx, x, y, (.11 + i % 3 * .02) * (1 - t), i % 2 ? glow[color] : '#fffabd');
  }
  ctx.restore();
}

function impact(ctx, fx, round, symbols) {
  const {popped, dropped, pos, elapsed, gain} = fx;
  ctx.save();
  if (!popped.length) {
    const t = unit(elapsed / 210);
    if (t < 1) draw(ctx, ball(fx.color, symbols), pos, 1 + .12 * Math.sin(t * Math.PI));
  }
  for (const item of popped) {
    const p = slots[item.id];
    const delay = Math.hypot(p.x - pos.x, p.y - pos.y) * 16;
    burst(ctx, p, item.color, elapsed - delay, symbols);
  }
  for (const item of dropped) {
    const p = slots[item.id];
    const t = unit((elapsed - 100) / 675);
    ctx.globalAlpha = 1 - t * t;
    const x = p.x + Math.sin(item.id * 377) * 1.9 * t;
    const y = p.y - 2 * t + 20 * t * t;
    draw(ctx, ball(item.color, symbols), {x, y}, 1 - t * .28);
  }
  if (gain) {
    const t = unit((elapsed - 80) / 780);
    ctx.globalAlpha = unit(t * 8) * unit((1 - t) * 3);
    ctx.save();
    // Draw type at a large size even when using a scaled coordinate system.
    ctx.translate(clamp(pos.x, 1.7, WIDTH - 1.7), Math.max(1.1, pos.y - .98 * t));
    ctx.scale(.01, .01);
    ctx.textAlign = 'center';
    ctx.font = '57px Lilita, sans-serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#45187a';
    ctx.fillStyle = '#ffef77';
    ctx.strokeText('+' + gain, 0, 0);
    ctx.fillText('+' + gain, 0, 0);
    if (round.streak > 1) {
      ctx.fillStyle = 'white';
      ctx.font = '34px Lilita, sans-serif';
      const label = 'Combo ×' + round.streak;
      ctx.strokeText(label, 0, -54);
      ctx.fillText(label, 0, -54);
    }
    ctx.restore();
  }
  ctx.restore();
}

export function showAction(round, view, symbols) {
  const {route, power, flight, fx, y} = view;
  const color = power || round.current;
  clear(action);
  if (flight) projectile(action, flight, color, symbols);
  else if (round.status === 'playing') {
    if (route) guide(action, route, power, round);
    const scale = fx && !motion.matches ? unit(fx.elapsed / 160) : 1;
    if (scale) draw(action, ball(color, symbols), {x: center, y}, scale * 1.245);
  }
  if (fx && !motion.matches) impact(action, fx, round, symbols);
}

// Responsive feedback for shots, swaps, and consecutive matches.
export function animate(target, frames, duration) {
  if (motion.matches) return;
  document.querySelector(target).animate(frames, {duration, easing: 'ease-out'});
}
