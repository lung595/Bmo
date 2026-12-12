// Where the daemon keeps its things, what the environment can change, and the models it offers.
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Model } from '../../shared/protocol.ts';
import { socketPath } from '../../shared/socket.ts';

export const SOCKET_PATH = socketPath();
// After 10 minutes without a message the daemon quits, so nothing runs at rest; the next message starts it again
export const IDLE_MS = Number(process.env.BMO_IDLE_MS) || 10 * 60 * 1000;
// A message 10 minutes or more after the last one starts a new conversation (the old one stays in the timeline)
export const SESSION_GAP_MS = Number(process.env.BMO_SESSION_GAP_MS) || 10 * 60 * 1000;
export const LOG_FILE = join(homedir(), '.local/state/heybmo/daemon.log');
// An empty folder for claude to run in, so no project CLAUDE.md gets loaded
export const BRAIN_DIR = join(homedir(), '.local/share/heybmo/brain');
// The timeline and the claude session, so both outlive the daemon, DMS and a reboot (holds the user's chats: 0600)
export const HISTORY_FILE = process.env.BMO_HISTORY || join(homedir(), '.local/share/heybmo/history.json');
// The MCP server that gives BMO his hands, run by claude
export const MCP_SERVER = join(import.meta.dirname, '../../mcp/src/main.ts');

export const MODELS: Model[] = [
  { id: 'claude-opus-5-5', name: 'Opus 5.5', about: 'strongest' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', about: 'balanced' },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', about: 'fast, light' },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', about: '' },
];
export const DEFAULT_MODEL = process.env.BMO_MODEL || MODELS[0].id;
