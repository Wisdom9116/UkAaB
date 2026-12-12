// Short synthesized chimes, no audio downloads. The context is opened only
// after a real interaction so Android's audio policy is respected.
let context;
let muted;

export function mute(value) {
  muted = value;
  if (value && context) context.suspend();
}

export function unlockAudio() {
  if (muted || !window.AudioContext) return;
  if (!context) context = new AudioContext();
  if (context.state === 'suspended') context.resume();
}

function tone(frequency, end, length, delay = 0, volume = .088) {
  const osc = context.createOscillator();
  const envelope = context.createGain();
  const t = context.currentTime + delay;
  osc.frequency.setValueAtTime(frequency, t);
  osc.frequency.exponentialRampToValueAtTime(end, t + length);
  envelope.gain.setValueAtTime(.0001, t);
  envelope.gain.linearRampToValueAtTime(volume, t + .009);
  envelope.gain.exponentialRampToValueAtTime(.0001, t + length);
  osc.connect(envelope).connect(context.destination);
  osc.start(t);
  osc.stop(t + length);
}

export function sound(name, count = 1) {
  if (muted || !context) return;
  switch (name) {
    case 'launch': tone(280, 770, .14); break;
    case 'bounce': tone(625, 940, .09); break;
    case 'stick': tone(315, 185, .14); break;
    case 'swap': tone(500, 365, .11); tone(495, 682, .14, .052); break;
    case 'pop':
      for (let i = 0; i < Math.min(count, 9); i++) {
        const pitch = [392, 494, 587, 659, 784, 988, 1174, 1319, 1568][i];
        tone(pitch * .85, pitch * 1.5, .17, .042 * i);
      }
      break;
    case 'won':
      [523, 659, 784, 1047, 988, 1047].forEach((f, i) => tone(f, f, .48, .105 * i, .13));
      break;
    case 'lost': [440, 330, 294].forEach((f, i) => tone(f, f * .94, .31, .154 * i)); break;
    default: tone(660, 880, .12);
  }
}
