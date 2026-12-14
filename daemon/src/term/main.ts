// The `bmo` command: BMO in the terminal.
//   bmo "texte"     asks him; he shows inline while he answers, then only the reply stays
//   bmo             a small chat with him (the Island's conversation)
//   bmo --plain …   plain text only, as when piped, with NO_COLOR or TERM=dumb
//   bmo --frames    draws his frames into the cache (done by itself on the first run)
import { spawn } from 'node:child_process';
import { ask, connect } from '../client.ts';
import { askLive } from './ask.ts';
import { colorsOf } from './cells.ts';
import { chatLive } from './chat.ts';
import { buildClips, canDraw, HEIGHT, loadClips, WIDTH } from './frames.ts';

let args = process.argv.slice(2);
const plainAsked = args[0] === '--plain';
if (plainAsked) args = args.slice(1);
const { stdin, stdout, env } = process;
const term = { input: stdin, output: stdout };

if (args[0] === '--frames') {
  const ok = await buildClips((name) => stdout.write(`${name} `));
  console.log(ok ? '\nbmo: his frames are ready' : '\nbmo: no Qt 6 qml to draw them, or another bmo draws them');
  process.exit(ok ? 0 : 1);
}

// too small for him: plain text
const fits = (stdout.columns || 0) >= WIDTH + 2 && (stdout.rows || 0) >= HEIGHT / 2 + 3;
const plain = plainAsked || !stdout.isTTY || !stdin.isTTY || 'NO_COLOR' in env || env.TERM === 'dumb' || !fits;
let clips = plain ? null : loadClips();
if (!plain && !clips && canDraw()) {
  // the first run draws them in the background (about a minute): plain text until they are there
  spawn(process.execPath, [import.meta.filename, '--frames'], { detached: true, stdio: 'ignore' }).unref();
  console.error('bmo: drawing his frames once, in the background; plain text until then');
}
if (args.length) {
  const text = args.join(' ');
  if (!clips || !text.trim()) await ask(text);
  else process.exit(await askLive(text, await connect(), term, clips, colorsOf(env)));
} else if (!stdin.isTTY || !stdout.isTTY) {
  console.error('usage: bmo "texte" | bmo (a chat, in a terminal) | bmo --plain "texte" | bmo --frames');
  process.exit(2);
} else {
  if (plain) clips = null;
  process.exit(await chatLive(await connect(), term, clips, colorsOf(env)));
}
