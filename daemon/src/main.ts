// BMO's brain, the `heybmo` command:
//   node daemon/src/main.ts --serve    runs the daemon
//   node daemon/src/main.ts --start    makes sure it runs (the chat calls this)
//   node daemon/src/main.ts --clear    erases the whole timeline (Settings › Clear history)
//   node daemon/src/main.ts "texte"    asks it something and prints the reply
import { ask, clear, connect } from './client.ts';
import { serve } from './server.ts';

const args = process.argv.slice(2);
if (args[0] === '--serve') {
  process.title = 'bmo'; // the process list shows BMO (names.ts)
  await serve();
} else if (args[0] === '--start') (await connect()).end();
else if (args[0] === '--clear') await clear();
else if (args.length) await ask(args.join(' '));
else {
  console.error('usage: heybmo --serve | heybmo --clear | heybmo "texte"');
  process.exit(2);
}
