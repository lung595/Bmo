// The daemon: a Unix socket the chats, the `heybmo` command and the MCP server's tools connect to, speaking
// JSON lines (shared/protocol.ts). It routes each message to the conversation (and its voice), the approvals or
// the dictation, sends their events to every client, and quits after a while with nothing to do.
import { mkdir, rm } from 'node:fs/promises';
import { createConnection, createServer, type Socket } from 'node:net';
import { type ServerEvent, WIDGETS, type Widget } from '../../shared/protocol.ts';
import { actEvent } from './act.ts';
import { Approvals } from './approvals.ts';
import { BRAIN_DIR, IDLE_MS, SOCKET_PATH } from './config.ts';
import { Conversation } from './conversation.ts';
import { Dictation } from './dictation.ts';
import { loadHistory } from './history.ts';
import { readLines, writeLine } from './json-lines.ts';
import { Speaker } from './speech.ts';

const isWidget = (name: unknown): name is Widget => WIDGETS.includes(name as Widget);

// true when a daemon already answers on the socket
function running(): Promise<boolean> {
  return new Promise((done) => {
    const c = createConnection(SOCKET_PATH);
    c.once('connect', () => {
      c.end();
      done(true);
    }).once('error', () => done(false));
  });
}

export async function serve(): Promise<void> {
  // a second daemon (two starts at once) leaves the first one its socket
  if (await running()) {
    console.error('bmo: already running');
    process.exit(0);
  }
  const clients = new Set<Socket>();
  const broadcast = (ev: ServerEvent, except?: Socket) => {
    for (const c of clients) if (c !== except) writeLine(c, ev);
  };
  let idle: ReturnType<typeof setTimeout> | undefined;
  const touch = () => {
    clearTimeout(idle);
    idle = setTimeout(quit, IDLE_MS);
  };
  const approvals = new Approvals(broadcast);
  const dictation = new Dictation(broadcast);
  const speaker = new Speaker(broadcast);
  const conversation = new Conversation(await loadHistory(), { broadcast, approvals, speaker, touch });

  function dispatch(m: Record<string, unknown>, from: Socket): void {
    const id = typeof m.id === 'string' ? m.id : null;
    switch (m.type) {
      case 'say':
        if (typeof m.text === 'string') conversation.say(m.text, m.images, m.look, m.dictated === true);
        break;
      case 'speak':
        if (typeof m.text === 'string') conversation.speakLine(m.text);
        break;
      case 'hush':
        conversation.hush();
        break;
      case 'set':
        conversation.set(m);
        break;
      case 'clear':
      case 'reset':
        conversation.clear();
        break;
      case 'delete':
        if (typeof m.at === 'number') conversation.delete(m.at);
        break;
      case 'act':
        broadcast(actEvent(m));
        break;
      case 'listen':
        touch();
        // the user starts talking: BMO stops
        if (m.on === true) conversation.hush();
        dictation.handle(m);
        break;
      case 'ask':
        if (id) approvals.ask(m, from);
        break;
      case 'answer':
        if (id) approvals.answer(id, m.yes === true);
        break;
      case 'out':
        approvals.out(String(m.id), String(m.text), from);
        break;
      case 'ran':
        approvals.ran(String(m.id), Number(m.code), from);
        break;
      case 'stop':
        if (id) approvals.stop(id);
        break;
      // the cards: show_widget is kept on the exchange; the user's kept value goes to the tool that changed it
      case 'widget':
        if (isWidget(m.name)) {
          conversation.noteWidget(m.name);
          broadcast({ type: 'widget', name: m.name });
        }
        break;
      case 'override':
        if (typeof m.key === 'string')
          broadcast({ type: 'override', key: m.key.slice(0, 100), value: String(m.value).slice(0, 100) });
        break;
      case 'changes':
        if (Array.isArray(m.changes)) conversation.noteChanges(m.at, m.changes);
        break;
    }
  }

  await mkdir(BRAIN_DIR, { recursive: true });
  await rm(SOCKET_PATH, { force: true });
  const server = createServer((c) => {
    clients.add(c);
    for (const ev of conversation.welcome()) writeLine(c, ev);
    for (const ev of approvals.pending()) writeLine(c, ev);
    const gone = () => {
      clients.delete(c);
      approvals.drop(c);
    };
    c.on('close', gone).on('error', gone);
    readLines(c, (m) => dispatch(m, c));
  });
  server.listen(SOCKET_PATH, () => console.error(`bmo listening on ${SOCKET_PATH}`));

  function quit() {
    dictation.cancel();
    server.close();
    conversation
      .close()
      .then(() => rm(SOCKET_PATH, { force: true }))
      .finally(() => process.exit(0));
  }
  process.on('SIGTERM', quit).on('SIGINT', quit);
  touch();
}
