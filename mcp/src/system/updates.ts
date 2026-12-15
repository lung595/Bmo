// What an update changed, for install_updates' answer: the packages and the Flatpak apps read before and after and
// compared (dnf's own output is long and can be cut before its table), and what failed, read from the error lines.
import { run } from '../run.ts';

export type Result = 'updated' | 'installed' | 'removed' | 'failed';
export type Change = { name: string; from: string; to: string; result: Result };

// name and version, one per line; an app's version, else its commit (runtimes have none)
const RPM = ['-qa', '--qf', '%{NAME}\t%{VERSION}-%{RELEASE}\n'];
const APPS = ['list', '--columns=application,branch,version,active'];

// name -> version; a name installed more than once (the kernels) keeps them all, sorted
export function versions(text: string, flatpak = false): Map<string, string> {
  const all = new Map<string, string[]>();
  for (const line of text.split('\n')) {
    const f = line.trim().split('\t');
    if (f.length < 2 || !f[0]) continue;
    const [name, ver] = flatpak
      ? [f[1] && f[1] !== 'stable' ? `${f[0]} ${f[1]}` : f[0], f[2] || (f[3] ?? '').slice(0, 7)]
      : [f[0], f[1]];
    all.set(name, [...(all.get(name) ?? []), ver]);
  }
  return new Map([...all].map(([n, v]) => [n, v.sort().join(', ')]));
}

export async function snapshot(): Promise<{ rpm: Map<string, string>; apps: Map<string, string> }> {
  const [rpm, apps] = await Promise.all([
    run('rpm', RPM, { timeout: 30000 }),
    run('flatpak', APPS, { timeout: 30000 }),
  ]);
  return { rpm: versions(rpm.code === 0 ? rpm.out : ''), apps: versions(apps.code === 0 ? apps.out : '', true) };
}

export function diff(before: Map<string, string>, after: Map<string, string>): Change[] {
  const out: Change[] = [];
  for (const [name, to] of after) {
    const from = before.get(name);
    if (from === undefined) out.push({ name, from: '', to, result: 'installed' });
    else if (from !== to) out.push({ name, from, to, result: 'updated' });
  }
  for (const [name, from] of before) if (!after.has(name)) out.push({ name, from, to: '', result: 'removed' });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// dnf's transaction table ("Upgrading:" then " name arch version repo size"): what a failed transaction did not do
export function dnfPlanned(out: string, installed: Map<string, string>): Change[] {
  const rows: Change[] = [];
  let inside = false;
  for (const line of out.split('\n')) {
    if (
      /^(Upgrading|Installing|Installing dependencies|Installing weak dependencies|Downgrading|Reinstalling):$/.test(
        line,
      )
    )
      inside = true;
    else if (/^\S/.test(line)) inside = false;
    const m = inside ? /^ (\S+)\s+\S+\s+(\S+)\s+\S+/.exec(line) : null;
    if (m) rows.push({ name: m[1], from: installed.get(m[1]) ?? '', to: m[2], result: 'failed' });
  }
  return rows;
}

// flatpak's "Error: Failed to update app/org.foo.Bar/x86_64/stable: why" lines
export function flatpakFailed(out: string, installed: Map<string, string>): Change[] {
  return [...out.matchAll(/(?:Error|Warning): Failed to (?:update|install) (\S+?):? /g)].map((m) => {
    const name = m[1].includes('/') ? m[1].split('/')[1] : m[1];
    return { name, from: installed.get(name) ?? '', to: '', result: 'failed' };
  });
}

// The lines install_updates' answer ends with: one per change, tab-separated (quick.ts reads them back)
export const changeLines = (all: Change[]): string =>
  all.length ? `changes:\n${all.map((c) => [c.name, c.from, c.to, c.result].join('\t')).join('\n')}` : 'changes: none';
