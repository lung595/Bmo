// The comic's balloons, checked without drawing them: a line is lettered by hand whatever its accents, set on rows
// that fit the panel, and the balloon is sized to hold them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capsWidth, spell } from '../../qml/face/lettering.mjs';
import { balloonLayout, wrap } from '../../qml/face/print.mjs';

// a canvas that only measures: the fallback font, 8 px a letter
const ctx = { font: '', measureText: (s: string) => ({ width: s.length * 8 }) };
const LINES = [
  "T'es en manque hein !",
  'Feeling needy, huh?',
  "Hé toi, tu viens souvent par ici ou c'est juste pour mes boutons ?",
  'Ça, c’est « l’été » à Noël… où ça ?',
];

test('balloon letters: French accents and punctuation have their strokes, what has none falls back to a font', () => {
  for (const l of LINES) assert.ok(spell(l), l);
  assert.equal(spell('É')?.[0][1]?.length, 1);
  assert.equal(spell('hello 😀'), null);
  assert.equal((balloonLayout(ctx, 'hello 😀 you', 196, 11.5) as any).drawn, false);
});

test('balloon rows: every row fits, none starts with a lone ! or ?, and the oval holds the text', () => {
  for (const l of LINES.concat(['Supercalifragilisticexpialidocious', 'OK'])) {
    const L: any = balloonLayout(ctx, l, 196, 11.5);
    assert.ok(L.rows.length >= 1 && L.rows.length <= 4, `${l}: ${L.rows.length} rows`);
    const E = 2.7;
    for (const [i, r] of L.rows.entries()) {
      assert.ok(r.w <= 196 + 1e-6, `${l}: a row ${r.w} wide`);
      assert.ok(!/^[!?:;]/.test(r.text), `${l}: a row starts with ${r.text[0]}`);
      assert.ok(Math.abs(capsWidth(r.sp) * (L.size / 6) - r.w) < 1e-6);
      // the row's corners are inside the oval
      const y = Math.abs(i - (L.rows.length - 1) / 2) * L.lineH + L.size / 2;
      assert.ok((r.w / 2 / L.a) ** E + (y / L.b) ** E < 1, `${l}: row ${i} leaves the balloon`);
    }
  }
});

test('wrap: as many rows as wanted, more only when the room needs them, evened out', () => {
  assert.deepEqual(wrap([60, 64, 45], 9, 196, 1), [[0, 1, 2]]);
  assert.deepEqual(wrap([60, 64, 45], 9, 196, 2), [[0], [1, 2]]);
  assert.equal(wrap([150, 150, 150], 9, 196, 1).length, 3);
});
