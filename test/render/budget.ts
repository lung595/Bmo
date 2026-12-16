// The face's budget: the JS time per frame of each pose (scripts/perf/face-bench.ts), against the limits in
// budget.json, measured on the machine named there. Fails when a pose's mean (QML's clock counts whole ms: the
// mean of 90 frames is finer than their median) goes over its limit by more than
// 25 %. `node test/render/budget.ts`; with no limits yet (null) it only prints what it measured.
// shortcut: limits from one PC (an Arc B390 laptop, pinned to 2 performance cores): on another, the numbers say
// little; set BMO_BUDGET=skip there, or measure and write that PC's limits.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bench } from '../../scripts/perf/face-bench.ts';

const MARGIN = 1.25;
const file = join(import.meta.dirname, 'budget.json');
const budget: { machine: string; limits: Record<string, number> | null } = JSON.parse(readFileSync(file, 'utf8'));

if (process.env.BMO_BUDGET === 'skip') {
  console.log('face budget: skipped (BMO_BUDGET=skip)');
  process.exit(0);
}
const now: Record<string, number> = {};
for (const scale of [1, 2]) for (const [pose, r] of Object.entries(bench(scale))) now[`${pose}@${scale}`] = r.js.mean;
const over: string[] = [];
for (const [k, ms] of Object.entries(now)) {
  const limit = budget.limits?.[k];
  const line = `${k.padEnd(24)} ${ms.toFixed(2)} ms${limit === undefined ? '' : ` (limit ${limit} ms)`}`;
  console.log(line);
  if (limit !== undefined && ms > limit * MARGIN) over.push(line);
}
if (!budget.limits) console.log('face budget: no limits yet, nothing checked');
if (over.length) {
  console.error(`face budget: over the limit by more than 25 % (${budget.machine}):\n${over.join('\n')}`);
  process.exit(1);
}
