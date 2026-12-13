// The composer's slash commands (qml/chat/slash.mjs): what the field's text lists, and what Enter and Tab do;
// then the real menu and composer with the keyboard (tst_slash.qml, Qt's qmltestrunner, skipped without it).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CHOICES, COMMANDS, menuOf, pick, startOf, tab } from '../../qml/chat/slash.mjs';

const here = import.meta.dirname;
const RUNNER = [
  process.env.QMLTESTRUNNER,
  '/usr/lib64/qt6/bin/qmltestrunner',
  '/usr/lib/qt6/bin/qmltestrunner',
  '/usr/bin/qmltestrunner-qt6',
].find((p) => p && existsSync(p));

const all = COMMANDS.map((c: any) => c.name);
const names = (text: string, hidden: string[] = []) =>
  menuOf(text, hidden)?.items.map((i: any) => i.name ?? i.setting + ':' + i.value);

test('"/" lists every command the chat has, the word typed filters them', () => {
  assert.deepEqual(names('/'), all);
  assert.equal(all.at(-1), 'clear', 'the one that erases comes last');
  assert.deepEqual(names('/', ['dico', 'settings']), ['new', 'model', 'lang', 'voice', 'look', 'clear']);
  assert.deepEqual(names('/l'), ['lang', 'look']);
  assert.deepEqual(names('/LO'), ['look']);
  assert.deepEqual(names('/new'), ['new']);
  assert.deepEqual(names('/new '), ['new']);
  // a hidden command is not there, even typed whole
  assert.deepEqual(menuOf('/dico', ['dico']), { command: '', items: [], unknown: '/dico' });
});

test('a text that is not a command has no menu: it is sent as it is', () => {
  for (const t of ['', 'hello', ' /new', '/new idea', '/home/me', '/été', '/new\nmore', '/look x', '/ hi', '//'])
    assert.equal(menuOf(t), null, t);
});

test('a /word no command has says so: "No commands match", and nothing to pick', () => {
  for (const [t, word] of [
    ['/zzz', '/zzz'],
    ['/modl', '/modl'],
    ['/Zzz hello', '/zzz'],
    ['/lang fr', '/lang'],
  ]) {
    const hidden = t === '/lang fr' ? ['lang'] : [];
    assert.deepEqual(menuOf(t, hidden), { command: '', items: [], unknown: word }, t);
  }
});

test('a command with choices lists them after a space, filtered by each word', () => {
  assert.deepEqual(names('/voice '), ['voice:off', 'voice:dictation', 'voice:always']);
  assert.deepEqual(names('/lang fr'), ['bothLangs:fr', 'chatLang:fr', 'voiceLang:fr']);
  assert.deepEqual(names('/lang both'), ['bothLangs:fr']);
  assert.deepEqual(names('/lang dict en'), ['voiceLang:en']);
  assert.deepEqual(names('/lang reply'), ['chatLang:fr', 'chatLang:en', 'chatLang:auto']);
  assert.deepEqual(names('/look spider'), ['motion:spiderverse']);
  assert.equal(menuOf('/lang de'), null);
  assert.equal(menuOf('/look ')?.command, 'look');
});

test('Enter runs a command or opens its choices, a choice runs with its setting; Tab writes, never runs', () => {
  const at = (text: string, name: string) => {
    const m = menuOf(text);
    return [m, m!.items.find((i: any) => (i.name ?? i.value) === name)];
  };
  assert.deepEqual(pick(...at('/n', 'new')), { run: 'new', setting: '', value: '' });
  // /model has no choices here: Enter opens the model menu (Chat.qml), Tab writes it
  assert.deepEqual(pick(...at('/mo', 'model')), { run: 'model', setting: '', value: '' });
  assert.deepEqual(tab(...at('/mo', 'model')), { text: '/model ' });
  assert.deepEqual(tab(...at('/n', 'new')), { text: '/new ' });
  assert.deepEqual(pick(...at('/la', 'lang')), { text: '/lang ' });
  assert.deepEqual(tab(...at('/la', 'lang')), { text: '/lang ' });
  assert.deepEqual(pick(...at('/lang ', 'en')), { run: 'lang', setting: 'chatLang', value: 'en' });
  // the first row: French for replies and dictation at once
  assert.equal(menuOf('/lang ')?.items[0].label, 'French for both');
  assert.deepEqual(pick(...at('/lang ', 'fr')), { run: 'lang', setting: 'bothLangs', value: 'fr' });
  assert.deepEqual(tab(...at('/voice al', 'always')), { text: '/voice always' });
  assert.deepEqual(tab(...at('/lang dict', 'en')), { text: '/lang dictation en' });
  // /clear erases at the first Enter, with no second level
  assert.deepEqual(pick(...at('/cl', 'clear')), { run: 'clear', setting: '', value: '' });
  assert.deepEqual(tab(...at('/cl', 'clear')), { text: '/clear ' });
  assert.deepEqual(names('/clear '), ['clear']);
});

test('Tab on a choice writes a text that lists that choice alone, and Enter on it runs it', () => {
  for (const command of Object.keys(CHOICES)) {
    const menu = menuOf('/' + command + ' ');
    for (const item of menu!.items) {
      const { text } = tab(menu, item);
      const again = menuOf(text);
      assert.deepEqual(again?.items, [item], text);
      assert.deepEqual(pick(again, again!.items[0]), { run: command, setting: item.setting, value: item.value }, text);
    }
  }
  assert.equal(tab(menuOf('/lang ')!, menuOf('/lang ')!.items[0]).text, '/lang both fr');
});

test('the menu starts on the choice in use, else on the first row', () => {
  const now = { chatLang: 'fr', voiceLang: 'auto', bothLangs: '', voice: 'always', motion: 'nope' };
  assert.equal(startOf(menuOf('/lang '), now), 1, 'Reply language: Français');
  assert.equal(startOf(menuOf('/lang '), { ...now, voiceLang: 'fr', bothLangs: 'fr' }), 0, 'French for both');
  assert.equal(startOf(menuOf('/lang dict'), now), 2, 'Dictation language: Auto');
  assert.equal(startOf(menuOf('/voice '), now), 2);
  assert.equal(startOf(menuOf('/look '), now), 0, 'none in use: the first');
  assert.equal(startOf(menuOf('/'), now), 0, 'the commands: the first');
  assert.equal(startOf(null, now), 0);
});

test('/dico shows in the chat: Chat.qml has openDictionary(), which its menu looks for', () => {
  const chat = readFileSync(join(here, '../../qml/chat/Chat.qml'), 'utf8');
  assert.match(chat, /function openDictionary\(\)/);
  assert.match(chat, /hidden: "openDictionary" in chat \? \[\] : \["dico"\]/);
});

test('the menu with the keyboard: filter, Up and Down, Tab, Enter, Esc, a click; Space still talks', {
  skip: !RUNNER,
}, () => {
  mkdirSync(join(here, 'out'), { recursive: true });
  const run = spawnSync(RUNNER!, ['-import', join(here, 'stubs'), '-input', join(here, 'tst_slash.qml')], {
    env: { ...process.env, QT_QPA_PLATFORM: 'offscreen' },
    encoding: 'utf8',
    timeout: 60000,
  });
  const out = run.stdout + run.stderr;
  assert.equal(run.status, 0, out);
  assert.match(out, /Totals: \d+ passed, 0 failed/, out);
});
