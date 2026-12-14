// The reply's data blocks: tables, ```bars and ```gauge, cut out of the text the green screen shows; anything
// they cannot draw, malformed or still streaming, stays text. Then the reply drawn headless (BlocksProbe.qml, needs
// Qt 6's `qml`, skipped without it): `BMO_BLOCKS_OUT=<dir>` keeps its PNGs to look at.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { blocks as cut } from '../../qml/chat/exchanges.mjs';

const here = import.meta.dirname;
const QML = [process.env.QML_BIN, '/usr/lib64/qt6/bin/qml', '/usr/lib/qt6/bin/qml', '/usr/bin/qml6'].find(
  (p) => p && existsSync(p),
);

const blocks = (s: string, streaming = false): any[] => cut(s, streaming);
const bars = (b: { items: { label: string; value: number }[] }) => b.items.map((i) => [i.label, i.value]);

test('plain text stays one block', () => {
  assert.deepEqual(blocks('Hi friend!'), [{ kind: 'text', text: 'Hi friend!' }]);
});

test('a pipe table: header, alignment, numbers to the right, no backticks', () => {
  const b = blocks('Voici :\n| Process | RAM |\n|---|---|\n| `niri` | 1241 Mo |\n| qs | 926 Mo |\nVoilà.');
  assert.equal(b.length, 3);
  assert.deepEqual(b[1], {
    kind: 'table',
    head: ['Process', 'RAM'],
    align: ['left', 'right'],
    rows: [
      ['niri', '1241 Mo'],
      ['qs', '926 Mo'],
    ],
  });
  assert.equal(b[2].text, 'Voilà.');
});

test('bars: title, list marks and markdown off, thousands, decimal commas, units that mix', () => {
  const b = blocks(
    'Top RAM\n```bars\n# RAM\n- `firefox`: 1.2 GB\n**niri**: 1,241 MB\nopencode | 434,5 MB\nqs: 900\nnot a line\n```\nfin',
  );
  assert.equal(b[1].kind, 'bars');
  assert.equal(b[1].title, 'RAM');
  const MB = 1024 ** 2;
  assert.deepEqual(bars(b[1]), [
    ['firefox', 1.2 * 1024 * MB],
    ['niri', 1241 * MB],
    ['opencode', 434.5 * MB],
    ['qs', 900],
  ]);
  assert.equal(b[1].items[1].text, '1,241 MB', 'the value shows as written');
  assert.equal(b[2].text, 'not a line', 'a line it cannot read stays text');
  assert.equal(b[3].text, 'fin');
});

test('bars: at most 8', () => {
  const lines = Array.from({ length: 11 }, (_, i) => `p${i}: ${100 - i}`).join('\n');
  assert.equal(blocks('```bars\n' + lines + '\n```')[0].items.length, 8);
});

test('gauges: used/max with a unit on either side, percentages, clamped; the rest stays text', () => {
  const b = blocks(
    '```gauge\nDisk /: 120/500 GB\nRAM: 12 GiB/32 GiB\nSwap: 512 MiB/2 GiB\nBattery: 72 %\nOver: 9/3\nBad: 3/0\nCPU: 65 °C\n```',
  );
  assert.deepEqual(
    b[0].items.map((i: { label: string; share: number }) => [i.label, i.share]),
    [
      ['Disk /', 0.24],
      ['RAM', 0.375],
      ['Swap', 0.25],
      ['Battery', 0.72],
      ['Over', 1],
    ],
  );
  assert.deepEqual(b[1], { kind: 'text', text: 'Bad: 3/0\nCPU: 65 °C' });
});

test('a block with nothing to draw stays text', () => {
  assert.deepEqual(blocks('Hmm\n```bars\n# Top\nno numbers here\n```'), [
    { kind: 'text', text: 'Hmm' },
    { kind: 'text', text: '# Top\nno numbers here' },
  ]);
});

test('streaming: a block shows its whole lines only, an opening fence waits; done, the last line counts', () => {
  assert.deepEqual(bars(blocks('```bars\nniri: 1241\nqs: 9', true)[0]), [['niri', 1241]]);
  assert.deepEqual(bars(blocks('```bars\nniri: 1241\nqs: 9')[0]), [
    ['niri', 1241],
    ['qs', 9],
  ]);
  assert.deepEqual(blocks('Look\n```ba', true), [{ kind: 'text', text: 'Look' }]);
  assert.deepEqual(blocks('Look\n```gauge\n# Disks\nDisk /: 12', true), [{ kind: 'text', text: 'Look' }]);
  // the same fence once the reply is done is plain text
  assert.equal(blocks('Look\n```ba')[0].text, 'Look\n```ba');
});

test('other code blocks stay in the text (copyable)', () => {
  const b = blocks('Run:\n```sh\nfree -h\n```');
  assert.equal(b.length, 1);
  assert.equal(b[0].kind, 'text');
});

test('the reply draws headless: text, bars, gauges and tables, cut mid-stream or malformed', { skip: !QML }, () => {
  const out = process.env.BMO_BLOCKS_OUT ?? mkdtempSync(join(tmpdir(), 'bmo-blocks-'));
  try {
    const run = spawnSync(
      QML!,
      // the stubs: its text (ChatText) copies through Quickshell and reads M3E's tokens from DMS's theme
      [
        '-I',
        join(here, 'stubs'),
        join(here, 'BlocksProbe.qml'),
        '--',
        pathToFileURL(join(here, '../../qml/chat/ReplyBody.qml')).href,
        out,
      ],
      {
        env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', QT_FORCE_STDERR_LOGGING: '1' },
        encoding: 'utf8',
        timeout: 60000,
      },
    );
    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(run.stderr, /Error|Warning|warning/, run.stderr);
    const drawn = new Map<string, { height: number; parts: string[]; ligatures: number }>();
    for (const m of run.stderr.matchAll(/BLOCK (.*)/g)) {
      const r = JSON.parse(m[1]);
      drawn.set(r.name, r);
    }
    assert.equal(drawn.size, 13, run.stderr);
    for (const [name, r] of drawn) {
      assert.ok(r.height > 20, `${name}: ${r.height} px`);
      // VT323's "fi" ligature would draw "firefox" as "ﬁrefox"
      assert.equal(r.ligatures, 0, `${name}: texts with the ligature on`);
    }
    assert.deepEqual(drawn.get('narrow')?.parts, ['text', 'bars', 'text', 'gauge', 'text', 'table']);
    assert.deepEqual(drawn.get('stream-cut')?.parts, ['text', 'bars']);
    assert.deepEqual(drawn.get('stream-fence')?.parts, ['text']);
    assert.deepEqual(drawn.get('malformed')?.parts, ['text', 'gauge', 'text', 'text']);
    // a narrow screen wraps the table's long cells instead of hiding them
    assert.ok((drawn.get('narrow')?.height ?? 0) > (drawn.get('table-long')?.height ?? 0) * 3);
    assert.equal(readdirSync(out).filter((f) => f.endsWith('.png')).length, 13);
  } finally {
    if (!process.env.BMO_BLOCKS_OUT) rmSync(out, { recursive: true, force: true });
  }
});
