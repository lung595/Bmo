import assert from 'node:assert/strict';
import { test } from 'node:test';
import { duckPlan, type SinkInput, type SourceOutput } from '../src/duck.ts';

const vol = (v: number) => ({ 'front-left': { value: v }, 'front-right': { value: v } });
const input = (index: number, properties: Record<string, string> = {}, corked = false): SinkInput => ({
  index,
  corked,
  properties,
  volume: vol(65536),
});
const sources = [
  { index: 53, name: 'alsa_output.pci.analog-stereo.monitor' },
  { index: 54, name: 'alsa_input.pci.analog-stereo' },
];
const rec = (source: number, binary: string): SourceOutput => ({
  index: 9,
  source,
  corked: false,
  properties: { 'application.process.binary': binary },
});

test('the music goes quieter, his own voice, a paused player and a loopback do not', () => {
  const inputs = [
    input(1, { 'application.name': 'feishin' }),
    input(2, { 'media.role': 'Assistant', 'media.name': 'BMO speaks' }),
    input(3, { 'node.virtual': 'true' }),
    input(4, {}, true),
  ];
  assert.deepEqual([...duckPlan(inputs, [], sources).keys()], [1]);
  assert.deepEqual(duckPlan(inputs, [], sources).get(1), [65536, 65536]);
  // a visualiser on a monitor, his ears or his tempo (pw-record): still no call
  assert.equal(duckPlan(inputs, [rec(53, 'cava'), rec(54, 'pw-record')], sources).size, 1);
});

test('nothing goes quieter in a call: a mic recorded by an app, or a phone role', () => {
  const music = input(1, { 'application.name': 'feishin' });
  assert.equal(duckPlan([music], [rec(54, 'Discord')], sources).size, 0);
  assert.equal(duckPlan([music, input(5, { 'media.role': 'phone' })], [], sources).size, 0);
});
