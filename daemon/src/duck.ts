// The media go quieter while BMO speaks, never paused, and come back after: each playing stream (pactl, PipeWire's
// Pulse side) to DUCK of its volume, then to what it was, unless the user moved it meanwhile. Not during a call (a
// stream recording a microphone, or one with a phone or communication role): the call stays as it was.
import { execFile } from 'node:child_process';

// pactl's volumes are cubic: 0.6 of one is about -13 dB, under his voice without losing the music
const DUCK = 0.6;
const CALL_ROLES = ['phone', 'communication'];

type Props = Record<string, string | undefined>;
export type SinkInput = {
  index: number;
  corked: boolean;
  properties: Props;
  volume: Record<string, { value: number }>;
};
export type SourceOutput = { index: number; source: number; corked: boolean; properties: Props };
export type Source = { index: number; name: string };

// the streams to lower and to what, or none in a call. Left out: his own voice (the Assistant role) and virtual
// loopbacks (they carry the other streams, BMO's too); a mic recorded by anything but pw-record (his ears and his
// tempo) is a call, a sink's monitor (a visualiser) is not
export function duckPlan(inputs: SinkInput[], outputs: SourceOutput[], sources: Source[]): Map<number, number[]> {
  const monitors = new Set(sources.filter((s) => s.name.endsWith('.monitor')).map((s) => s.index));
  const role = (p: Props) => (p['media.role'] ?? '').toLowerCase();
  const call =
    inputs.some((i) => CALL_ROLES.includes(role(i.properties))) ||
    outputs.some(
      (o) =>
        !o.corked &&
        !monitors.has(o.source) &&
        o.properties['application.process.binary'] !== 'pw-record' &&
        o.properties['stream.capture.sink'] !== 'true',
    );
  const out = new Map<number, number[]>();
  if (call) return out;
  for (const i of inputs) {
    if (i.corked || role(i.properties) === 'assistant' || i.properties['node.virtual'] === 'true') continue;
    out.set(
      i.index,
      Object.values(i.volume).map((v) => v.value),
    );
  }
  return out;
}

const pactl = (...args: string[]) =>
  new Promise<string>((res, rej) => execFile('pactl', args, { timeout: 3000 }, (e, out) => (e ? rej(e) : res(out))));
const list = async <T>(what: string): Promise<T[]> => JSON.parse(await pactl('-f', 'json', 'list', what));
const setVol = (i: number, vals: number[]) => pactl('set-sink-input-volume', String(i), ...vals.map(String));

// the streams lowered: their volume before, and the one set
const lowered = new Map<number, { before: number[]; set: number[] }>();
let want = false;
let chain = Promise.resolve();

// on: he starts speaking; off: he stopped. Called again with the same value, nothing happens
export function duck(on: boolean): void {
  if (on === want || process.env.BMO_DUCK === 'off') return;
  want = on;
  chain = chain.then(on ? lower : restore).catch(() => {});
}

async function lower(): Promise<void> {
  const [inputs, outputs, sources] = await Promise.all([
    list<SinkInput>('sink-inputs'),
    list<SourceOutput>('source-outputs'),
    list<Source>('sources'),
  ]);
  for (const [i, before] of duckPlan(inputs, outputs, sources)) {
    const set = before.map((v) => Math.round(v * DUCK));
    await setVol(i, set).then(
      () => lowered.set(i, { before, set }),
      () => {},
    );
  }
}

async function restore(): Promise<void> {
  const now = new Map(
    (await list<SinkInput>('sink-inputs')).map((i) => [i.index, Object.values(i.volume).map((v) => v.value)]),
  );
  for (const [i, { before, set }] of lowered) {
    // moved by the user while he spoke, or gone: left as it is
    if (now.get(i)?.join() === set.join()) await setVol(i, before).catch(() => {});
  }
  lowered.clear();
}
