// The comic's balloons and words, checked without drawing them: a line is lettered by hand whatever its accents, set
// on rows that fit the panel, the balloon is sized to hold them, and every word stays whole on the sheet.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fallMoment } from '../../qml/face/acts.mjs';
import { holdBetween } from '../../qml/face/dance.mjs';
import { capsWidth, lettering, spell, WORD_POP, wordPlace } from '../../qml/face/lettering.mjs';
import { ACT_MOMENTS } from '../../qml/face/moves.mjs';
import { balloonLayout, wrap } from '../../qml/face/print.mjs';
import { NAMES, plan } from '../../qml/face/skate.mjs';
import { MOMENTS } from '../../qml/face/swap-comic.mjs';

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

// a canvas that only keeps where the ink went: the strokes' points through the transforms, and half the pen around
function inkBox() {
  let m = [1, 0, 0, 1, 0, 0];
  let pts: number[][] = [];
  const stack: number[][] = [];
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const put = (x: number, y: number) => pts.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
  const ctx: any = {
    lineWidth: 1,
    save: () => stack.push(m.slice()),
    restore: () => {
      m = stack.pop() as number[];
    },
    translate: (x: number, y: number) => {
      m = [m[0], m[1], m[2], m[3], m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    },
    rotate: (a: number) => {
      const c = Math.cos(a);
      const s = Math.sin(a);
      m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, -m[0] * s + m[2] * c, -m[1] * s + m[3] * c, m[4], m[5]];
    },
    scale: (x: number, y: number) => {
      m = [m[0] * x, m[1] * x, m[2] * y, m[3] * y, m[4], m[5]];
    },
    beginPath: () => {
      pts = [];
    },
    moveTo: put,
    lineTo: put,
    stroke: () => {
      const pad = (ctx.lineWidth / 2) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
      for (const p of pts) {
        box.x0 = Math.min(box.x0, p[0] - pad);
        box.y0 = Math.min(box.y0, p[1] - pad);
        box.x1 = Math.max(box.x1, p[0] + pad);
        box.y1 = Math.max(box.y1, p[1] + pad);
      }
    },
  };
  return { ctx, box };
}

test('words: every panel word is whole on the sheet, at its biggest and whatever its shake', () => {
  // [text, x, y, size, turn] as the moments ask for them
  const words: any[] = Object.values(ACT_MOMENTS as any).map((mo: any) => mo.word);
  for (const kind of ['back', 'roll', 'head']) for (const dx of [1, -1]) words.push((fallMoment(kind, dx) as any).word);
  for (const n of NAMES) words.push((plan([n, n], -1) as any).moments[1].word, (plan([n], -1) as any).moments[0].word);
  for (let seed = 1; seed < 40; seed++)
    for (let b = 8; b < 200; b += 8) {
      const mo: any = holdBetween(seed, 0.5, b - 8, b, 110 / 60);
      if (mo) words.push(mo.word);
    }
  const songs = join(import.meta.dirname, '../../assets/voice/songs');
  for (const f of readdirSync(songs).filter((n) => n.endsWith('.json')))
    for (const p of JSON.parse(readFileSync(join(songs, f), 'utf8')).panels ?? [])
      for (const rot of [0.07, -0.07]) words.push([p[2], 160, 318, p[3] || 44, rot]);
  for (const mo of MOMENTS as any[]) if (mo.word) words.push(mo.word);
  words.push(['BZZT', 64, 92, 36, -0.16], ['SUPERCALIFRAGILISTIC !', 160, 318, 48, 0.07]);
  const texts = new Set(words.filter(Boolean).map((w) => w[0]));
  for (const t of ['HEY !', 'FLIP !', 'DANCE !', 'CLICK !', 'MERRY XMAS !', 'JINGLE !', 'FRONTSIDE 180 !'])
    assert.ok(texts.has(t), `no moment asks for ${t}`);
  for (const w of words.filter(Boolean)) {
    const [x, y, size] = wordPlace(w[0], w[1], w[2], w[3], w[4]) as number[];
    assert.ok(size <= w[3] + 1e-9);
    for (const pop of [1, WORD_POP])
      for (let n = 0; n < 12; n++) {
        const { ctx, box } = inkBox();
        lettering(ctx, w[0], x, y, size, w[4], '#ffffff', n, pop);
        assert.ok(
          box.x0 >= 1 && box.y0 >= 1 && box.x1 <= 319 && box.y1 <= 359,
          `${w[0]} (drawing ${n}, x${pop}): ${[box.x0, box.y0, box.x1, box.y1].map((v) => v.toFixed(1))}`,
        );
      }
  }
});
