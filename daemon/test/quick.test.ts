// Quick commands: which orders are done without a model and with which tool call, what stays for the model, the
// questions BMO asks when something is missing, and the honest words when a tool refuses.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { type Call, clean, matchQuick, OPENERS, opened } from '../src/quick.ts';
import { inWords as words } from '../src/say-block.ts';

// the first of a reply's lines, so the expected words are fixed
const first = () => 0;

const OUT: Record<string, string> = {
  'wifi list':
    'Wi-Fi enabled\nwlp1s0:wifi:connected:Maison\n*:Maison:78:WPA2\n :Livebox-1234:64:WPA2\n:Freebox-ABCD:51:WPA2',
  'bluetooth status':
    'Bluetooth powered: yes\nAA:BB:CC:DD:EE:01\tSony WH-1000XM5\tnot connected\t80%\nAA:BB:CC:DD:EE:02\tLogitech MX Master 3\tconnected\t55%',
  'audio_output list':
    '* alsa_output.pci-0000_0c_00.4.analog-stereo\tSpeakers\n  bluez_output.AA_BB_CC_DD_EE_01.1\tSony WH-1000XM5',
  'list_apps firefox': 'firefox\tFirefox',
  'list_apps studio': 'code\tVisual Studio Code\ncode-insiders\tVisual Studio Code Insiders',
};
// a fake bmo-pc: every call kept, the reads answered from OUT, the rest ok
function pc(fail?: string, ok = false) {
  const calls: [string, Record<string, unknown>][] = [];
  const call: Call = async (tool, args) => {
    calls.push([tool, args]);
    if (fail) return { ok, text: fail };
    return { ok: true, text: OUT[`${tool} ${args.action ?? args.query ?? ''}`.trim().toLowerCase()] ?? 'ok' };
  };
  return { calls, call };
}
async function run(text: string, fail?: string, ok = false) {
  const qk = matchQuick(text, 'auto', first);
  if (!qk) return null;
  const p = pc(fail, ok);
  const out = await qk.run(p.call);
  return { lang: qk.lang, out, calls: p.calls };
}

test('the orders done without a model, in French and English, and the call each one makes', async () => {
  const cases: [string, string, Record<string, unknown>][] = [
    ['coupe le bluetooth', 'bluetooth', { action: 'off' }],
    ['BMO, active le Bluetooth stp', 'bluetooth', { action: 'on' }],
    ['turn off bluetooth', 'bluetooth', { action: 'off' }],
    ['désactive le wifi', 'wifi', { action: 'off' }],
    ['mets le son à 30', 'volume', { action: 'set', value: 30 }],
    ['volume à 75 %', 'volume', { action: 'set', value: 75 }],
    ['set the volume to 20%', 'volume', { action: 'set', value: 20 }],
    ['monte le son', 'volume', { action: 'up' }],
    ['moins fort', 'volume', { action: 'down' }],
    ['mets la musique en pause', 'media_control', { action: 'pause' }],
    ['chanson suivante', 'media_control', { action: 'next' }],
    ['next track', 'media_control', { action: 'next' }],
    ['baisse la luminosité à 40 %', 'screen', { action: 'brightness', value: 40 }],
    ['active le mode nuit', 'screen', { action: 'night_on' }],
    ["passe en mode économie d'énergie", 'power_profile', { action: 'set', profile: 'power-saver' }],
    ['active le mode ne pas déranger', 'notifications', { action: 'dnd', on: true }],
    ['montre-moi les réglages audio', 'show_widget', { name: 'audio' }],
    ['fais un backflip', 'bmo_act', { move: 'backflip' }],
    ['fais 3 saltos arrière', 'bmo_act', { move: 'backflip', times: 3 }],
    ['fais une roue', 'bmo_act', { move: 'cartwheel' }],
    ['un peu moins fort', 'volume', { action: 'down' }],
    ['stop la musique', 'media_control', { action: 'pause' }],
    ['luminosité à 30%', 'screen', { action: 'brightness', value: 30 }],
    ['coupe les notifications', 'notifications', { action: 'dnd', on: true }],
    [
      'va sur le bureau 2',
      'run_shell',
      { command: 'niri msg action focus-workspace 2', why: 'Switch to workspace 2.' },
    ],
    ['passe le thème en sombre', 'dms_ipc', { target: 'theme', function: 'dark', why: 'Switch the theme to dark.' }],
    [
      'connecte-toi au wifi Livebox-1234 avec le mot de passe soleil42',
      'wifi',
      { action: 'connect', ssid: 'Livebox-1234', password: 'soleil42' },
    ],
  ];
  for (const [text, tool, args] of cases) {
    const r = await run(text);
    assert.ok(r, text);
    assert.deepEqual(r.calls.at(-1), [tool, args], text);
    assert.ok(r.out?.screen && r.out.say, text);
  }
});

test('everyday phrasings: pause, a volume to raise to, a step, the next song, an artist, the date', async () => {
  const calls = async (t: string) => (await run(t))?.calls;
  assert.deepEqual(await calls('mets pause'), [['media_control', { action: 'pause' }]]);
  assert.deepEqual(await calls('lance la musique'), [['media_control', { action: 'play' }]]);
  assert.deepEqual(await calls('monte le volume à 40'), [['volume', { action: 'set', value: 40 }]]);
  assert.deepEqual(await calls('volume à fond'), [['volume', { action: 'set', value: 100 }]]);
  assert.deepEqual(await calls('baisse un peu le volume'), [['volume', { action: 'down' }]]);
  assert.deepEqual(await calls('passe à la suivante'), [['media_control', { action: 'next' }]]);
  assert.deepEqual(await calls('joue un album au hasard de C418'), [['play_music', { kind: 'artist', name: 'C418' }]]);
  assert.deepEqual(await calls('mets du Daft Punk'), [['play_music', { kind: 'artist', name: 'Daft Punk' }]]);
  // a guess at an artist that finds nothing ("du jazz"): the model reads it
  assert.equal((await run('mets du jazz', 'Feishin has no album by "jazz".'))?.out, null);
  // mute toggles in DMS: read first, toggled only when needed
  assert.deepEqual(await calls('coupe le son'), [
    ['volume', { action: 'status' }],
    ['volume', { action: 'mute' }],
  ]);
  assert.deepEqual(await calls('remets le son'), [['volume', { action: 'status' }]]);
  assert.match((await run('on est quel jour ?'))?.out?.screen ?? '', /^On est le \p{L}+ \d+ \p{L}+ \d{4}\.$/u);
});

test('an app closed by name; no window of it, or "ferme la fenêtre": the model', async () => {
  let r = await run('ferme Firefox');
  assert.deepEqual(r?.calls, [['close_window', { app: 'Firefox' }]]);
  assert.equal(r?.out?.screen, 'Firefox fermé.');
  r = await run('quit feishin');
  assert.deepEqual(r?.calls, [['close_window', { app: 'feishin' }]]);
  r = await run('ferme Gimp', 'no open window of Gimp (list_windows shows them)');
  assert.equal(r?.out, null);
  assert.equal(matchQuick('ferme la fenêtre'), null);
  assert.equal(matchQuick('ferme le wifi')?.lang, 'fr');
});

test('a value is looked up first: the app, the headset, the output; the reply names it in the user language', async () => {
  let r = await run('ouvre Firefox');
  assert.deepEqual(r?.calls, [
    ['list_apps', { query: 'Firefox' }],
    ['open_app', { id: 'firefox' }],
  ]);
  assert.equal(r?.out?.screen, "J'ouvre Firefox.");
  r = await run('connecte mon casque bluetooth');
  assert.deepEqual(r?.calls.at(-1), ['bluetooth', { action: 'connect', address: 'AA:BB:CC:DD:EE:01' }]);
  assert.equal(r?.out?.screen, 'Sony WH-1000XM5 connecté.');
  r = await run('mets le son sur le casque');
  assert.deepEqual(r?.calls.at(-1), ['audio_output', { action: 'set', name: 'bluez_output.AA_BB_CC_DD_EE_01.1' }]);
  r = await run('play the sound through the speakers');
  assert.equal(r?.lang, 'en');
  assert.equal(r?.out?.screen, 'Sound goes to Speakers.');
});

test('something missing: one short question, and nothing changed', async () => {
  let r = await run('connecte-toi au wifi');
  assert.deepEqual(r?.calls, [['wifi', { action: 'list' }]]);
  assert.equal(r?.out?.screen, 'Quel réseau ? Je vois : Maison, Livebox-1234, Freebox-ABCD.');
  r = await run("connecte-toi au wifi Freebox-ABCD avec l'IP fixe 192.168.1.50");
  assert.deepEqual(r?.calls, []);
  assert.match(
    r?.out?.screen ?? '',
    /^Pour l'IP fixe 192\.168\.1\.50 sur Freebox-ABCD, quelle passerelle .*192\.168\.1\.1 ou 192\.168\.1\.254/,
  );
});

test('what stays for the model: questions, two orders, unknown words, an app it cannot pick', async () => {
  for (const text of [
    'pourquoi le bluetooth ne marche pas ?',
    'il reste combien de batterie ?',
    'coupe le bluetooth et ouvre firefox',
    'mets à jour le système',
    'fais une sauvegarde de mon dossier Documents',
    'raconte-moi une blague',
    'ouvre le fichier ~/notes.txt',
    'fais un gâteau',
    'coupe le son de firefox',
    // an order with more after it is not the plain order
    'monte le son de spotify',
    'coupe le bluetooth dans 10 minutes',
    'ne coupe pas le bluetooth',
    // bare words that may be about BMO himself
    'stop',
    'reprends',
  ])
    assert.equal(matchQuick(text, 'auto', first), null, text);
  assert.equal((await run('ouvre studio'))?.out, null);
  assert.equal((await run('connecte ma manette'))?.out, null);
});

// His songs: the song is what he says, so no line and no opener over it
test('asked to sing: the song named, or one at random; other things to sing stay for the model', async () => {
  const cases: [string, string, string][] = [
    ['chante jingle bells', 'jingle-bells', 'fr'],
    ['BMO, chante-moi Vive le vent', 'jingle-bells', 'fr'],
    ['sing we wish you a merry christmas', 'we-wish-you', 'en'],
    ['sing me Jingle Bells please', 'jingle-bells', 'en'],
    ['chante une chanson de Noël', 'random', 'fr'],
    ['chante une chanson', 'random', 'fr'],
    ['sing a christmas song', 'random', 'en'],
  ];
  for (const [text, song, lang] of cases) {
    const r = await run(text);
    assert.ok(r, text);
    assert.equal(r.lang, lang, text);
    assert.deepEqual(r.calls, [['bmo_sing', { song }]], text);
    // no opener either: nothing said over the song
    assert.equal(r.out?.say, '', text);
    assert.ok(r.out?.screen, text);
  }
  for (const text of [
    'chante la marseillaise',
    'sing happy birthday',
    'tu sais chanter ?',
    'chante jingle bells en rock',
  ])
    assert.equal(matchQuick(text, 'auto', first), null, text);
  assert.match((await run('chante jingle bells', "Bmo's Island is not running.", false))?.out?.screen ?? '', /./);
});

test('a refused or failed tool is said as it is, never as done', async () => {
  assert.equal((await run('coupe le bluetooth', 'Denied by the user.'))?.out?.screen, "D'accord, je n'y touche pas.");
  assert.equal((await run('turn off bluetooth', 'Denied by the user.'))?.out?.screen, 'Okay, I left it alone.');
  // a card nobody answered in time: nothing was done, said the same way, never as done
  assert.equal(
    (await run('turn off bluetooth', 'Nobody answered the card in time: nothing was done.'))?.out?.screen,
    'Okay, I left it alone.',
  );
  assert.equal(
    (await run('mets le son à 80', 'The user was adjusting this control and kept it at 40: they override you.', true))
      ?.out?.screen,
    "Tu as gardé ta valeur (40), je n'y touche plus.",
  );
  assert.equal(
    (await run('coupe le bluetooth', 'No default controller available'))?.out?.screen,
    "Je n'ai pas pu : No default controller available",
  );
});

test('each reply has a mood for the expressive voice: done, a question, a refusal, a failure', async () => {
  const mood = async (text: string, fail?: string) => (await run(text, fail))?.out?.mood;
  for (const [text, m] of [
    ['mets le son à 30', 'happy'],
    ['monte le son', 'excited'],
    ['baisse le son', 'neutral'],
    ['allume le bluetooth', 'happy'],
    ['coupe le bluetooth', 'neutral'],
    ['active le mode nuit', 'sleepy'],
    ['mode performance', 'excited'],
    ['fais un salto', 'excited'],
  ])
    assert.equal(await mood(text), m, text);
  // two headsets: which one?
  const two: Call = async () => ({
    ok: true,
    text: 'AA:BB:CC:DD:EE:01\tSony WH-1000XM5\tnot connected\nAA:BB:CC:DD:EE:02\tSony WF-1000XM4\tnot connected',
  });
  assert.equal((await matchQuick('connecte mon casque', 'fr', first)?.run(two))?.mood, 'question');
  assert.equal(await mood('coupe le bluetooth', 'Denied by the user.'), 'neutral');
  assert.equal(await mood('coupe le bluetooth', 'No default controller available'), 'sad');
});

test('now and then a cached opener ahead of a line that went well, as fits its mood', async () => {
  const at = async (r: number) => (await matchQuick('set the volume to 30', 'en', () => r)?.run(pc().call))?.say;
  assert.equal(await at(0.1), 'Okay! Volume at thirty percent!');
  assert.equal(await at(0.3), 'Done! Volume at thirty percent!');
  assert.equal(await at(0.5), 'BMO set the sound to thirty percent.', 'two times in three, none');
  // a test's 0 or 1 (BMO_RIZZ=off), a mood without openers, a line with its own interjection: none
  assert.equal(opened('Timer set!', ['Done!'], 0), 'Timer set!');
  assert.equal(opened('Timer set!', ['Done!'], 1), 'Timer set!');
  assert.equal(opened('Timer set!', [], 0.1), 'Timer set!');
  assert.equal(opened('Boop! Bluetooth is on.', ['Okay!'], 0.1), 'Boop! Bluetooth is on.');
  assert.equal(opened('Timer set!', ['Done!', 'All done!'], 0.2), 'All done! Timer set!');
  assert.equal((await matchQuick('coupe le bluetooth', 'en', () => 0.1)?.run(pc().call))?.say, 'Bluetooth is off!');
  // a failure (sad): Uh-oh! or Oops!, in place of its own "Oh no,"; a refusal (neutral) none
  const failing = async (r: number) =>
    (await matchQuick('coupe le bluetooth', 'en', () => r)?.run(pc('Nope').call))?.say;
  assert.equal(await failing(0.1), 'Uh-oh! BMO could not do it. It is on my screen.');
  assert.equal(await failing(0.3), 'Oops! BMO could not do it. It is on my screen.');
  assert.equal(await failing(0.5), 'Oh no, BMO could not do it. It is on my screen.');
  assert.equal(await failing(1), 'Oh no, BMO could not do it. It is on my screen.');
  assert.equal(
    (await matchQuick('coupe le bluetooth', 'en', () => 0.1)?.run(pc('Denied by the user.').call))?.say,
    'Okay, BMO left it alone.',
  );
  assert.equal(opened('Hmm, BMO cannot see the timer.', ['Uh-oh!'], 0.1), 'Hmm, BMO cannot see the timer.');
  assert.equal(opened('Too late, the sand is gone.', ['Uh-oh!', 'Oops!'], 0.2), 'Oops! Too late, the sand is gone.');
});

test("the openers are the voice's cached takes, shipped (speech-expressive.py's BARE)", () => {
  const py = readFileSync(join(import.meta.dirname, '../src/speech-expressive.py'), 'utf8');
  const bare = new Map([...py.matchAll(/^\s+"(\w+)": \("([^"]+)", "\w+"/gm)].map((m) => [m[2], m[1]]));
  for (const o of [...Object.values(OPENERS).flat(), 'Good news!']) {
    const tok = bare.get(o);
    assert.ok(tok, o);
    assert.ok(existsSync(join(import.meta.dirname, `../../assets/voice/expressive/hybrid-fish/${tok}_0.wav`)), o);
  }
});

test('the time, from the clock, with no tool', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 13, 14, 5).getTime() });
  const fr = await run('quelle heure est-il ?');
  assert.deepEqual(fr?.calls, []);
  assert.deepEqual(fr?.out, { screen: 'Il est 14 h 05.', say: 'It is two oh five!', mood: 'happy' });
  assert.equal((await run('What time is it?'))?.out?.screen, 'It is 2:05 pm.');
  assert.equal(
    (await matchQuick('il est quelle heure', 'fr', () => 0.1)?.run(pc().call))?.say,
    'Beep boop! It is two oh five!',
  );
  t.mock.timers.setTime(new Date(2026, 11, 13, 0, 0).getTime());
  assert.deepEqual((await run("what's the time"))?.out, {
    screen: 'It is 12:00 am.',
    say: "It is twelve o'clock!",
    mood: 'happy',
  });
});

test('Settings › Reply language wins over the language of the order', async () => {
  const qk = matchQuick('coupe le bluetooth', 'en', first);
  assert.equal(qk?.lang, 'en');
  assert.equal((await qk?.run(pc().call))?.screen, 'Bluetooth off.');
  assert.equal((await matchQuick('set the volume to 30', 'fr', first)?.run(pc().call))?.screen, 'Son à 30 %.');
  assert.equal(matchQuick('set the volume to 30', 'auto')?.lang, 'en');
});

test('the polite words around an order go; numbers are said in words', () => {
  assert.equal(clean('Hey BMO, peux-tu couper le son stp !'), 'couper le son');
  assert.equal(words(30), 'thirty');
  assert.equal(words(45), 'forty-five');
  assert.equal(words(7), 'seven');
  assert.equal(words(100), 'one hundred');
});

test('a reply has a few lines in his voice, picked at random, the order done the same', async () => {
  const seen = new Set<string>();
  const said = new Set<string>();
  for (const r of [0, 0.4, 0.8, 1]) {
    const { call, calls } = pc();
    const out = await matchQuick('coupe le bluetooth', 'fr', () => r)?.run(call);
    assert.deepEqual(calls, [['bluetooth', { action: 'off' }]]);
    assert.ok(out?.screen.includes('Bluetooth'), out?.screen);
    seen.add(out?.screen ?? '');
    said.add(out?.say ?? '');
  }
  assert.equal(seen.size, 3);
  assert.equal(said.size, 3);
  // rand() at 1 (BMO_RIZZ=off in the tests) is the first line, never past the end
  assert.equal((await matchQuick('mets le son à 30', 'fr', () => 1)?.run(pc().call))?.screen, 'Son à 30 %.');
  assert.equal(
    (await matchQuick('set the volume to 30', 'en', () => 0.99)?.run(pc().call))?.say,
    'There, thirty percent!',
  );
});

test('music by name: the album and its artist, a playlist, an artist, a song; the name of what plays', async () => {
  const cases: [string, Record<string, unknown>][] = [
    ["mets l'album Discovery de Daft Punk", { kind: 'album', name: 'Discovery', artist: 'Daft Punk' }],
    ['lance ma playlist chill', { kind: 'playlist', name: 'chill' }],
    ['BMO, joue la playlist chill de ce soir', { kind: 'playlist', name: 'chill de ce soir' }],
    ["mets l'artiste Air", { kind: 'artist', name: 'Air' }],
    ['mets la chanson One More Time', { kind: 'song', name: 'One More Time' }],
    ['play the album Discovery by Daft Punk', { kind: 'album', name: 'Discovery', artist: 'Daft Punk' }],
    ['play my chill playlist', { kind: 'playlist', name: 'chill' }],
    ['play the artist Air', { kind: 'artist', name: 'Air' }],
  ];
  for (const [text, args] of cases) {
    const r = await run(text, 'Playing album "Discovery" by Daft Punk on Feishin.', true);
    assert.deepEqual(r?.calls, [['play_music', args]], text);
  }
  const fr = await run(
    "mets l'album Discovery de Daft Punk",
    'Playing album "Discovery" by Daft Punk on Feishin.',
    true,
  );
  assert.deepEqual(fr?.out, {
    screen: 'Je lance « Discovery » (Feishin).',
    say: 'Here comes Discovery!',
    mood: 'excited',
  });
  const local = await run('play my chill playlist', 'Playing playlist "chill" on the music folder.', true);
  assert.equal(local?.out?.screen, 'Playing “chill” (your music folder).');
  const none = await run('lance ma playlist chill', 'Feishin found nothing for "chill".', false);
  assert.equal(none?.out?.mood, 'sad');
  assert.match(none?.out?.screen ?? '', /^Je n'ai pas pu : Feishin found nothing/);
  // a bare "mets X" is not one: the model reads it
  assert.equal(await run('mets Discovery'), null);
});
