// Two runs of a perf script side by side: `node scripts/perf/compare.ts face-bench-baseline face-bench-v2`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from './common.ts';

const read = (n: string) => JSON.parse(readFileSync(join(DATA, n + '.json'), 'utf8'));
const [a, b] = [read(process.argv[2]), read(process.argv[3])];
// every number found at the same path in both, as "path: a -> b (change %)"
function walk(x: unknown, y: unknown, path: string) {
  if (typeof x === 'number' && typeof y === 'number') {
    const pct = x ? Math.round(((y - x) / x) * 1000) / 10 : 0;
    console.log(
      path.padEnd(48) + String(x).padStart(10) + ' -> ' + String(y).padEnd(10) + (pct > 0 ? '+' : '') + pct + ' %',
    );
  } else if (x && y && typeof x === 'object' && typeof y === 'object')
    for (const k of Object.keys(x))
      if (k in y && k !== 'at' && k !== 'rows' && k !== 'runs')
        walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], path ? path + '.' + k : k);
}
walk(a, b, '');
