// CPU of the shell (quickshell) and BMO's processes over 60 s in four states: BMO hidden, the Island open at rest,
// dancing to music (a silent track in mpv, seen through MPRIS), a reply streaming. Drives the running DMS with
// `dms ipc call heybmo` and runs its own daemon with BMO_VOICE_VOLUME=0, so nothing is heard.
// `node scripts/perf/shell-cpu.ts [label] [seconds]` writes docs/perf/data/shell-cpu-<label>.json.
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sleep, watch, writeData } from './common.ts';

export const GROUPS = {
  quickshell: /^qs\t.*dms-shell/,
  daemon: /^bmo\t/,
  'bmo-pc': /^bmo-pc\t/,
  workers: /^bmo-(voice|voice-lite|brain|ears|local-ai)\t/,
};
const ROOT = join(import.meta.dirname, '../..');
export const ipc = (...a: string[]) =>
  execFileSync('dms', ['ipc', 'call', 'heybmo', ...a], { encoding: 'utf8' }).trim();

// the user's history, kept aside while a run talks to BMO and put back after (keep() returns the restore)
const HISTORY = join(homedir(), '.local/share/heybmo/history.json');
export function keepHistory(): () => void {
  const saved = existsSync(HISTORY) ? readFileSync(HISTORY) : null;
  return () => {
    try {
      execFileSync('pkill', ['-x', 'bmo']);
    } catch {}
    if (saved) writeFileSync(HISTORY, saved, { mode: 0o600 });
  };
}

// a daemon of our own, silent; the chat connects to it instead of starting one
export async function silentDaemon(): Promise<ChildProcess> {
  try {
    execFileSync('pkill', ['-x', 'bmo']);
  } catch {}
  await sleep(500);
  const d = spawn('node', [join(ROOT, 'daemon/src/main.ts'), '--serve'], {
    env: { ...process.env, BMO_VOICE_VOLUME: '0' },
    stdio: 'ignore',
    detached: false,
  });
  await sleep(3000);
  return d;
}

// a silent track mpv plays (it speaks MPRIS) from an audio file, so BMO reads it as music and dances
export function music(): ChildProcess {
  const track = join(homedir(), '.cache/heybmo/perf-beat.flac');
  if (!existsSync(track))
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:beep_factor=4:d=600', track]);
  return spawn('mpv', ['--no-video', '--volume=0', '--loop', track], { stdio: 'ignore' });
}

if (import.meta.main) {
  const label = process.argv[2] ?? 'now';
  const secs = Number(process.argv[3] ?? 60);
  // a comma list to measure only some states (hidden,islandRest,dance,streaming)
  const only = process.argv[4]?.split(',');
  const want = (s: string) => !only || only.includes(s);
  const restore = keepHistory();
  const daemon = await silentDaemon();
  const out: Record<string, unknown> = {};
  try {
    ipc('hide');
    await sleep(3000);
    if (want('hidden')) out.hidden = await watch(GROUPS, secs);
    ipc('show');
    await sleep(5000);
    if (want('islandRest')) out.islandRest = await watch(GROUPS, secs);
    if (want('dance')) {
      const mpv = music();
      await sleep(8000);
      out.musicSeen = ipc('music');
      out.dance = await watch(GROUPS, secs);
      mpv.kill();
      await sleep(2000);
    }
    // a long reply from the brain in use, asked again while the window lasts
    let asking = true;
    const ask = async () => {
      while (asking)
        await new Promise((r) =>
          spawn('node', [join(ROOT, 'daemon/src/main.ts'), 'Raconte-moi une longue histoire de BMO, en 400 mots.'], {
            stdio: 'ignore',
          }).on('exit', r),
        );
    };
    const asked = want('streaming') ? ask() : Promise.resolve();
    await sleep(4000);
    if (want('streaming')) out.streaming = await watch(GROUPS, secs);
    asking = false;
    await asked;
    ipc('hide');
  } finally {
    daemon.kill();
    await sleep(1000);
    restore();
  }
  console.log(JSON.stringify(out, null, 1));
  await writeData('shell-cpu-' + label, out);
}
