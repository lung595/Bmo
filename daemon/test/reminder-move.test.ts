// The reminder moved into Sands, end to end: a daemon in a sandbox with no timer plugin, a fake dms that installs
// Sands from its registry on the card, fake systemd-run and systemctl, and the real bmo-pc. "Timer 30 min lasagnes":
// the reminder from systemd (a card), Sands installed (a card), the timer started in Sands for the time left, read
// back, and only then the systemd timer stopped (no card: it is BMO's own). And when its card is said no to and
// Sands is installed later by hand, or turned back on in DMS's settings, the daemon sees it come and moves the
// reminder with no chat. No model answers.
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { type Client, type Daemon, type FakeServer, fakeOpenAI, startDaemon } from './fakes.ts';
import { makeDesk } from './guides-desk.ts';

// Sands is there once installed; its status shows the time the start asked ("29 min 59 s lasagnes")
const DMS = String.raw`here=$(dirname "$0")
# Sands off or not there: DMS has no such target
case "$*" in "ipc call smartTimer "*) [ -e "$here/installed" ] || { echo "Target not found."; exit 0; } ;; esac
case "$*" in
  "ipc show")
    printf 'target plugins\n  function enable(pluginId: string): string\n  function status(pluginId: string): string\n'
    ! [ -e "$here/installed" ] || printf 'target smartTimer\n  function start(text: string): string\n  function stop(): string\n  function status(): string\n' ;;
  "ipc call plugins status smartTimer") echo "PLUGIN_NOT_FOUND: smartTimer" ;;
  "plugins install smartTimer") touch "$here/installed"; echo "Installed smartTimer" ;;
  "ipc call plugins enable smartTimer") echo "PLUGIN_ENABLE_SUCCESS: smartTimer" ;;  "ipc call smartTimer start "*) printf '%s' "$5" > "$here/started"; echo "Started: Lasagnes" ;;
  "ipc call smartTimer status")
    t=$(awk '{t=0; for(i=1;i<NF;i++){ if($(i+1)=="min") t+=$i*60; if($(i+1)=="s") t+=$i }; print t}' "$here/started")
    echo "{\"count\":1,\"ringing\":false,\"timers\":[{\"id\":1,\"label\":\"Lasagnes\",\"phase\":\"running\",\"remaining\":$t,\"total\":$t}]}" ;;
esac
`;
// a unit is a file while it waits
const SYSTEMD_RUN = `#!/bin/sh
here=$(dirname "$0")
echo "systemd-run $*" >> "$here/systemd.log"
for a; do case "$a" in --unit=*) touch "$here/unit-$(echo "$a" | cut -d= -f2)" ;; esac; done
echo "Running timer as unit: x.timer"
`;
const SYSTEMCTL = `#!/bin/sh
here=$(dirname "$0")
echo "systemctl $*" >> "$here/systemd.log"
[ "$1 $2" = "--user is-active" ] && exec test -e "$here/unit-$(basename "$3" .timer)"
[ "$1 $2" = "--user stop" ] && rm "$here/unit-$(basename "$3" .timer)"
`;

let ai: FakeServer;
before(async () => {
  ai = await fakeOpenAI();
});
after(() => ai.close());

// a daemon with no timer plugin, the fakes in its bin, the cards answered as yes() says (their titles kept)
async function desk(
  yes: (title: string) => boolean,
  off = false,
): Promise<{ d: Daemon; c: Client; bin: string; asked: string[] }> {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-move-'));
  const bin = join(dir, 'bin');
  await mkdir(bin, { recursive: true });
  await writeFile(join(bin, 'systemd-run'), SYSTEMD_RUN);
  await writeFile(join(bin, 'systemctl'), SYSTEMCTL);
  await chmod(join(bin, 'systemd-run'), 0o755);
  await chmod(join(bin, 'systemctl'), 0o755);
  // the plugins folder the daemon watches, empty; or Sands there but off in DMS's settings
  await mkdir(join(dir, 'config', 'dms', 'plugins'), { recursive: true });
  if (off) {
    await cp(join((await makeDesk()).plugins, 'smartTimer'), join(dir, 'config', 'dms', 'plugins', 'smartTimer'), {
      recursive: true,
    });
    await writeFile(join(dir, 'config', 'dms', 'plugin_settings.json'), '{"smartTimer":{"enabled":false}}');
  }
  await mkdir(join(dir, 'config', 'heybmo'), { recursive: true });
  await writeFile(
    join(dir, 'config', 'heybmo', 'providers.json'),
    JSON.stringify({
      provider: 'openai',
      model: 'model-a',
      urls: { openai: `${ai.url}/v1/` },
      speed: { quick: true, profile: false, warm: false, routing: { on: false } },
    }),
  );
  const d = await startDaemon({
    dir,
    speed: true,
    dms: DMS,
    claude: '#!/bin/sh\nexit 1\n',
    extra: { BMO_GUIDES: 'on' },
  });
  // the guides the quick command reads (slower when every test runs at once)
  for (let i = 0; i < 800 && !d.log().includes('guides ready'); i++) await new Promise((r) => setTimeout(r, 25));
  assert.match(d.log(), /bmo: guides ready/);
  const c = await d.client();
  await c.next('config');
  c.send({ type: 'setKey', provider: 'openai', key: 'sk-test-0123456789' });
  await c.next('config');
  const asked: string[] = [];
  void (async () => {
    while (c.socket.readyState === 'open') {
      const a = await c.next('ask', 500).catch(() => null);
      if (a) {
        asked.push(a.title);
        c.send({ type: 'answer', id: a.id, yes: yes(a.title) });
      }
    }
  })();
  return { d, c, bin, asked };
}

test('the test client: a wait that timed out leaves the event it missed to the next wait', async () => {
  const d = await startDaemon();
  try {
    const c = await d.client();
    await c.next('config');
    await c.next('dictionary');
    // no config comes until something changes: this wait times out, as the cards' poll does between two cards
    await assert.rejects(c.next('config', 50));
    c.send({ type: 'setKey', provider: 'openai', key: 'sk-test-0123456789' });
    assert.equal((await c.next('config', 5000)).type, 'config');
  } finally {
    await d.stop();
  }
});

test('timer 30 min lasagnes with no Sands: the reminder, Sands installed on its card, the timer moved, the reminder stopped', async () => {
  ai.script([{ text: ['no model should answer'] }]);
  const { d, c, bin, asked } = await desk(() => true);
  try {
    const t0 = Date.now();
    c.send({ type: 'say', text: 'mets un minuteur de 30 minutes pour les lasagnes' });
    const done = await c.next('done', 30000);
    const ms = Date.now() - t0;
    assert.match(
      done.text,
      /^Sands est installé et ton minuteur y est passé : il reste 30 min pour les lasagnes\. Le rappel de secours est annulé\.$/,
    );
    const rows = done.cmds.map((x: any) => x.command);
    assert.equal(rows.length, 4);
    assert.match(rows[0], /^systemd-run --user --unit=bmo-timer-[a-z0-9]+ --on-active=1800s /);
    assert.equal(rows[1], 'dms plugins install smartTimer');
    assert.match(rows[2], /^dms ipc call smartTimer start '29 min 5\d s lasagnes'$/);
    const unit = rows[0].match(/--unit=(\S+)/)[1];
    assert.equal(rows[3], `systemctl --user stop ${unit}.timer`);
    assert.ok(done.cmds.every((x: any) => !x.failed));
    // two cards: the reminder and the install; Sands' start and the stop of BMO's own reminder ask nothing
    assert.deepEqual(asked, ['Bmo wants to run a command', 'Bmo wants to install a DMS plugin']);
    // the systemd timer is gone, stopped after the status read back
    assert.deepEqual(
      (await readdir(bin)).filter((f) => f.startsWith('unit-')),
      [],
    );
    const dmsLog = (await readFile(join(bin, 'dms.log'), 'utf8')).split('\n');
    assert.ok(
      dmsLog.indexOf('ipc call smartTimer status') > dmsLog.findIndex((l) => l.startsWith('ipc call smartTimer start')),
    );
    assert.equal(ai.seen.filter((s) => s.body?.stream).length, 0);
    console.error(`reminder moved into Sands: ${ms} ms`);
  } finally {
    await d.stop();
  }
});

test('its card said no, Sands installed later by hand: the daemon sees it come and moves the reminder, no chat', async () => {
  ai.script([{ text: ['no model should answer'] }]);
  const { d, c, bin, asked } = await desk((title) => !/install/.test(title));
  try {
    c.send({ type: 'say', text: 'mets un minuteur de 30 minutes pour les lasagnes' });
    const done = await c.next('done', 30000);
    assert.equal(done.text, "Pas de plugin minuteur : je t'envoie une notification dans 30 min pour les lasagnes.");
    assert.deepEqual(asked, ['Bmo wants to run a command', 'Bmo wants to install a DMS plugin']);
    const unit = done.cmds[0].command.match(/--unit=(\S+)/)[1];
    assert.deepEqual(
      (await readdir(bin)).filter((f) => f.startsWith('unit-')),
      [`unit-${unit}`],
    );
    // Sands from DMS's settings: its folder lands, DMS shows its target
    const t0 = Date.now();
    await cp(join((await makeDesk()).plugins, 'smartTimer'), join(d.dir, 'config', 'dms', 'plugins', 'smartTimer'), {
      recursive: true,
    });
    await writeFile(join(bin, 'installed'), '');
    const moved = new RegExp(`bmo: reminder ${unit} \\(lasagnes\\): moved into smartTimer, 1[78]\\d\\d s left`);
    for (let i = 0; i < 800 && !moved.test(d.log()); i++) await new Promise((r) => setTimeout(r, 25));
    assert.match(d.log(), moved);
    assert.deepEqual(
      (await readdir(bin)).filter((f) => f.startsWith('unit-')),
      [],
    );
    const dmsLog = (await readFile(join(bin, 'dms.log'), 'utf8')).split('\n');
    assert.ok(dmsLog.some((l) => /^ipc call smartTimer start (29 min \d+ s|30 min) lasagnes$/.test(l)));
    assert.ok((await readFile(join(bin, 'systemd.log'), 'utf8')).includes(`systemctl --user is-active ${unit}.timer`));
    // no chat: the history holds the one exchange, no new card
    const history = JSON.parse(await readFile(join(d.dir, 'history.json'), 'utf8'));
    assert.equal(history.history.length, 2);
    assert.equal(asked.length, 2);
    console.error(`reminder moved once Sands came by hand: ${Date.now() - t0} ms after its folder`);
  } finally {
    await d.stop();
  }
});

test("Sands there but off, its card said no, then turned on in DMS's settings: the reminder moves into it, no chat", async () => {
  ai.script([{ text: ['no model should answer'] }]);
  const { d, c, bin, asked } = await desk((title) => !/plugin on/.test(title), true);
  try {
    c.send({ type: 'say', text: 'mets un minuteur de 30 minutes pour les lasagnes' });
    const done = await c.next('done', 30000);
    assert.equal(done.text, "Sands est éteint : je t'envoie une notification dans 30 min pour les lasagnes.");
    assert.deepEqual(asked, ['Bmo wants to run a command', 'Bmo wants to turn a DMS plugin on']);
    const unit = done.cmds.find((x: any) => /^systemd-run/.test(x.command)).command.match(/--unit=(\S+)/)[1];
    const made = d.log().match(/bmo: guides ready/g)?.length;
    // Settings › Plugins: Sands on, DMS shows its target; the folder stays as it was
    const t0 = Date.now();
    await writeFile(join(bin, 'installed'), '');
    await writeFile(join(d.dir, 'config', 'dms', 'plugin_settings.json'), '{"smartTimer":{"enabled":true}}');
    const moved = new RegExp(`bmo: reminder ${unit} \\(lasagnes\\): moved into smartTimer, 1[78]\\d\\d s left`);
    for (let i = 0; i < 800 && !moved.test(d.log()); i++) await new Promise((r) => setTimeout(r, 25));
    assert.match(d.log(), moved);
    assert.equal(d.log().match(/bmo: guides ready/g)?.length, (made ?? 0) + 1, 'the guides made again once');
    assert.deepEqual(
      (await readdir(bin)).filter((f) => f.startsWith('unit-')),
      [],
    );
    const history = JSON.parse(await readFile(join(d.dir, 'history.json'), 'utf8'));
    assert.equal(history.history.length, 2);
    assert.equal(asked.length, 2);
    console.error(`reminder moved once Sands was turned on in DMS's settings: ${Date.now() - t0} ms after the write`);
  } finally {
    await d.stop();
  }
});
