// The rizz gag: what brings it on (French and English, and what does not), the one-in-five roll, the line at
// the start of the reply, and the model's own line when it writes one.
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ServerEvent } from '../../shared/protocol.ts';
import { Approvals } from '../src/approvals.ts';
import { Conversation } from '../src/conversation.ts';
import type { Brains } from '../src/providers/hub.ts';
import { ownLine, RIZZ_LINES, RIZZ_NOTE, RIZZ_SAID, rizzGag, rizzTrigger } from '../src/rizz.ts';

const TRIGGERS: (readonly [string, 'update' | 'flirt', 'fr' | 'en' | null])[] = [
  ...[
    'mets à jour le système',
    'Mets le PC à jour stp',
    'BMO, mets-moi tout ça à jour !',
    'fais les mises à jour',
    'Fais les maj',
    'lance la mise à jour',
    "verifie s'il y a des mises a jour",
    'y a des mises à jour ?',
    'des mises à jour dispo ?',
    'mise à jour',
    'fais un update',
    'check les mises à jour',
  ].map((t) => [t, 'update', 'fr'] as const),
  ...[
    'check for updates',
    'Can you check for system updates?',
    'any updates?',
    'update my system',
    'upgrade the pc please',
    'install all the updates',
    'sudo dnf upgrade',
    'flatpak update',
    'Updates?',
  ].map((t) => [t, 'update', 'en'] as const),
  ...[
    "t'es trop beau",
    'T’es tellement mignon',
    'tu es vraiment magnifique',
    't es le meilleur',
    "t'es la meilleure",
    "je t'aime",
    "Je t'adore BMO",
    "j'te kiffe",
    'jtm',
    'épouse-moi',
    'tu veux sortir avec moi ?',
    'mon cœur',
    "t'es un amour",
    'tu me fais craquer',
    'je suis amoureuse de toi',
    "t'as de beaux yeux tu sais",
  ].map((t) => [t, 'flirt', 'fr'] as const),
  ...[
    "you're so cute",
    'You are the best',
    'ur cute',
    'you look gorgeous',
    'i love you',
    'ily',
    'will you marry me',
    'be my valentine',
    'hey cutie',
    "you're such a cutie",
    'I have a crush on you',
  ].map((t) => [t, 'flirt', 'en'] as const),
  ...['rizz', "t'as trop de rizz", 'unspoken rizz', 'the rizzler'].map((t) => [t, 'flirt', null] as const),
];

test('rizz: updates, compliments, flirts and "rizz", in French and in English', () => {
  for (const [t, kind, lang] of TRIGGERS) assert.deepEqual(rizzTrigger(t), { kind, lang }, t);
});

test('rizz: ordinary sentences bring nothing on', () => {
  for (const t of [
    'salut',
    'mets de la musique',
    'tu es où ?',
    'il est beau ce code',
    'elle est belle la vie',
    'la mise à jour de Firefox a planté hier',
    "j'ai mis à jour mon CV",
    'le système se met à jour tout seul',
    "je t'ai envoyé le fichier",
    "je t'aime pas",
    "elle t'aime bien",
    'quel est le meilleur moment ?',
    'tes fichiers sont beaux',
    'mon beau-frère arrive',
    'update the README',
    "I'll update you later",
    'the update broke my sound',
    'your CPU is hot',
    "you're wrong",
    'I love pizza',
    "I don't love you",
    'frizz',
    'best practices',
  ])
    assert.equal(rizzTrigger(t), null, t);
});

// a seeded generator, so the roll's count is the same at every run
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

test('rizz: one time in five, rolled in code, for every trigger', () => {
  assert.equal(rizzGag("t'es trop beau", 'fr', () => 0.199)?.lang, 'fr');
  assert.equal(
    rizzGag("t'es trop beau", 'fr', () => 0.2),
    null,
  );
  assert.equal(
    rizzGag('salut', 'fr', () => 0),
    null,
  );
  for (const t of ['mets à jour', "je t'aime", 'rizz']) {
    const rand = mulberry32(42);
    let n = 0;
    for (let i = 0; i < 10000; i++) if (rizzGag(t, 'fr', rand)) n++;
    // 2000 expected, sigma 40
    assert.ok(n > 1880 && n < 2120, `${t}: ${n}`);
  }
});

test("rizz: his line in the reply's language; a flirt half the time gets a line of the model's own", () => {
  const dice =
    (...r: number[]) =>
    () =>
      r.shift() ?? 0.9;
  assert.deepEqual(rizzGag('fais les mises à jour', 'auto', dice(0.1, 0.1)), { line: RIZZ_LINES.fr, lang: 'fr' });
  assert.deepEqual(rizzGag('update my system', 'fr', dice(0.1)), { line: RIZZ_LINES.en, lang: 'en' });
  assert.deepEqual(rizzGag("t'es trop beau", 'en', dice(0.1, 0.6)), { line: RIZZ_LINES.fr, lang: 'fr' });
  assert.deepEqual(rizzGag("t'es trop beau", 'en', dice(0.1, 0.4)), { line: null, lang: 'fr' });
  // "rizz" says no language: the setting's, else the message's words
  assert.equal(rizzGag('rizz', 'en', dice(0.1, 0.9))?.line, RIZZ_LINES.en);
  assert.equal(rizzGag('rizz', 'fr', dice(0.1, 0.9))?.line, RIZZ_LINES.fr);
  assert.equal(rizzGag('you are the one with the rizz', 'auto', dice(0.1, 0.9))?.line, RIZZ_LINES.en);
});

test("rizz: the model's own line, once whole", () => {
  assert.equal(ownLine("T'es accro à BMO, hein", false), null);
  assert.equal(ownLine("**T'es accro à BMO, hein ?**\nMerci !", false), "T'es accro à BMO, hein ?");
  assert.equal(ownLine("T'es accro à BMO ? Merci !", true), "T'es accro à BMO ?");
  assert.equal(ownLine(`${'bla '.repeat(20)}\nok`, false), '');
});

// a voice that says nothing
const silent = { warm() {}, begin: () => 'u', add() {}, end() {}, line() {}, stop() {}, close() {}, setEngine() {} };

// a conversation whose brain streams `reply` in small pieces and keeps what it was asked
async function open(rand: () => number, reply: string) {
  const evs: ServerEvent[] = [];
  const asked: string[] = [];
  const brain = {
    run: async (t: { text: string }, h: { delta: (s: string) => void }) => {
      asked.push(t.text);
      for (let i = 0; i < reply.length; i += 7) h.delta(reply.slice(i, i + 7));
      return { text: reply, tokensIn: 1, tokensOut: 1, cost: 0, window: 0 };
    },
    reset() {},
    forget: () => true,
    snapshot: () => ({}),
    close() {},
    setEngine() {},
  };
  const settings = {
    provider: 'claude',
    model: 'm',
    pins: [],
    failover: { on: false, chain: [] },
    speed: {
      quick: false,
      profile: false,
      routing: { on: false, small: { provider: 'claude', model: 'claude-haiku-5-5' } },
    },
  };
  const brains = {
    settings,
    current: () => ({ provider: 'claude', model: 'm' }),
    ready: () => true,
    info: () => ({ tools: true, vision: true, window: 0 }),
    tools: async () => false,
    vision: () => true,
    price: () => null,
    window: () => 0,
    menu: () => [],
    providers: () => [],
    overrides: () => ({}),
    brain: () => brain,
    snapshot: () => ({}),
    reset() {},
    close() {},
    setEngine() {},
  } as unknown as Brains;
  const file = join(await mkdtemp(join(tmpdir(), 'bmo-r-')), 'history.json');
  const conv = new Conversation(null, {
    broadcast: (e) => evs.push(e),
    approvals: new Approvals(() => {}),
    speaker: silent,
    touch: () => {},
    brains,
    historyFile: file,
    rand,
  });
  return { conv, evs, asked };
}

test("rizz: his line starts the reply at once, before the model's words, and stays in the history", async () => {
  const c = await open(() => 0.1, '<say>On it! Updates coming.</say>Je lance la mise à jour.');
  await c.conv.say('fais les mises à jour');
  const evs = c.evs.filter((e) => ['rizz', 'delta', 'done'].includes(e.type));
  assert.deepEqual(evs[0], { type: 'rizz', line: "T'es en manque hein !", said: RIZZ_SAID });
  assert.deepEqual(evs[1], { type: 'delta', text: "T'es en manque hein !\n\n" });
  const done = evs.at(-1) as { text: string };
  assert.equal(done.text, "T'es en manque hein !\n\nJe lance la mise à jour.");
  // the model got the message as it was
  assert.ok(c.asked[0].endsWith('fais les mises à jour'));
  assert.ok(!c.asked[0].includes(RIZZ_NOTE));
  const h = (c.conv.welcome()[0] as { messages: { role: string; text: string }[] }).messages;
  assert.equal(h.at(-1)?.text, done.text);
});

test("rizz: a flirt may get the model's own line, played once it is whole, said in English", async () => {
  const c = await open(
    () => 0.1,
    "<say>Somebody's smitten, huh? Thanks, friend!</say>T'es accro à BMO ou quoi ?\nMerci, c'est gentil.",
  );
  await c.conv.say("t'es trop beau");
  assert.ok(c.asked[0].includes(RIZZ_NOTE));
  const rizz = c.evs.filter((e) => e.type === 'rizz');
  assert.deepEqual(rizz, [{ type: 'rizz', line: "T'es accro à BMO ou quoi ?", said: "Somebody's smitten, huh?" }]);
  // the gag comes after the line's words, before the rest
  const i = c.evs.findIndex((e) => e.type === 'rizz');
  const before = c.evs
    .slice(0, i)
    .filter((e) => e.type === 'delta')
    .map((e) => (e as { text: string }).text);
  assert.ok(before.join('').includes('quoi ?\n'));
  assert.equal((c.evs.at(-1) as { text: string }).text, "T'es accro à BMO ou quoi ?\nMerci, c'est gentil.");
});

test('rizz: no roll, no gag, the reply untouched', async () => {
  const c = await open(() => 0.5, '<say>Thanks!</say>Merci !');
  await c.conv.say("t'es trop beau");
  assert.equal(c.evs.filter((e) => e.type === 'rizz').length, 0);
  assert.ok(!c.asked[0].includes(RIZZ_NOTE));
  assert.equal((c.evs.at(-1) as { text: string }).text, 'Merci !');
});
