// Paint the enamel and reflections just once. Small, cached sprites are also
// used for the next shot, boosters and falling bubbles.
const colors = [
  null,
  ['#ffb0ba', '#ff5d75', '#ff2149', '#ec0638', '#a40038', '#ff8892'],
  ['#fffda1', '#fff044', '#ffcf09', '#ff9600', '#ce5200', '#fffa66'],
  ['#bbff9c', '#72ff51', '#27e948', '#06bc50', '#037a4f', '#aeff50'],
  ['#b6faff', '#4be8ff', '#00beff', '#057aff', '#1238b5', '#4fffff'],
  ['#f8bbff', '#db7cff', '#bc45ff', '#9020ed', '#4e069e', '#ff92ff'],
];
export const glow = colors.map(c => c && c[1]);

function gradient(grad, stops) {
  stops.forEach(([at, color]) => grad.addColorStop(at, color));
  return grad;
}

function ellipse(ctx, fill, x, y, w, h, angle = 0) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
  ctx.fill();
}

function marble(ctx, color) {
  const [shine, light, mid, shade, rim, caustic] = colors[color];
  ellipse(ctx, rim, 50, 50, 49.7, 49.7);
  const edge = gradient(ctx.createLinearGradient(0, 0, 0, 100), [
    [0, shine], [.28, light], [.65, shade], [.95, mid], [1, rim],
  ]);
  ellipse(ctx, edge, 50, 49, 48.5, 48.5);
  const body = gradient(ctx.createRadialGradient(43, 27, 2, 48, 41, 56), [
    [0, light], [.47, mid], [.76, shade], [.91, rim], [1, mid],
  ]);
  ellipse(ctx, body, 50, 50, 46.6, 46.6);
  // Light transmitted through the bottom of the bubble.
  const reflected = gradient(ctx.createRadialGradient(60, 92, 2, 56, 88, 41), [
    [0, caustic], [.4, light + 'b5'], [1, mid + '00'],
  ]);
  ellipse(ctx, reflected, 50, 50, 45.8, 45.8);
  ctx.beginPath();
  ctx.arc(50, 50, 41, .48, 1.59);
  ctx.strokeStyle = caustic + 'a0';
  ctx.lineWidth = 2.3;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function rainbow(ctx) {
  const stripe = gradient(ctx.createLinearGradient(18, 99, 81, 0), [
    [0, '#9922ff'], [.18, '#4053ff'], [.32, '#00d5ff'], [.46, '#01ea6a'],
    [.6, '#ffef00'], [.72, '#ff8c00'], [.85, '#ff244d'], [1, '#fc5db2'],
  ]);
  ellipse(ctx, stripe, 50, 50, 49, 49);
  const volume = gradient(ctx.createRadialGradient(48, 36, 0, 50, 50, 49), [
    [.5, '#ffffff00'], [.78, '#2c00900c'], [.94, '#420080a5'], [1, '#ffffffe6'],
  ]);
  ellipse(ctx, volume, 50, 50, 49, 49);
}

function sprite(color) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 192;
  const ctx = tile.getContext('2d');
  ctx.scale(1.92, 1.92);
  if (color === 'rainbow') rainbow(ctx);
  else marble(ctx, color);
  const gloss = gradient(ctx.createLinearGradient(48, 6, 53, 53), [
    [0, '#ffffff99'], [.68, '#ffffff12'], [1, '#ffffff00'],
  ]);
  ellipse(ctx, gloss, 49, 30, 38, 24, -.15);
  ellipse(ctx, '#ffffffa0', 31, 19, 16, 7.5, -.59);
  ellipse(ctx, '#fff', 31, 18, 13.7, 5.9, -.59);
  ellipse(ctx, '#fffffff5', 15, 34, 3.65, 4.9, .45);
  ellipse(ctx, '#ffffffab', 81, 72, 2.75, 5.9, .65);
  return tile;
}

// Optional high-contrast marks for people who have trouble distinguishing hues.
function mark(tile, color) {
  const copy = document.createElement('canvas');
  copy.width = copy.height = tile.width;
  const ctx = copy.getContext('2d');
  ctx.drawImage(tile, 0, 0);
  ctx.scale(1.92, 1.92);
  const shape = new Path2D([
    '', 'M50 71L32 52C22 36 42 28 50 40C58 28 78 36 68 52Z',
    'M50 30L72 68H28Z', 'M50 29L71 51L50 73L29 51Z',
    'M32 51A18 18 0 1 0 68 51A18 18 0 1 0 32 51Z', 'M33 34H67V68H33Z',
  ][color]);
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#2a175ad9';
  ctx.stroke(shape);
  ctx.fillStyle = '#ffffffcf';
  ctx.fill(shape);
  return copy;
}

const plain = [null, ...[1, 2, 3, 4, 5].map(sprite)];
const marked = plain.map((tile, i) => tile && mark(tile, i));
const prism = sprite('rainbow');
const fire = document.querySelector('#comet');

export function ball(color, symbols) {
  if (color === 'rainbow') return prism;
  if (color === 'fire') return fire;
  return (symbols ? marked : plain)[color];
}

export function icon(canvas, color, symbols) {
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(ball(color, symbols), 0, 0, size, size);
}
