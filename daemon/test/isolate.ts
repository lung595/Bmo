// Loaded before every daemon test (package.json): the config, cache and data folders point to a fresh temp
// folder, so a test that forgets to set them never reads the user's providers, keys or failover chain, and a
// daemon it starts can never call a real API with the user's key. The message's time line is off but where tested.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'bmo-test-'));
process.env.XDG_CONFIG_HOME = join(root, 'config');
process.env.XDG_CACHE_HOME = join(root, 'cache');
process.env.XDG_DATA_HOME = join(root, 'data');
process.env.BMO_HISTORY ??= join(root, 'history.json');
// the brains get the exact text (conversation.test.ts checks the time line on its own)
process.env.BMO_NOW_LINE ??= 'off';
