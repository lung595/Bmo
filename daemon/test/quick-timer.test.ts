// Timers without a model: the phrasings in French and English, the call each one makes to the one timer plugin the
// guides know (Sands), what BMO says from its answer and the state read back, and the reminder when there is none.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Guides, TargetGuide } from '../../shared/guides.ts';
import { type Call, durationOf, matchQuick, numberOf, setGuides } from '../src/quick.ts';

const SANDS: TargetGuide = {
  target: 'smartTimer',
  title: 'Sands 3.2.0 (DMS plugin smartTimer)',
  about: 'An hourglass timer for the bar',
  plugin: 'smartTimer',
  fns: [
    {
      name: 'start',
      args: [{ name: 'text', type: 'string' }],
      ret: 'string',
      doc: 'same syntax as the launcher',
      example: 'start "12 min pasta"',
    },
    { name: 'toggle', args: [], ret: 'string' },
    { name: 'pause', args: [], ret: 'string' },
    { name: 'resume', args: [], ret: 'string' },
    { name: 'undo', args: [], ret: 'string' },
    { name: 'stop', args: [], ret: 'string' },
    { name: 'add', args: [{ name: 'minutes', type: 'int' }], ret: 'string' },
    { name: 'snooze', args: [{ name: 'minutes', type: 'int' }], ret: 'string' },
    { name: 'clear', args: [], ret: 'string' },
    { name: 'list', args: [], ret: 'string' },
    { name: 'status', args: [], ret: 'string' },
  ],
  fails: ['No timer'],
  verify: 'status',
  live: true,
  from: 'doc',
};
const guides = (...targets: TargetGuide[]): Guides => ({
  v: 1,
  dms: true,
  targets: Object.fromEntries(targets.map((t) => [t.target, t])),
  commands: {},
  sources: {},
});
setGuides(() => guides(SANDS));

type T = { label: string; phase: string; remaining: number; total: number };
const status = (timers: T[]) =>
  JSON.stringify({
    count: timers.length,
    ringing: timers.some((t) => t.phase === 'ringing'),
    timers: timers.map((t, id) => ({ id, ...t })),
  });
type Answers = Record<string, { ok: boolean; text: string }>;
// a fake dms_ipc: each function answers as Sands would (the tool adds the status it read back after an action)
async function run(text: string, answers: Answers = {}) {
  const qk = matchQuick(text, 'auto', () => 0);
  if (!qk) return null;
  const calls: [string, Record<string, unknown>][] = [];
  const call: Call = async (tool, args) => {
    calls.push([tool, args]);
    return answers[String(args.function ?? tool)] ?? answers['*'] ?? { ok: true, text: 'OK' };
  };
  return { lang: qk.lang, out: await qk.run(call), calls };
}
const ipc = (fn: string, args: unknown[] = []) => ({ target: 'smartTimer', function: fn, args });
const strip = (calls: [string, Record<string, unknown>][] = []) =>
  calls.map(([tool, { why, ...a }]) => [tool, a] as [string, Record<string, unknown>]);

test('durations in words and digits, French and English, and the words left around them', () => {
  const cases: [string, number, string][] = [
    ['30 min pour les lasagnes', 1800, 'pour les lasagnes'],
    ['trente minutes', 1800, ''],
    ['1h30', 5400, ''],
    ['1 h 30 pour le rôti', 5400, 'pour le rôti'],
    ['une demi-heure', 1800, ''],
    ["un quart d'heure pour le thé", 900, 'pour le thé'],
    ['2 heures et demie', 9000, ''],
    ['vingt-cinq minutes', 1500, ''],
    ['an hour and a half', 5400, ''],
    ['10 minutes et 30 secondes', 630, ''],
    ['45 s', 45, ''],
    ['5m', 300, ''],
    ['twenty five minutes for the pasta', 1500, 'for the pasta'],
  ];
  for (const [text, secs, rest] of cases) assert.deepEqual(durationOf(text), { secs, rest }, text);
  assert.equal(durationOf('pour les lasagnes'), null);
  assert.equal(numberOf('vingt et un'), 21);
  assert.equal(numberOf('thirty'), 30);
  assert.equal(numberOf('beaucoup'), null);
});

test('the lasagnes: start with the label, never add; the reply reads the state Sands shows back', async () => {
  const back = status([{ label: 'Lasagnes', phase: 'running', remaining: 1800, total: 1800 }]);
  const r = await run('mets un minuteur de 30 minutes pour les lasagnes', {
    start: { ok: true, text: `Started: 30 min - Lasagnes\nRead back with status: ${back}` },
  });
  assert.equal(r?.lang, 'fr');
  assert.deepEqual(strip(r?.calls), [['dms_ipc', ipc('start', ['30 min lasagnes'])]]);
  assert.equal(r?.out?.screen, "C'est parti : 30 min pour les lasagnes.");
  assert.equal(r?.out?.say, 'Timer set! thirty minutes.');
  // the call says why, for the row and the card
  assert.equal(r?.calls[0][1].why, 'Start a 30 min timer for lasagnes.');
});

test('each timer order in French and English, and the call it makes', async () => {
  const cases: [string, 'fr' | 'en', ReturnType<typeof ipc>][] = [
    ['minuteur 30 min lasagnes', 'fr', ipc('start', ['30 min lasagnes'])],
    ['timer 30 min lasagnes', 'fr', ipc('start', ['30 min lasagnes'])],
    ['un minuteur de trente minutes', 'fr', ipc('start', ['30 min'])],
    ['timer 1h30', 'fr', ipc('start', ['1h30'])],
    ["lance un minuteur d'une demi-heure pour le riz", 'fr', ipc('start', ['30 min riz'])],
    ['BMO, peux-tu mettre un minuteur de 5 minutes stp', 'fr', ipc('start', ['5 min'])],
    ['mets-moi un chrono de 10 min', 'fr', ipc('start', ['10 min'])],
    ['set a 30 minute timer for the pasta', 'en', ipc('start', ['30 min pasta'])],
    ['timer for 10 min', 'en', ipc('start', ['10 min'])],
    ['set a timer for an hour and a half', 'en', ipc('start', ['1h30'])],
    ['start a timer for 45 seconds', 'en', ipc('start', ['45 s'])],
    ['rajoute 5 minutes', 'fr', ipc('add', [5])],
    ['ajoute une heure au minuteur', 'fr', ipc('add', [60])],
    ['enlève 2 minutes au minuteur', 'fr', ipc('add', [-2])],
    ['add 5 more minutes', 'en', ipc('add', [5])],
    ['take off 3 minutes from the timer', 'en', ipc('add', [-3])],
    ['arrête le minuteur', 'fr', ipc('stop')],
    ['stop the timer', 'en', ipc('stop')],
    ['annule tous les minuteurs', 'fr', ipc('clear')],
    ['cancel all timers', 'en', ipc('clear')],
    ['mets le minuteur en pause', 'fr', ipc('pause')],
    ['resume the timer', 'en', ipc('resume')],
    ['remets le minuteur', 'fr', ipc('undo')],
    ['undo the timer', 'en', ipc('undo')],
    ['snooze', 'en', ipc('snooze', [0])],
    ["repousse l'alarme de 10 minutes", 'fr', ipc('snooze', [10])],
  ];
  for (const [text, lang, call] of cases) {
    const r = await run(text);
    assert.ok(r, text);
    assert.equal(r.lang, lang, text);
    assert.deepEqual(strip(r.calls).at(-1), ['dms_ipc', call], text);
    assert.ok(r.out?.screen && r.out.say, text);
  }
});

test('how long is left: a question it answers itself, about a timer or a named one', async () => {
  const two = {
    ok: true,
    text: status([
      { label: 'Lasagnes', phase: 'running', remaining: 1234, total: 1800 },
      { label: 'Thé', phase: 'paused', remaining: 60, total: 180 },
    ]),
  };
  const none = { ok: true, text: status([]) };
  let r = await run('combien de temps il reste ?', { status: two });
  assert.deepEqual(strip(r?.calls), [['dms_ipc', ipc('status')]]);
  assert.equal(r?.out?.screen, 'Il reste 20:34 pour Lasagnes ; il reste 1:00 pour Thé (en pause).');
  assert.equal(r?.out?.say, 'twenty-one minutes left on the timer.');
  r = await run('il reste combien pour les lasagnes ?', { status: two });
  assert.equal(r?.out?.screen, 'Il reste 20:34 pour Lasagnes.');
  r = await run('how much time is left on the timer?', { status: two });
  assert.equal(r?.out?.screen, '20:34 left for Lasagnes; 1:00 left for Thé (paused).');
  // about something no timer is named after, or nothing running and no "timer" said: the model answers
  assert.equal((await run('combien de temps il reste pour le téléchargement', { status: two }))?.out, null);
  assert.equal((await run('combien de temps il reste ?', { status: none }))?.out, null);
  assert.equal((await run('où en est le minuteur ?', { status: none }))?.out?.screen, 'Aucun minuteur en cours.');
  // a ringing one
  r = await run('timer status', {
    status: { ok: true, text: status([{ label: 'Pasta', phase: 'ringing', remaining: 0, total: 600 }]) },
  });
  assert.equal(r?.out?.screen, 'Pasta is ringing!');
});

test('Sands said no: the words of its answer, never a done', async () => {
  let r = await run('rajoute 5 minutes', { add: { ok: false, text: 'FAILED: No timer\nNothing was done.' } });
  assert.equal(r?.out?.screen, 'Aucun minuteur en cours, rien à rallonger. Dis « minuteur 5 min » pour en lancer un.');
  r = await run('enlève 50 minutes', {
    add: { ok: false, text: 'FAILED: Not changed: taking time off stops at 0:10' },
  });
  assert.match(r?.out?.screen ?? '', /^Pas changé : un minuteur ne descend pas sous 0:10/);
  r = await run('stop the timer', { stop: { ok: false, text: 'FAILED: No timer' } });
  assert.equal(r?.out?.screen, 'No timer running.');
  r = await run('remets le minuteur', {
    undo: { ok: false, text: 'FAILED: Nothing to undo: a stopped timer can be brought back for 5 s' },
  });
  assert.equal(r?.out?.screen, 'Trop tard : un minuteur arrêté ne revient que dans les 5 s.');
  r = await run('minuteur 10 min', { start: { ok: false, text: 'FAILED: Not started: 4 timers at most. #limit' } });
  assert.equal(r?.out?.screen, "Je n'ai pas pu : Not started: 4 timers at most. #limit");
  // Sands said started but the state read back has no such timer running
  r = await run('minuteur 10 min pâtes', {
    start: { ok: true, text: `Started: 10 min - Pâtes\nRead back with status: ${status([])}` },
  });
  assert.match(r?.out?.screen ?? '', /^Sands dit qu'il a démarré, mais je ne le vois pas/);
  // a card said no
  r = await run('arrête le minuteur', { stop: { ok: false, text: 'Denied by the user.' } });
  assert.equal(r?.out?.screen, "D'accord, je n'y touche pas.");
});

test('the alarm: stopped when it rings, nothing stopped when nothing rings; snooze says for how long', async () => {
  const ringing = { ok: true, text: status([{ label: 'Pasta', phase: 'ringing', remaining: 0, total: 600 }]) };
  let r = await run("arrête l'alarme", { status: ringing, stop: { ok: true, text: 'Alarm stopped' } });
  assert.deepEqual(strip(r?.calls), [
    ['dms_ipc', ipc('status')],
    ['dms_ipc', ipc('stop')],
  ]);
  assert.equal(r?.out?.screen, 'Alarme arrêtée.');
  r = await run('stop the alarm', {
    status: { ok: true, text: status([{ label: 'Tea', phase: 'running', remaining: 60, total: 60 }]) },
  });
  assert.deepEqual(strip(r?.calls), [['dms_ipc', ipc('status')]]);
  assert.equal(r?.out?.screen, 'Nothing is ringing.');
  r = await run('snooze 10 minutes', { snooze: { ok: true, text: '{"snoozed":true,"minutes":10}' } });
  assert.equal(r?.out?.screen, 'Snoozed for 10 min.');
  r = await run('snooze', { snooze: { ok: false, text: 'FAILED: {"snoozed":false,"reason":"nothing is ringing"}' } });
  assert.equal(r?.out?.screen, 'Nothing is ringing.');
  // stop while a timer runs: it can come back for 5 s
  r = await run('arrête le minuteur', { stop: { ok: true, text: 'Timer cancelled' } });
  assert.equal(r?.out?.screen, 'Minuteur annulé. Dis « remets le minuteur » dans les 5 s pour le récupérer.');
});

test('no timer plugin, Sands off, DMS down: a reminder from systemd (the card shows it), then Sands on its card', async () => {
  setGuides(() => guides());
  try {
    let r = await run("mets un minuteur d'une demi-heure pour les lasagnes");
    assert.equal(r?.calls.length, 2);
    const [tool, args] = r?.calls[0] ?? [];
    assert.equal(tool, 'run_shell');
    assert.match(
      String(args?.command),
      /^systemd-run --user --unit=bmo-timer-[a-z0-9]+ --on-active=1800s --timer-property=AccuracySec=1s notify-send -u critical -a BMO 'lasagnes' '30 min écoulées'$/,
    );
    assert.equal(
      r?.out?.screen,
      "Pas de plugin minuteur : je t'envoie une notification dans 30 min pour les lasagnes. Sands est là : les prochains minuteurs coulent dans ta barre.",
    );
    // then Sands, from DMS's registry, on its own card
    assert.deepEqual(strip(r?.calls.slice(1)), [
      ['dms_ipc', { target: 'plugins', function: 'install', args: ['smartTimer'] }],
    ]);
    // the user said no on its card: the reminder alone; the registry failed: said so, in a sentence
    r = await run('mets un minuteur de 30 minutes', { install: { ok: false, text: 'Denied by the user.' } });
    assert.equal(r?.out?.screen, "Pas de plugin minuteur : je t'envoie une notification dans 30 min.");
    r = await run('timer 30 min', {
      install: {
        ok: false,
        text: 'FAILED: FATAL  go: Error installing plugin: network is unreachable. Nothing was installed. Say so plainly.',
      },
    });
    assert.equal(
      r?.out?.screen,
      "Pas de plugin minuteur : je t'envoie une notification dans 30 min. Sands ne s'est pas installé : FATAL  go: Error installing plugin: network is unreachable.",
    );
    // a quote in the label stays inside one argument
    const q = await run("timer 5 min thé d'Anna");
    assert.match(String(q?.calls[0][1].command), /'thé d'\\''Anna' '5 min écoulées'$/);
    // the other orders: plainly no plugin, nothing run
    assert.equal((await run('rajoute 5 minutes'))?.out?.screen, 'Pas de plugin minuteur ici.');
    assert.deepEqual((await run('stop the timer'))?.calls, []);
  } finally {
    setGuides(() => guides(SANDS));
  }
  let r = await run('minuteur 10 min', {
    start: { ok: false, text: 'FAILED: smartTimer is off or was removed (Target not found).' },
  });
  assert.deepEqual(
    strip(r?.calls).map(([t, a]) => `${t} ${a.function ?? ''}`.trim()),
    ['dms_ipc start', 'run_shell', 'dms_ipc enable'],
  );
  assert.deepEqual(r?.calls[2][1].args, ['smartTimer']);
  assert.equal(
    r?.out?.screen,
    "Sands est éteint : je t'envoie une notification dans 10 min. Sands est là : les prochains minuteurs coulent dans ta barre.",
  );
  r = await run('timer for 10 min', { start: { ok: false, text: 'FAILED: DMS is not running' } });
  assert.match(r?.out?.screen ?? '', /^DMS is not running: I will send you a notification in 10 min\./);
  // DMS down: no card for Sands, it could not work
  assert.equal(r?.calls.length, 2);
  // the reminder refused on its card
  r = await run('minuteur 10 min', {
    start: { ok: false, text: 'FAILED: DMS is not running' },
    run_shell: { ok: false, text: 'Denied by the user.' },
  });
  assert.equal(r?.out?.screen, "D'accord, je n'y touche pas.");
});

test("no guides yet (the daemon's first ones are being made): the model reads DMS itself, never a reminder", async () => {
  setGuides(() => null);
  try {
    for (const order of ['mets un minuteur de 30 minutes pour les lasagnes', 'rajoute 5 minutes', 'stop the timer']) {
      const r = await run(order);
      assert.equal(r?.out, null, order);
      assert.deepEqual(r?.calls, [], order);
    }
  } finally {
    setGuides(() => guides(SANDS));
  }
});

test('several timer plugins: the model asks which; an off one gives way to the one that runs', async () => {
  const other: TargetGuide = { ...SANDS, target: 'kitchenTimer', title: 'Kitchen timer', plugin: 'kitchenTimer' };
  setGuides(() => guides(SANDS, other));
  try {
    const r = await run('minuteur 10 min');
    assert.equal(r?.out, null);
    assert.deepEqual(r?.calls, []);
    setGuides(() => guides(SANDS, { ...other, live: false }));
    assert.deepEqual(strip((await run('minuteur 10 min'))?.calls), [['dms_ipc', ipc('start', ['10 min'])]]);
  } finally {
    setGuides(() => guides(SANDS));
  }
});

test('what stays for the model: a time of day, more numbers, not about a timer', async () => {
  for (const text of [
    'mets un minuteur à 18h',
    'set a timer until 6 pm',
    'timer 2 fois 10 min',
    'minuteur',
    'mets un minuteur',
    'pourquoi mon minuteur ne sonne pas ?',
    'il reste combien de batterie ?',
    'coupe le bluetooth dans 10 minutes',
    'rajoute du sel',
  ])
    assert.equal(
      matchQuick(text, 'auto', () => 0),
      null,
      text,
    );
  // a timer without a duration: one short question, nothing started
  const r = await run('mets un minuteur pour les lasagnes');
  assert.deepEqual(r?.calls, []);
  assert.equal(r?.out?.screen, 'Un minuteur de combien de temps ?');
});
