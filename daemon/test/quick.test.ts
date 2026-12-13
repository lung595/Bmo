// Quick commands: which orders are done without a model and with which tool call, what stays for the model, the
// questions BMO asks when something is missing, and the honest words when a tool refuses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Call, clean, matchQuick, words } from '../src/quick.ts';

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
    ['passe le thème en sombre', 'run_shell', { command: 'dms ipc call theme dark', why: 'Switch the theme to dark.' }],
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
    'coupe le son',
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

test('a refused or failed tool is said as it is, never as done', async () => {
  assert.equal((await run('coupe le bluetooth', 'Denied by the user.'))?.out?.screen, "D'accord, je n'y touche pas.");
  assert.equal((await run('turn off bluetooth', 'Denied by the user.'))?.out?.screen, 'Okay, I left it alone.');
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
