// Timers without a model: the phrasings in French and English, the call each one makes to the one timer plugin the
// guides know (Sands), what BMO says from its answer and the state read back, and the reminder when there is none.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Guides, TargetGuide } from '../../shared/guides.ts';
import { type Call, durationOf, matchQuick, movePending, numberOf, pendingNow, setGuides } from '../src/quick.ts';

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
  // 4 × 20, not 4 + 20
  assert.equal(numberOf('quatre-vingt'), null);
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
  assert.equal(r?.out?.mood, 'proud');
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
    ['10 minute timer', 'en', ipc('start', ['10 min'])],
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
  assert.equal(r?.out?.mood, 'neutral');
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
  assert.equal(r?.out?.mood, 'sleepy');
  r = await run('snooze', { snooze: { ok: false, text: 'FAILED: {"snoozed":false,"reason":"nothing is ringing"}' } });
  assert.equal(r?.out?.screen, 'Nothing is ringing.');
  // stop while a timer runs: it can come back for 5 s
  r = await run('arrête le minuteur', { stop: { ok: true, text: 'Timer cancelled' } });
  assert.equal(r?.out?.screen, 'Minuteur annulé. Dis « remets le minuteur » dans les 5 s pour le récupérer.');
});

test('no timer plugin, Sands off, DMS down: a reminder from systemd (the card shows it), then Sands on its card', async () => {
  setGuides(() => guides());
  try {
    const no = { ok: false, text: 'Denied by the user.' };
    let r = await run("mets un minuteur d'une demi-heure pour les lasagnes", { install: no });
    assert.equal(r?.calls.length, 2);
    const [tool, args] = r?.calls[0] ?? [];
    assert.equal(tool, 'run_shell');
    assert.match(
      String(args?.command),
      /^systemd-run --user --unit=bmo-timer-[a-z0-9]+ --on-active=1800s --timer-property=AccuracySec=1s notify-send -u critical -a BMO 'lasagnes' '30 min écoulées'$/,
    );
    // then Sands, from DMS's registry, on its own card; the user said no: the reminder alone
    assert.deepEqual(strip(r?.calls.slice(1)), [
      ['dms_ipc', { target: 'plugins', function: 'install', args: ['smartTimer'] }],
    ]);
    assert.equal(
      r?.out?.screen,
      "Pas de plugin minuteur : je t'envoie une notification dans 30 min pour les lasagnes.",
    );
    // the registry failed: said so, in a sentence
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
    const q = await run("timer 5 min thé d'Anna", { install: no });
    assert.match(String(q?.calls[0][1].command), /'thé d'\\''Anna' '5 min écoulées'$/);
    // the other orders: plainly no plugin, nothing run
    assert.equal((await run('rajoute 5 minutes'))?.out?.screen, 'Pas de plugin minuteur ici.');
    assert.deepEqual((await run('stop the timer'))?.calls, []);
  } finally {
    setGuides(() => guides(SANDS));
  }
  let r = await run('minuteur 10 min', {
    start: { ok: false, text: 'FAILED: smartTimer is off or was removed (Target not found).' },
    enable: { ok: false, text: 'Denied by the user.' },
  });
  assert.deepEqual(
    strip(r?.calls).map(([t, a]) => `${t} ${a.function ?? ''}`.trim()),
    ['dms_ipc start', 'run_shell', 'dms_ipc enable'],
  );
  assert.deepEqual(r?.calls[2][1].args, ['smartTimer']);
  assert.equal(r?.out?.screen, "Sands est éteint : je t'envoie une notification dans 10 min.");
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

// A PC with no Sands running: the user's systemd timers and Sands as they answer. Sands comes once installed or turned
// on (`late`: its first answers say no target, a plugin just loaded); the card takes `card` ms of the clock
function pc(
  o: { card?: number; late?: number; refuse?: string; hidden?: boolean; stuck?: boolean; deny?: boolean } = {},
) {
  const units = new Map<string, number>();
  const timers: T[] = [];
  const calls: string[] = [];
  let here = false;
  let late = o.late ?? 0;
  const call: Call = async (tool, a) => {
    if (tool === 'run_shell') {
      const c = String(a.command);
      calls.push(
        c
          .split(' ')
          .slice(0, c.startsWith('systemd-run') ? 1 : 3)
          .join(' '),
      );
      const run = c.match(/^systemd-run --user --unit=(\S+) --on-active=(\d+)s /);
      if (run) {
        units.set(run[1], Number(run[2]));
        return { ok: true, text: `Running timer as unit: ${run[1]}.timer` };
      }
      const active = c.match(/^systemctl --user is-active (bmo-timer-\w+)\.timer$/);
      if (active) return units.has(active[1]) ? { ok: true, text: 'active' } : { ok: false, text: 'inactive' };
      const stop = c.match(/^systemctl --user stop (bmo-timer-\w+)\.timer$/);
      return stop && !o.stuck && units.delete(stop[1]) ? { ok: true, text: 'ok' } : { ok: false, text: 'failed' };
    }
    const fn = String(a.function);
    calls.push(`${a.target} ${fn}${fn === 'start' ? ` ${(a.args as string[])[0]}` : ''}`);
    if (a.target === 'plugins') {
      if (o.deny) return { ok: false, text: 'Denied by the user.' };
      now += o.card ?? 0;
      here = true;
      return { ok: true, text: 'Installed and on.' };
    }
    if (!here) return { ok: false, text: 'FAILED: smartTimer is off or was removed (Target not found).' };
    if (late-- > 0) return { ok: false, text: 'No DMS target "smartTimer". The targets: plugins.' };
    if (fn === 'status') return { ok: true, text: status(timers) };
    if (o.refuse) return { ok: false, text: `FAILED: ${o.refuse}. Nothing was done.` };
    // as Sands reads its launcher's syntax: "28 min lasagnes", "1h29 47 s rôti"
    const t = String((a.args as string[])[0]).match(/^(?:(\d+)h(\d\d)?)?\s*(?:(\d+) min)?\s*(?:(\d+) s)?\s*(.*)$/);
    const secs = t ? Number(t[1] ?? 0) * 3600 + Number(t[2] ?? 0) * 60 + Number(t[3] ?? 0) * 60 + Number(t[4] ?? 0) : 0;
    const label = t?.[5] ? t[5][0].toUpperCase() + t[5].slice(1) : 'Timer';
    if (secs && !o.hidden) timers.push({ label, phase: 'running', remaining: secs, total: secs });
    return { ok: true, text: `Started: ${label}\n\nRead back with status: ${status(timers)}` };
  };
  // Sands installed by hand, out of any chat
  const arrive = () => {
    here = true;
  };
  return { units, timers, calls, call, arrive };
}
let now = 0;
async function onPc(text: string, p: ReturnType<typeof pc>) {
  const real = Date.now;
  now = real();
  Date.now = () => now;
  try {
    return await matchQuick(text, 'auto', () => 0)?.run(p.call);
  } finally {
    Date.now = real;
  }
}

test('Sands installed or turned on while the reminder waits: the timer moves into it, then the reminder stops', async () => {
  setGuides(() => guides());
  try {
    // two minutes on the install card: 28 left, the same label, read back, then the systemd timer stopped
    let p = pc({ card: 120_000 });
    let out = await onPc('mets un minuteur de 30 minutes pour les lasagnes', p);
    assert.deepEqual(p.calls, [
      'systemd-run',
      'plugins install',
      'smartTimer start 28 min lasagnes',
      'systemctl --user stop',
    ]);
    assert.equal(p.units.size, 0);
    assert.deepEqual(
      p.timers.map((t) => [t.label, t.total]),
      [['Lasagnes', 1680]],
    );
    assert.equal(
      out?.screen,
      'Sands est installé et ton minuteur y est passé : il reste 28 min pour les lasagnes. Le rappel de secours est annulé.',
    );
    assert.equal(out?.say, 'Sands is here! twenty-eight minutes left in the hourglass.');
    assert.equal(out?.mood, 'proud');
    // Sands refuses the start, or does not show it read back, or the reminder will not stop: it stays, said why
    p = pc({ refuse: 'Too many timers' });
    out = await onPc('set a timer for 10 minutes for the tea', p);
    assert.equal(p.units.size, 1);
    assert.ok(!p.calls.some((c) => c.startsWith('systemctl')));
    assert.equal(
      out?.screen,
      'No timer plugin: I will send you a notification in 10 min for the tea. Sands is here, but the timer could not move into it (Too many timers): the reminder stays.',
    );
    p = pc({ hidden: true });
    out = await onPc('minuteur 10 min', p);
    assert.equal(p.units.size, 1);
    assert.match(out?.screen ?? '', /Sands est là, mais il ne montre pas le minuteur : le rappel reste\.$/);
    p = pc({ stuck: true });
    out = await onPc('minuteur 10 min', p);
    assert.equal(p.units.size, 1);
    assert.equal(p.timers.length, 1);
    assert.match(out?.screen ?? '', /le rappel de secours ne s'est pas arrêté : tu auras les deux\.$/);
    // the card took the whole timer: the reminder rings in a moment, nothing moves
    p = pc({ card: 590_000 });
    out = await onPc('minuteur 10 min', p);
    assert.deepEqual(p.calls.slice(1), ['plugins install']);
    assert.match(out?.screen ?? '', /Sands est là ; ton rappel sonne dans un instant, je le laisse\.$/);
  } finally {
    setGuides(() => guides(SANDS));
  }
  // Sands off, turned back on: its first answer says no target yet; past an hour the seconds go too
  const p = pc({ card: 13_000, late: 1 });
  const out = await onPc('minuteur 1h30 pour le rôti', p);
  assert.deepEqual(p.calls, [
    'smartTimer start 1h30 rôti',
    'systemd-run',
    'plugins enable',
    'smartTimer start 1h29 47 s rôti',
    'smartTimer start 1h29 47 s rôti',
    'systemctl --user stop',
  ]);
  assert.deepEqual(
    p.timers.map((t) => [t.label, t.total]),
    [['Rôti', 5387]],
  );
  assert.equal(p.units.size, 0);
  assert.equal(
    out?.screen,
    'Sands est rallumé et ton minuteur y est passé : il reste 1 h 30 pour le rôti. Le rappel de secours est annulé.',
  );
});

test('Sands installed later from DMS settings: the waiting reminder moves into it, with no chat; the gone one does not', async () => {
  setGuides(() => guides());
  // the reminders the tests before left waiting
  rmSync(join(String(process.env.XDG_DATA_HOME), 'heybmo', 'reminders.json'), { force: true });
  const logs: string[] = [];
  try {
    // the Sands card said no: the reminder waits for it
    const p = pc({ deny: true });
    let out = await onPc('mets un minuteur de 30 minutes pour les lasagnes', p);
    assert.equal(out?.screen, "Pas de plugin minuteur : je t'envoie une notification dans 30 min pour les lasagnes.");
    const unit = [...p.units.keys()][0];
    assert.deepEqual(
      pendingNow().map((x) => [x.unit, x.name]),
      [[unit, 'lasagnes']],
    );
    // a reminder the model made itself (run_shell systemd-run): never kept, never moved
    p.units.set('bmo-timer-model1', 600);
    // no timer plugin yet, or one still off: nothing tried, it still waits
    await movePending(p.call, (l) => logs.push(l));
    setGuides(() => guides({ ...SANDS, live: false }));
    await movePending(p.call, (l) => logs.push(l));
    assert.equal(pendingNow().length, 1);
    assert.equal(p.calls.length, 2);
    // Sands came: the guides see it, the reminder moves with the same checks, the systemd timer stops
    setGuides(() => guides(SANDS));
    p.arrive();
    await movePending(p.call, (l) => logs.push(l));
    assert.deepEqual(p.calls.slice(2, 3), ['systemctl --user is-active']);
    assert.match(p.calls[3], /^smartTimer start (29 min 5\d s|30 min) lasagnes$/);
    assert.deepEqual(p.calls.slice(4), ['systemctl --user stop']);
    assert.deepEqual([...p.units.keys()], ['bmo-timer-model1']);
    assert.deepEqual(
      p.timers.map((t) => t.label),
      ['Lasagnes'],
    );
    assert.equal(pendingNow().length, 0);
    assert.match(logs.at(-1) ?? '', new RegExp(`^bmo: reminder ${unit}: moved into smartTimer, 1[78]\\d\\d s left$`));
    // one stopped by the user meanwhile: nothing started; one try each, then the file forgets it
    setGuides(() => guides());
    const q = pc({ deny: true });
    out = await onPc('minuteur 10 min', q);
    q.units.clear();
    setGuides(() => guides(SANDS));
    q.arrive();
    await movePending(q.call, (l) => logs.push(l));
    assert.deepEqual(q.calls.slice(2), ['systemctl --user is-active']);
    assert.match(logs.at(-1) ?? '', /: gone, nothing to move$/);
    assert.equal(pendingNow().length, 0);
  } finally {
    setGuides(() => guides(SANDS));
  }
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
    'il reste combien de café ?',
    'coupe le bluetooth dans 10 minutes',
    'rajoute du sel',
    // a duration in two parts, or one it cannot add up: the model reads it right, never a shorter timer
    'minuteur 2 heures et quart pour le rôti',
    'set a timer for an hour and a quarter',
    'set a timer for three quarters of an hour',
    'minuteur 2 minutes et demie',
    'mets un minuteur de quatre-vingt minutes',
    "mets un minuteur de trois quarts d'heure",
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
