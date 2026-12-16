// BMO's brain, the `heybmo` command:
//   node daemon/src/main.ts --serve    runs the daemon
//   node daemon/src/main.ts --start    makes sure it runs (the chat calls this)
//   node daemon/src/main.ts --clear    erases the whole timeline (Settings › Clear history)
//   node daemon/src/main.ts --shortcut puts Hold to talk's bind back in order in niri (the plugin, at each DMS start)
//   node daemon/src/main.ts "texte"    asks it something and prints the reply
import { enableCompileCache } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

// V8 keeps what it compiled between starts; only the modules imported after this line use it, hence the dynamic
// imports below
enableCompileCache?.(join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'heybmo/compile'));
const { ask, clear, connect } = await import('./client.ts');

const args = process.argv.slice(2);
if (args[0] === '--serve') {
  process.title = 'bmo'; // the process list shows BMO (names.ts)
  // the server only here: the client runs (--start, --clear, a question) skip loading the whole daemon
  const { serve } = await import('./server.ts');
  await serve();
  // his frames for the terminal, drawn ahead when they are missing (term/preload.ts)
  (await import('./term/preload.ts')).preloadFrames();
} else if (args[0] === '--start') (await connect()).end();
else if (args[0] === '--clear') await clear();
else if (args[0] === '--shortcut') {
  const { niri, repairTalk } = await import('../../shared/shortcut.ts');
  const error = await repairTalk(niri());
  if (error) console.error(`bmo: Hold to talk not repaired: ${error}`);
} else if (args.length) await ask(args.join(' '));
else {
  console.error('usage: heybmo --serve | heybmo --clear | heybmo "texte"');
  process.exit(2);
}
