// BMO's brain, the `heybmo` command:
//   node daemon/src/main.ts --serve    runs the daemon
//   node daemon/src/main.ts --start    makes sure it runs (the chat calls this)
//   node daemon/src/main.ts "texte"    asks it something and prints the reply
import { ask, connect } from './client.ts';
import { serve } from './server.ts';

const args = process.argv.slice(2);
if (args[0] === '--serve') await serve();
else if (args[0] === '--start') (await connect()).end();
else if (args.length) await ask(args.join(' '));
else {
  console.error('usage: heybmo --serve | heybmo "texte"');
  process.exit(2);
}
