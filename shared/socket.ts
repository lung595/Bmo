// Where the daemon listens, for the daemon and for the MCP server's tools that reach it.
import { join } from 'node:path';

export const socketPath = (): string => join(process.env.XDG_RUNTIME_DIR || '/tmp', 'heybmo.sock');
