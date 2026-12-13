// The history cleared: every copy of the conversations goes (copies.ts), in a fake home with fake Claude Code
// folders, while what BMO keeps of the user, the other projects and claude's memory/ stay; then through the daemon,
// with a fake claude that writes its transcript like the real one (its last lines as it quits) and an AI SDK brain
// whose reply the clear cuts.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { BRAIN_DIR } from '../src/config.ts';
import { eraseCopies, places, projectFolder } from '../src/copies.ts';
import { logged } from '../src/log.ts';
import { type FakeServer, fakeOpenAI, startDaemon } from './fakes.ts';

const ID = (n: number) => `0000000${n}-aaaa-4bbb-8ccc-dddddddddddd`;

// files with their text, folders made as needed
async function lay(root: string, files: Record<string, string>): Promise<void> {
  for (const [p, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, p)), { recursive: true });
    await writeFile(join(root, p), text);
  }
}
const left = (root: string, paths: string[]) => paths.filter((p) => existsSync(join(root, p)));

test("claude's name for a project's folder, as it is on disk", () => {
  assert.equal(projectFolder('/home/me/.local/share/heybmo/brain'), '-home-me--local-share-heybmo-brain');
  // the daemon's places follow the environment (here the tests' fake home and folders)
  const p = places('/x/history.json');
  assert.equal(p.history, '/x/history.json');
  assert.equal(p.brainDir, join(homedir(), '.local/share/heybmo/brain'));
  assert.equal(p.claudeDir, process.env.CLAUDE_CONFIG_DIR);
  assert.equal(p.cliCache, join(process.env.XDG_CACHE_HOME ?? '', 'claude-cli-nodejs'));
  assert.equal(p.runtime, process.env.XDG_RUNTIME_DIR);
  assert.equal(p.tmp, tmpdir());
});

test('every copy goes; what BMO keeps of the user, other projects and memory/ stay', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bmo-clear-'));
  const brain = join(root, 'home/.local/share/heybmo/brain');
  const project = projectFolder(brain);
  const at = {
    history: join(root, 'share/history.json'),
    brainDir: brain,
    claudeDir: join(root, 'claude'),
    cliCache: join(root, 'cache/claude-cli-nodejs'),
    runtime: join(root, 'run'),
    tmp: join(root, 'tmp'),
  };
  const gone = [
    'share/history.json.v1-1797000000000',
    'share/history.json.bad-1797000000000-abcd1234',
    `claude/projects/${project}/${ID(1)}.jsonl`,
    `claude/projects/${project}/${ID(2)}.jsonl`,
    `claude/projects/${project}/${ID(1)}/tool-results/r.txt`,
    `cache/claude-cli-nodejs/${project}/mcp-logs-bmo-pc/2026-12-12.jsonl`,
    'run/heybmo-paste-1797000000000000000.png',
    'run/bmo-voice-123-1.wav',
    'tmp/bmo-shot-a1b2c3/window.png',
  ];
  const kept = [
    // the timeline itself is the conversation's to write (empty)
    'share/history.json',
    'share/tempo.json',
    'share/knowledge/prefs.md',
    'share/knowledge/pc.md',
    'share/skills/backup/SKILL.md',
    'share/mcp-token',
    // claude's memory of BMO's project, and its other files
    `claude/projects/${project}/memory/MEMORY.md`,
    `claude/projects/${project}/notes.txt`,
    // other projects, even one whose name starts the same, and claude's own files
    `claude/projects/${project}-design/${ID(3)}.jsonl`,
    `claude/projects/-home-me-code/${ID(4)}.jsonl`,
    `claude/projects/-home-me-code/${ID(4)}/tool-results/r.txt`,
    'claude/history.jsonl',
    'claude/settings.json',
    `cache/claude-cli-nodejs/-home-me-code/mcp-logs-x/1.jsonl`,
    `cache/claude-cli-nodejs/${project}/other.txt`,
    // BMO's cache, the voice's GPU code with it: nothing of a conversation
    'cache/heybmo/cuda/00/x.bin',
    'run/heybmo.sock',
    'run/notes.png',
    'tmp/bmo-other/f',
  ];
  await lay(root, Object.fromEntries([...gone, ...kept].map((p) => [p, 'secret words'])));
  await eraseCopies(at);
  assert.deepEqual(left(root, gone), []);
  assert.deepEqual(left(root, kept), kept);
  assert.ok(existsSync(join(at.claudeDir, 'projects', project, 'memory')));
  // nothing there: nothing to do, no error
  await eraseCopies({ ...at, claudeDir: join(root, 'none'), runtime: join(root, 'none') });
});

// claude as the daemon runs it: each line read and each reply written to its session's transcript, in its project's
// folder (from the folder it runs in); a message with 'long' gets no end; stopped, it writes a last line as it quits
const CLAUDE = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const a = process.argv;
const i = a.findIndex((x) => x === '--session-id' || x === '--resume');
const dir = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
fs.mkdirSync(dir, { recursive: true });
const keep = (o) => fs.appendFileSync(path.join(dir, a[i + 1] + '.jsonl'), JSON.stringify(o) + '\\n');
const out = (o) => console.log(JSON.stringify(o));
process.on('SIGTERM', () => setTimeout(() => { keep({ type: 'last-prompt' }); process.exit(0); }, 300));
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const text = JSON.parse(l).message.content;
  keep({ type: 'user', text });
  // what claude says on stderr is kept for the error a crash shows, never written to the daemon's log
  process.stderr.write('claude read: ' + text + '\\n');
  out({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'echo ' + text } } });
  if (text.includes('long')) return;
  keep({ type: 'assistant', text: 'echo ' + text });
  out({ type: 'result', result: 'echo ' + text, total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 } });
});
`;

test('the daemon clears during a claude reply: the transcripts go once claude has quit, the next message is kept', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bmo-p-'));
  const claude = join(dir, 'claude');
  // BMO's brain folder in this daemon's home, as config.ts makes it
  const project = join(claude, 'projects', projectFolder(join(dir, BRAIN_DIR.slice(homedir().length))));
  await lay(dir, {
    'history.json.v1-1': 'old secret',
    'heybmo-paste-1.png': 'picture',
    '.local/state/heybmo/daemon.log': 'bmo listening\n',
    [`cache/claude-cli-nodejs/${projectFolder(join(dir, '.local/share/heybmo/brain'))}/mcp-logs-bmo-pc/1.jsonl`]: '{}',
    'data/heybmo/knowledge/prefs.md': '- likes jazz\n',
    'config/heybmo/dictionary.json': '{"words":[]}',
    'claude/projects/-home-me-code/x.jsonl': 'another project',
  });
  await mkdir(join(project, 'memory'), { recursive: true });
  const d = await startDaemon({ dir, claude: CLAUDE, extra: { CLAUDE_CONFIG_DIR: claude } });
  try {
    const c = await d.client();
    await c.next('history');
    c.send({ type: 'say', text: 'my secret plan' });
    await c.next('delta');
    await c.next('done');
    c.send({ type: 'say', text: 'a long secret story' });
    await c.next('delta');
    const old = (await readdir(project)).filter((n) => n.endsWith('.jsonl'));
    assert.equal(old.length, 1);
    c.send({ type: 'clear' });
    assert.deepEqual((await c.next('history')).messages, []);
    // a message right after waits for the copies to go; it starts a new session, whose transcript stays
    c.send({ type: 'say', text: 'hello again' });
    assert.equal((await c.next('done')).text, 'echo hello again');
    // past the old claude's last write (300 ms after it was stopped)
    await new Promise((r) => setTimeout(r, 600));
    const now = (await readdir(project)).filter((n) => n.endsWith('.jsonl'));
    assert.equal(now.length, 1);
    assert.notEqual(now[0], old[0], "claude's last line after the clear did not bring the old one back");
    assert.doesNotMatch(await readFile(join(project, now[0]), 'utf8'), /secret/);
    assert.ok(existsSync(join(project, 'memory')));
    assert.deepEqual(left(dir, ['history.json.v1-1', 'heybmo-paste-1.png', 'cache/claude-cli-nodejs']), [
      'cache/claude-cli-nodejs',
    ]);
    assert.equal(
      (await readdir(join(dir, 'cache/claude-cli-nodejs', projectFolder(join(dir, '.local/share/heybmo/brain')))))
        .length,
      0,
    );
    // the daemon's log is kept, and nothing of the conversation was written to it
    assert.equal(await readFile(join(dir, '.local/state/heybmo/daemon.log'), 'utf8'), 'bmo listening\n');
    assert.doesNotMatch(d.log(), /secret|hello again/);
    assert.equal(await readFile(join(dir, 'data/heybmo/knowledge/prefs.md'), 'utf8'), '- likes jazz\n');
    assert.ok(existsSync(join(dir, 'config/heybmo/dictionary.json')));
    assert.ok(existsSync(join(dir, 'claude/projects/-home-me-code/x.jsonl')));
  } finally {
    await d.stop();
  }
  const file = await readFile(join(dir, 'history.json'), 'utf8');
  assert.doesNotMatch(file, /secret/);
  assert.match(file, /hello again/);
});

let oa: FakeServer;
before(async () => {
  oa = await fakeOpenAI();
});
after(() => oa.close());

test('an AI SDK reply cut by the clear: its brain keeps nothing of it, in memory or in the file', async () => {
  const d = await startDaemon();
  try {
    const c = await d.client();
    await c.next('config');
    c.send({ type: 'setUrl', provider: 'openai', url: `${oa.url}/v1` });
    await c.next('config');
    c.send({ type: 'setKey', provider: 'openai', key: 'sk-openai-abcdefgh' });
    await c.next('config');
    c.send({ type: 'set', provider: 'openai', model: 'model-a' });
    await c.next('config');
    oa.script([{ text: ['first secret answer'] }, { text: ['half a secret'], hang: true }, { text: ['fresh'] }]);
    c.send({ type: 'say', text: 'secret one' });
    await c.next('delta');
    await c.next('done');
    c.send({ type: 'say', text: 'secret two' });
    await c.next('delta');
    c.send({ type: 'clear' });
    await c.next('history');
    c.send({ type: 'say', text: 'new start' });
    assert.equal((await c.next('done')).text, 'fresh');
    const sent = oa.seen.at(-1)!.body.messages.slice(1);
    assert.deepEqual(
      sent.map((m: { content: unknown }) => m.content),
      ['new start'],
    );
  } finally {
    await d.stop();
  }
  assert.doesNotMatch(await readFile(join(d.dir, 'history.json'), 'utf8'), /secret/);
});

test("the daemon's log gets an error's kind and frames, never its message", () => {
  const thrown = (f: () => unknown) => {
    try {
      f();
    } catch (e) {
      return e;
    }
  };
  for (const e of [new Error('my secret plan'), thrown(() => JSON.parse('my secret plan')), 'my secret plan']) {
    const line = logged(e);
    assert.doesNotMatch(line, /secret/);
    if (e instanceof Error) assert.match(line, /^(Error|SyntaxError)\n\s+at /);
  }
});
