// npm run levels — prints how the reference player fares on every round.
// Handy when tuning a level's ceiling profile or shot budget.
import {LEVEL_COUNT, STAR_MARKS, newRound, stars} from '../web/engine.js';
import {playLevel} from './solver.js';

const rows = [];
for (let level = 1; level <= LEVEL_COUNT; level++) {
  const start = newRound(level);
  const runs = ['novice', 'regular', 'power'].map(style => playLevel(level, 13.6, style, newRound));
  rows.push({
    level,
    bubbles: start.board.filter(Boolean).length,
    limit: start.moves,
    target: start.target,
    regular: `${runs[1].status === 'won' ? runs[1].moves + ' shots' : runs[1].status} · ${runs[1].score} · ${runs[1].stars}★`,
    novice: `${runs[0].status === 'won' ? runs[0].moves + ' shots' : runs[0].status} · ${runs[0].stars}★`,
    power: `${runs[2].status === 'won' ? runs[2].moves + ' shots' : runs[2].status} · ${runs[2].stars}★`,
  });
}
console.table(rows);
const won = rows.filter(r => !r.regular.includes('out') && !r.regular.includes('low')).length;
const total = rows.reduce((n, r) => n + Number.parseInt(r.regular.at(-2), 10), 0);
console.log(`\n${won}/${rows.length} levels cleared by the regular reference player, ${total}/${rows.length * 3} stars.`);
console.log(`Stars: ${stars(0, 100)} at 0, ${stars(90, 100)} at 90%, ${stars(100, 100)} at target, ${stars(STAR_MARKS[2] * 100, 100)} at ${STAR_MARKS[2] * 100}%.`);
