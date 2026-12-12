// Where the daemon keeps its things and what the environment can change.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { socketPath } from '../../shared/socket.ts';

type Model = { id: string; name: string; about: string };

export const SOCKET_PATH = socketPath();
// After 10 minutes without a message the daemon quits, so nothing runs at rest; the next message starts it again
export const IDLE_MS = Number(process.env.BMO_IDLE_MS) || 10 * 60 * 1000;
export const LOG_FILE = join(homedir(), '.local/state/heybmo/daemon.log');
const DATA_DIR = join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'heybmo');
// An empty folder for claude to run in, so no project CLAUDE.md gets loaded
export const BRAIN_DIR = join(homedir(), '.local/share/heybmo/brain');
// The timeline and the conversation's state, so both outlive the daemon, DMS and a reboot (holds the user's chats: 0600)
export const HISTORY_FILE = process.env.BMO_HISTORY || join(homedir(), '.local/share/heybmo/history.json');
// BMO's skills: one folder each with a SKILL.md
export const SKILLS_DIR = process.env.BMO_SKILLS || join(DATA_DIR, 'skills');
// The brains' settings (no key in there) and, without a keyring, the keys (0600)
export const CONFIG_DIR = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'heybmo');
// Model lists, prices and what each model can do, fetched and kept a day
export const CACHE_DIR = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'heybmo');
// The MCP server that gives BMO his hands, run by claude or by the daemon itself for the other brains
export const MCP_SERVER = join(import.meta.dirname, '../../mcp/src/main.ts');
// models.dev: prices, context windows and abilities of most models
export const MODELS_DEV_URL = process.env.BMO_MODELS_DEV_URL || 'https://models.dev/api.json';

export const MODELS: Model[] = [
  { id: 'claude-opus-5-5', name: 'Opus 5.5', about: 'strongest' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', about: 'balanced' },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', about: 'fast, light' },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', about: '' },
];
export const DEFAULT_MODEL = process.env.BMO_MODEL || MODELS[0].id;
