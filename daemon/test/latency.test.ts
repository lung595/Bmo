// The output's latency read from PipeWire's report (pw-dump), on dumps cut to what is read: a wired sink counts in
// quanta and frames, a Bluetooth one in time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sinkLatency } from '../src/latency.ts';

const metadata = (name: string, o: Record<string, unknown>) => ({
  type: 'PipeWire:Interface:Metadata',
  props: { 'metadata.name': name },
  metadata: Object.entries(o).map(([key, value]) => ({ key, value })),
});
const sink = (id: number, name: string, input: object) => ({
  id,
  type: 'PipeWire:Interface:Node',
  info: {
    props: { 'media.class': 'Audio/Sink', 'node.name': name },
    params: { Latency: [{ direction: 'Input', ...input }, { direction: 'Output' }] },
  },
});
const usb = sink(52, 'alsa_output.usb', {
  minQuantum: 1,
  maxQuantum: 1,
  minRate: 1024,
  maxRate: 1024,
  minNs: 0,
  maxNs: 0,
});
const buds = sink(90, 'bluez_output.buds', {
  minQuantum: 0,
  maxQuantum: 0,
  minRate: 0,
  maxRate: 0,
  minNs: 18e7,
  maxNs: 22e7,
});
const dump = (def: string, settings: Record<string, unknown> = { 'clock.rate': 192000, 'clock.quantum': 1024 }) => [
  metadata('settings', settings),
  metadata('default', { 'default.audio.sink': { name: def } }),
  { id: 60, type: 'PipeWire:Interface:Node', info: { props: { 'media.class': 'Audio/Source', 'node.name': def } } },
  usb,
  buds,
];

test('the default output: a wired one a quantum and its period, a Bluetooth one the time it reports', () => {
  // this PC's interface: 1024 + 1024 frames at 192 kHz
  assert.equal(sinkLatency(dump('alsa_output.usb'))?.toFixed(2), '10.67');
  assert.equal(sinkLatency(dump('bluez_output.buds')), 200);
  // a quantum forced by the user counts instead of the default one
  const forced = { 'clock.rate': 48000, 'clock.quantum': 1024, 'clock.force-quantum': 256 };
  assert.equal(sinkLatency(dump('alsa_output.usb', forced))?.toFixed(2), '26.67');
});

test('a target node (BMO_VOICE_TARGET) by its name or its id; nothing without a sink that reports', () => {
  assert.equal(sinkLatency(dump('alsa_output.usb'), 'bluez_output.buds'), 200);
  assert.equal(sinkLatency(dump('alsa_output.usb'), '90'), 200);
  assert.equal(sinkLatency(dump('gone')), null);
  assert.equal(sinkLatency([]), null);
  assert.equal(
    sinkLatency([...dump('x'), { id: 7, info: { props: { 'media.class': 'Audio/Sink', 'node.name': 'x' } } }]),
    null,
  );
});
