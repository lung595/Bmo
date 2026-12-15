// Where the daemon keeps its things and what the environment can change.
import { homedir } from 'node:os';
import { join } from 'node:path';
import { socketPath } from '../../shared/socket.ts';

export const SOCKET_PATH = socketPath();
// With no chat open and nothing going on, the daemon quits after Settings › General › Sleep after (5 minutes until a
// chat says it), so nothing runs at rest; the next message starts it again. BMO_IDLE_MS wins (the tests')
export const IDLE_MS = Number(process.env.BMO_IDLE_MS) || 5 * 60 * 1000;
// Sleep after's choices, in minutes; 0: never
export const SLEEP_CHOICES = [5, 15, 30, 0];
// Sleep after as ms (0: never), or undefined when it is not one of the choices; env: an override in ms, which wins
export function sleepMs(min: unknown, env?: string): number | undefined {
  if (Number(env) > 0) return Number(env);
  return SLEEP_CHOICES.includes(min as number) ? (min as number) * 60_000 : undefined;
}
// A message 10 minutes or more after the last one starts a new conversation (the old one stays in the timeline)
export const SESSION_GAP_MS = Number(process.env.BMO_SESSION_GAP_MS) || 10 * 60 * 1000;
export const LOG_FILE = join(homedir(), '.local/state/heybmo/daemon.log');
// An empty folder for claude to run in, so no project CLAUDE.md gets loaded
export const BRAIN_DIR = join(homedir(), '.local/share/heybmo/brain');
// The timeline and the conversation's state, so both outlive the daemon, DMS and a reboot (holds the user's chats: 0600)
export const HISTORY_FILE = process.env.BMO_HISTORY || join(homedir(), '.local/share/heybmo/history.json');
// Each song's tempo, heard once (beat.ts); BMO_TEMPO for the tests
export const TEMPO_FILE = process.env.BMO_TEMPO || join(homedir(), '.local/share/heybmo/tempo.json');
// The brains' settings (no key in there) and, without a keyring, the keys (0600)
export const CONFIG_DIR = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'heybmo');
// Model lists, prices and what each model can do, fetched and kept a day
export const CACHE_DIR = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'heybmo');
// The MCP server that gives BMO his hands, run by claude or by the daemon itself for the other brains
export const MCP_SERVER = join(import.meta.dirname, '../../mcp/src/main.ts');
// The user's data folder: the process list's entries and icons go in there (names.ts)
export const DATA_HOME = process.env.XDG_DATA_HOME || join(homedir(), '.local/share');
// BMO's own folder: what the installer downloads (voices, dictation, uv), his history and his knowledge
export const DATA_DIR = process.env.BMO_DATA_DIR || join(DATA_HOME, 'heybmo');
// The built-in local AI (llama.cpp): its engine, its models and their downloads (local/); BMO_LLAMA_DIR for the tests
export const LLAMA_DIR = process.env.BMO_LLAMA_DIR || join(DATA_HOME, 'heybmo/llama');
// The symlinks claude, whisper and llama-server run through, so they show as bmo-brain, bmo-ears, bmo-local-ai
export const BIN_DIR = join(DATA_DIR, 'bin');
// models.dev: prices, context windows and abilities of most models
export const MODELS_DEV_URL = process.env.BMO_MODELS_DEV_URL || 'https://models.dev/api.json';
