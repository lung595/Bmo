// The voice dictionary: whisper's prompt within its limit, the replacements (whole words, case, accents), learning
// from corrections (twice, never a rewrite or a secret), the file (0600, broken or hand-edited), and the round trip
// through the daemon: the words go to whisper, what it heard comes back fixed, a correction sent is learned.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import {
  applyRules,
  type Dict,
  Dictionary,
  defaultDict,
  edit,
  learn,
  loadDict,
  looksSecret,
  PROMPT_BUDGET,
  promptOf,
  saveDict,
  swaps,
} from '../src/dictionary.ts';
import { echoed } from '../src/voice.ts';

const rules = (...pairs: [string, string][]) => pairs.map(([heard, written]) => ({ heard, written }));
const empty = (): Dict => ({ words: [], rules: [], seen: [], blocked: [] });

test('the prompt: the most used words, then the most recent, within whisper limit; the most used last', () => {
  const words = Array.from({ length: 120 }, (_, i) => ({ word: `mot${i}lexique`, uses: i % 7, at: i }));
  words.push({ word: 'BMO', uses: 50, at: 1 }, { word: 'Quickshell', uses: 0, at: 999 });
  const p = promptOf(words);
  const kept = p.split(', ');
  assert.ok(kept.length < words.length, 'not every word fits');
  // each word costs at most a token per 2 bytes and one for the comma, under whisper's 224
  assert.ok(kept.reduce((n, w) => n + Math.ceil(Buffer.byteLength(w) / 2) + 1, 0) <= PROMPT_BUDGET);
  assert.equal(kept.at(-1), 'BMO', 'the most used goes last, where whisper keeps it');
  for (const w of words.filter((w) => w.uses === 6)) assert.ok(kept.includes(w.word), w.word);
  assert.ok(!kept.includes('Quickshell') || kept.includes('mot6lexique'), 'uses before recency');
  // among equal uses, the recent ones stay
  const ties = promptOf(
    Array.from({ length: 80 }, (_, i) => ({ word: `nom${i}xx`, uses: 1, at: i })),
    40,
  ).split(', ');
  assert.deepEqual(ties, ['nom72xx', 'nom73xx', 'nom74xx', 'nom75xx', 'nom76xx', 'nom77xx', 'nom78xx', 'nom79xx']);
  assert.equal(promptOf([]), '');
  // the default words
  assert.equal(promptOf(defaultDict().words), 'Quickshell, DMS, niri, BMO');
});

test('replacements: whole words or phrases, any case, accents count, the written form exact', () => {
  const r = rules(['bimo', 'BMO'], ['pet', 'prout'], ['quick shell', 'Quickshell'], ['caf', 'X'], ['dollar', '$&$1']);
  assert.equal(applyRules('Bimo, allume la lumière. BIMO!', r), 'BMO, allume la lumière. BMO!');
  assert.equal(applyRules('bimon et abimo', r), 'bimon et abimo', 'never inside a longer word');
  assert.equal(
    applyRules('il pète, elle a pété, un pet', r),
    'il pète, elle a pété, un prout',
    'pet never touches pète',
  );
  assert.equal(applyRules('le café', r), 'le café', 'an accented letter is a letter');
  assert.equal(applyRules('mon Quick  Shell marche', r), 'mon Quickshell marche', 'a phrase, any spaces between');
  assert.equal(applyRules('un dollar', r), 'un $&$1', 'the written form as it is');
  // accents: a rule on an accented word matches it in any case and composed or not, never the plain letter
  const e = rules(['pète', 'PÈTE'], ['ete', 'été']);
  assert.equal(applyRules('Pète, PÈTE, pe\u{300}te, pete', e), 'PÈTE, PÈTE, PÈTE, pete');
  assert.equal(applyRules("l'ete est là, j'ai été", e), "l'été est là, j'ai été");
  // one pass, the longest first: a replacement is not replaced again
  assert.equal(applyRules('bmo dms', rules(['bmo', 'dms'], ['dms', 'X'], ['bmo dms', 'Y'])), 'Y');
  assert.equal(applyRules('bmo et dms', rules(['bmo', 'dms'], ['dms', 'X'])), 'dms et X');
  assert.equal(applyRules('rien', []), 'rien');
});

test('learning: the same swap twice makes a learned rule; once is not enough', () => {
  const d = empty();
  assert.equal(learn(d, 'dis bimo allume la lumière', 'dis BMO allume la lumière', 1), true);
  assert.deepEqual(d.rules, []);
  assert.deepEqual(d.seen, [{ heard: 'bimo', written: 'BMO', n: 1, at: 1 }]);
  // the same swap twice in one message counts once
  learn(d, 'bimo et bimo', 'BMO et BMO', 2);
  assert.deepEqual(d.rules, [{ heard: 'bimo', written: 'BMO', learned: true, at: 2 }]);
  assert.deepEqual(d.seen, []);
  // learned: it now applies
  assert.equal(applyRules('salut Bimo', d.rules), 'salut BMO');
  // a phrase: two words became one
  const p = empty();
  learn(p, 'ouvre quick shell', 'ouvre Quickshell', 1);
  learn(p, 'quick shell plante', 'Quickshell plante', 2);
  assert.deepEqual(p.rules, [{ heard: 'quick shell', written: 'Quickshell', learned: true, at: 2 }]);
});

test('learning: never a long rewrite, a secret, or grammar that depends on the sentence', () => {
  // more than half the words changed, a run of more than three, or other words altogether (a change of mind)
  assert.deepEqual(swaps('mets la musique un peu plus fort', 'baisse le volume de la radio'), []);
  assert.deepEqual(swaps('allume la lumière du salon', 'allume la grande lampe rouge du salon'), []);
  assert.deepEqual(swaps('allume la lumière du salon stp', 'allume la grosse lampe du bureau stp'), []);
  assert.deepEqual(swaps('ouvre nyiri et kwik shell', 'ouvre niri et Quickshell'), [
    ['nyiri', 'niri'],
    ['kwik shell', 'Quickshell'],
  ]);
  // a password or a key
  assert.deepEqual(swaps('mon mot de passe est hunter deux', 'mon mot de passe est hunter2!'), []);
  assert.deepEqual(swaps('la clé est sk ant', 'la clé est sk-ant-api03-abcdefghijklmnopqrstuv'), []);
  assert.equal(looksSecret('Tr0ub4dor&3'), true);
  assert.equal(looksSecret('Quickshell'), false);
  // a sentence's capital, accents alone, an ending, a short word
  assert.deepEqual(swaps('bonjour BMO', 'Bonjour BMO'), []);
  assert.deepEqual(swaps('il a faim. bonjour', 'il a faim. Bonjour'), []);
  assert.deepEqual(swaps('il va a Paris', 'il va à Paris'), []);
  assert.deepEqual(swaps('il pet fort', 'il pète fort'), [], 'pet / pète: the verb, never a rule');
  assert.deepEqual(swaps('son parti', 'sont partis'), []);
  assert.deepEqual(swaps('ca marche', 'ça marche'), []);
  // a name mid-sentence keeps its capital; an inserted word is not a swap
  assert.deepEqual(swaps('lance quickshell maintenant', 'lance Quickshell maintenant'), [['quickshell', 'Quickshell']]);
  assert.deepEqual(swaps('allume la lumière', 'allume vite la lumière'), []);
  // undoing a learned fix drops it
  const d = empty();
  d.rules.push({ heard: 'ces', written: 'ses', learned: true, at: 1 });
  learn(d, 'range ses affaires', 'range ces affaires', 2);
  assert.deepEqual(d.rules, []);
});

test('edits: words and replacements added first, no doubles, removed; a manual rule replaces a learned one', () => {
  const d = empty();
  assert.equal(edit(d, { addWord: '  Fedora ' }, 1), true);
  assert.equal(edit(d, { addWord: 'fedora' }, 2), false, 'a word once, any case');
  edit(d, { addWord: 'niri' }, 3);
  assert.deepEqual(
    d.words.map((w) => w.word),
    ['niri', 'Fedora'],
  );
  assert.equal(edit(d, { addWord: '???' }, 4), false, 'no letter, no word');
  assert.equal(edit(d, { addWord: 'x'.repeat(41) }, 4), false);
  d.rules.push({ heard: 'bimo', written: 'Bimo', learned: true, at: 1 });
  edit(d, { addRule: { heard: 'Bimo', written: 'BMO' } }, 5);
  assert.deepEqual(d.rules, [{ heard: 'Bimo', written: 'BMO', at: 5 }]);
  assert.equal(edit(d, { addRule: { heard: 'same', written: 'same' } }, 6), false);
  assert.equal(edit(d, { addRule: { heard: 'a\nb', written: 'c' } }, 6), true, 'a line break is a space');
  assert.equal(d.rules[0].heard, 'a b');
  edit(d, { removeRule: 'A B' }, 7);
  edit(d, { removeWord: 'FEDORA' }, 7);
  assert.deepEqual(
    d.rules.map((r) => r.heard),
    ['Bimo'],
  );
  assert.deepEqual(
    d.words.map((w) => w.word),
    ['niri'],
  );
});

test('a learned replacement the user removed stays removed: the same corrections never bring it back', () => {
  const d = empty();
  learn(d, 'ouvre nyiri', 'ouvre niri', 1);
  learn(d, 'lance nyiri', 'lance niri', 2);
  assert.deepEqual(d.rules, [{ heard: 'nyiri', written: 'niri', learned: true, at: 2 }]);
  edit(d, { removeRule: 'Nyiri' }, 3);
  assert.deepEqual(d.rules, []);
  assert.deepEqual(d.blocked, [{ heard: 'nyiri', written: 'niri' }]);
  for (const [i, t] of ['ouvre', 'lance', 'va sur'].entries()) learn(d, `${t} nyiri`, `${t} niri`, 4 + i);
  assert.deepEqual(d.rules, [], 'blocked, however many times it is corrected');
  assert.deepEqual(d.seen, []);
  // kept in the same file
  const f = join(tmpdir(), `bmo-dict-blocked-${process.pid}-${Date.now()}.json`);
  saveDict(d, f);
  assert.deepEqual(loadDict(f).blocked, [{ heard: 'nyiri', written: 'niri' }]);
  // a manual rule removed is not blocked, and the user may still add the blocked one by hand
  edit(d, { addRule: { heard: 'bimo', written: 'BMO' } }, 7);
  edit(d, { removeRule: 'bimo' }, 8);
  assert.equal(d.blocked.length, 1);
  edit(d, { addRule: { heard: 'nyiri', written: 'niri' } }, 9);
  assert.equal(applyRules('ouvre nyiri', d.rules), 'ouvre niri');
});

test('an e-mail address said aloud: a manual replacement writes it (the secret filter only stops learning)', () => {
  const events: any[] = [];
  const f = join(tmpdir(), `bmo-dict-mail-${process.pid}-${Date.now()}.json`);
  const dict = new Dictionary((e) => events.push(e), f);
  dict.edit({ addRule: { heard: 'jean dupont arobase gmail', written: 'jean.dupont@gmail.com' } });
  assert.deepEqual(events.at(-1).rules[0], { heard: 'jean dupont arobase gmail', written: 'jean.dupont@gmail.com' });
  assert.equal(dict.heard('Écris à Jean Dupont arobase Gmail.'), 'Écris à jean.dupont@gmail.com.');
  assert.equal(dict.heard('jean dupont arobase gmail, merci'), 'jean.dupont@gmail.com, merci');
  // learning still refuses it: a dictated address is never learned from a correction
  assert.deepEqual(swaps('écris à dupont', 'écris à dupont@gmail.com'), []);
});

test('the file: defaults without one, 0600, junk dropped, a broken one put aside', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-dict-'));
  const f = join(dir, 'dictionary.json');
  assert.deepEqual(loadDict(f), defaultDict());
  const d = defaultDict();
  learn(d, 'ouvre quick shell', 'ouvre Quickshell', 7);
  saveDict(d, f);
  assert.equal((await stat(f)).mode & 0o777, 0o600);
  assert.deepEqual(loadDict(f), d);
  await writeFile(
    f,
    JSON.stringify({
      words: [{ word: 'ok', uses: 'x' }, { word: '' }, 'junk', { word: 'y'.repeat(41) }],
      rules: [{ heard: 'a', written: 'b', learned: 'yes' }, { heard: 'c' }],
      seen: null,
    }),
  );
  assert.deepEqual(loadDict(f), {
    words: [{ word: 'ok', uses: 0, at: 0 }],
    rules: [{ heard: 'a', written: 'b', at: 0 }],
    seen: [],
    blocked: [],
  });
  await writeFile(f, '{ "words": [ oops');
  assert.deepEqual(loadDict(f), defaultDict());
  assert.equal(await readFile(f + '.broken', 'utf8'), '{ "words": [ oops');
});

test('whisper saying its whole word list back is dropped; a word of it said alone is kept', () => {
  assert.equal(echoed('Quickshell, DMS, niri, BMO.', 'Quickshell, DMS, niri, BMO'), true);
  assert.equal(echoed('BMO', 'Quickshell, DMS, niri, BMO'), false);
  assert.equal(echoed('niri, BMO', 'niri, BMO'), false, 'too short a list to tell');
});

const PWREC = `#!/usr/bin/env node
const b = Buffer.alloc(1280); for (let i = 0; i < 640; i++) b.writeInt16LE(Math.round(20000 * Math.sin(i / 3)), i * 2);
const t = setInterval(() => process.stdout.write(b), 40);
process.on('SIGINT', () => { clearInterval(t); process.exit(0); });
`;
// says what the dictionary would fix, and its prompt
const WHISPER = `#!/usr/bin/env node
const a = process.argv; console.log('salut bimo, ouvre quick shell [' + (a.includes('--prompt') ? a[a.indexOf('--prompt') + 1] : '') + ']');
`;

test('through the daemon: the words go to whisper, what it heard comes back fixed, a correction is learned', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-dv-'));
  await writeFile(join(dir, 'pw-record'), PWREC);
  await writeFile(join(dir, 'whisper'), WHISPER);
  await chmod(join(dir, 'pw-record'), 0o755);
  await chmod(join(dir, 'whisper'), 0o755);
  const env = {
    ...process.env,
    PATH: dir + ':' + process.env.PATH,
    XDG_RUNTIME_DIR: dir,
    XDG_CONFIG_HOME: dir,
    XDG_CACHE_HOME: dir,
    BMO_MODELS_DEV_URL: 'http://127.0.0.1:9/none',
    BMO_HISTORY: join(dir, 'history.json'),
    BMO_WHISPER: join(dir, 'whisper'),
  };
  const d = spawn(process.execPath, [join(import.meta.dirname, '../src/main.ts'), '--serve'], {
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  await new Promise((r) => d.stderr!.once('data', r));
  try {
    const c = createConnection(join(dir, 'heybmo.sock')).on('error', () => {});
    const lines = createInterface({ input: c });
    const next = (type: string) =>
      new Promise<any>((r) => {
        const f = (l: string) => {
          const e = JSON.parse(l);
          if (e.type === type) {
            lines.off('line', f);
            r(e);
          }
        };
        lines.on('line', f);
      });
    const send = (m: object) => c.write(JSON.stringify(m) + '\n');
    // on connect: the defaults
    const first = await next('dictionary');
    assert.deepEqual(first.words, ['BMO', 'niri', 'DMS', 'Quickshell']);
    assert.deepEqual(first.rules, rules(['bimo', 'BMO'], ['beemo', 'BMO']));
    send({ type: 'dictionary', addWord: 'Fedora' });
    assert.deepEqual((await next('dictionary')).words, ['Fedora', 'BMO', 'niri', 'DMS', 'Quickshell']);
    send({ type: 'listen', on: true, lang: 'fr' });
    // past the 0.3 s a transcription needs: each level is one 1280-byte frame, counted, not timed
    for (let i = 0; i < 10; i++) await next('level');
    send({ type: 'listen', on: false });
    const h = await next('heard');
    assert.equal(h.text, 'salut BMO, ouvre quick shell [Quickshell, DMS, niri, BMO, Fedora]');
    // the user fixes it twice before sending: learned, and every client hears of it
    for (const i of [1, 2])
      send({
        type: 'say',
        text: `salut BMO, ouvre Quickshell ${i}`,
        dictated: true,
        heard: `salut BMO, ouvre quick shell ${i}`,
      });
    const learned = await next('dictionary');
    assert.deepEqual(learned.rules[0], { heard: 'quick shell', written: 'Quickshell', learned: true });
    const saved = JSON.parse(await readFile(join(dir, 'heybmo', 'dictionary.json'), 'utf8'));
    assert.equal(saved.words.find((w: { word: string }) => w.word === 'BMO').uses, 1, 'BMO was heard');
    assert.equal((await stat(join(dir, 'heybmo', 'dictionary.json'))).mode & 0o777, 0o600);
    send({ type: 'dictionary', removeRule: 'quick shell' });
    assert.equal((await next('dictionary')).rules.length, 2);
    c.end();
  } finally {
    d.kill();
  }
});

test('the class keeps to its file', () => {
  const events: unknown[] = [];
  const f = join(tmpdir(), `bmo-dict-${process.pid}-${Date.now()}.json`);
  const dict = new Dictionary((e) => events.push(e), f);
  assert.equal(dict.heard('Beemo est là'), 'BMO est là');
  dict.edit({ addRule: { heard: 'niri', written: 'Niri' } });
  assert.equal(events.length, 1);
  assert.equal(dict.prompt().split(', ').at(-1), 'BMO');
});
