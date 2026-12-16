// How long the sound output holds a sound before it is heard, as PipeWire reports it: a wired one a few ms (its
// period and the graph's quantum), a Bluetooth one 0.1 to 0.3 s (its codec, and what the earphones say they add).
// BMO's mouth is timed on it (speech.ts), so it is asked again at each thing he says: the output may have changed.
import { exec } from '../../shared/exec.ts';

// pw-dump's objects -> the ms its output reports (the target node, else the default sink); null without one
// biome-ignore lint/suspicious/noExplicitAny: PipeWire's JSON, read field by field
export function sinkLatency(dump: any[], target?: string): number | null {
  const meta = (name: string) =>
    dump.find((o) => o.type?.endsWith('Metadata') && o.props?.['metadata.name'] === name)?.metadata ?? [];
  // biome-ignore lint/suspicious/noExplicitAny: as above
  const value = (of: string, key: string) => meta(of).find((m: any) => m.key === key)?.value;
  const name = target ?? value('default', 'default.audio.sink')?.name;
  const sink = dump.find((o) => {
    const p = o.info?.props;
    return p?.['media.class'] === 'Audio/Sink' && (p['node.name'] === name || String(o.id) === name);
  });
  if (!sink) return null;
  // shortcut: the graph's settings, not what it runs at this instant (a stream may ask for a shorter quantum): a
  // few ms off on a wired output, nothing on a Bluetooth one, which reports a time
  const setting = (key: string) => Number(value('settings', key));
  const quantum = setting('clock.force-quantum') || setting('clock.quantum') || 1024;
  const rate = setting('clock.force-rate') || setting('clock.rate') || 48000;
  // what is behind the sink's input: so many quanta, so many frames, so many ns, each from a least to a most
  // biome-ignore lint/suspicious/noExplicitAny: as above
  const l = sink.info.params?.Latency?.find((p: any) => p.direction === 'Input');
  if (!l) return null;
  const ms = (q = 0, frames = 0, ns = 0) => ((q * quantum + frames) / rate) * 1000 + ns / 1e6;
  const mean = (ms(l.minQuantum, l.minRate, l.minNs) + ms(l.maxQuantum, l.maxRate, l.maxNs)) / 2;
  return Math.min(Math.max(mean, 0), 1000);
}

// asks PipeWire, apart from the daemon's loop (pw-dump answers in about 7 ms); done is not called when it has no
// answer (no PipeWire, no sink)
export function measure(target: string | undefined, done: (ms: number) => void): void {
  exec('pw-dump', [], { timeout: 2000, maxBuffer: 1 << 26 }).then(({ error, out }) => {
    if (error) return;
    try {
      const ms = sinkLatency(JSON.parse(out), target);
      if (ms !== null) done(ms);
    } catch {
      // not JSON: as without an answer
    }
  });
}
