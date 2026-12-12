// The chat's timeline as data (qml/chat/exchanges.mjs): what the daemon's events make of the exchanges.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  asked,
  changesOf,
  fromHistory,
  richText,
  statSegments,
  topicOf,
  withCmd,
  withOutput,
  withWidget,
} from '../../qml/chat/exchanges.mjs';

test('history: one exchange per question, a reply still streaming on the last', () => {
  const messages = [
    { role: 'bmo', text: 'orphan', at: 0 },
    { role: 'user', text: 'a', at: 1, tools: ['volume'] },
    { role: 'bmo', text: 'ra', at: 2, stats: { tps: 1 } },
    { role: 'user', text: 'b', at: 3 },
  ];
  const list: any[] = fromHistory({ messages, busy: true, reply: 'so far', cmds: [{ id: 'x' }] });
  assert.deepEqual(
    list.map((e: { ask: string; reply: string }) => [e.ask, e.reply]),
    [
      ['a', 'ra'],
      ['b', 'so far'],
    ],
  );
  assert.deepEqual(list[0].tools, ['volume']);
  assert.deepEqual(list[1].cmds, [{ id: 'x' }]);
});

test('topic: the first tool, else the first three words', () => {
  assert.deepEqual(topicOf({ tools: ['wifi', 'volume'] }), { icon: 'wifi', label: 'wi-fi' });
  assert.deepEqual(topicOf({ tools: [], ask: 'mets de la musique' }), { icon: 'chat_bubble', label: 'mets de la' });
  assert.deepEqual(topicOf(null), { icon: 'chat_bubble', label: '' });
});

test('commands: added, updated with their output kept, output appended', () => {
  let e = withCmd({ ask: 'x' }, { id: 'c', state: 'ask' });
  e = withOutput(e, 'c', 'hi ');
  e = withCmd(e, { id: 'c', state: 'running' });
  e = withOutput(e, 'c', 'there');
  assert.deepEqual(e.cmds, [{ id: 'c', state: 'running', out: 'hi there' }]);
});

test('cards: each once; what changed since before', () => {
  const e = withWidget(withWidget({ widgets: [] }, 'audio'), 'audio');
  assert.deepEqual(e.widgets, ['audio']);
  e.before = { audio: { Volume: '47%', Output: 'A' } };
  assert.deepEqual(changesOf(e, { audio: { Volume: '30%', Output: 'A' } }), ['Volume 47% → 30%']);
});

test('recall: what was asked, repeats in a row once', () => {
  assert.deepEqual(asked([{ ask: 'a' }, { ask: 'a' }, { ask: '' }, { ask: 'b' }, { ask: 'a' }]), ['a', 'b', 'a']);
});

test('strip: speed and tokens of the reply, cost and context of the conversation', () => {
  const stats = { tps: 42, in: 1500, out: 20, cost: 0.01, conv: 0.25, ctx: 5000, window: 200000 };
  const segs = statSegments({ stats }, [{ stats }]);
  assert.deepEqual(
    segs.map((s: { value: string }) => s.value),
    ['42', '1.5k / 20', '$0.25', '3%'],
  );
  assert.deepEqual(statSegments(null, []), []);
});

test('rich text: code becomes copy links, the rest is escaped', () => {
  const r = richText('run `ls -a` <now>\n```sh\necho hi\n```');
  assert.deepEqual(r.codes, ['ls -a', 'echo hi']);
  assert.match(r.html, /^run <a href="copy:0">ls -a<\/a> &lt;now&gt;<br><a href="copy:1">echo hi<\/a><br>$/);
});
