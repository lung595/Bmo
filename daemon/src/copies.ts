// Every copy of the conversations heyBMO leaves outside the timeline, erased when the history is cleared
// (Conversation.clear: /clear, Settings › Clear history, heybmo --clear). What BMO keeps of the user lives elsewhere
// and is never touched here: what he was asked to remember and his knowledge (knowledge/), the settings, the voice
// dictionary, the skills, the models.
import { readdir, rm, truncate } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { BRAIN_DIR, CACHE_DIR, HISTORY_FILE, LOG_FILE } from './config.ts';

// history: the history file (its old copies lie beside it); brainDir: the folder claude runs in for BMO, which
// names its project; claudeDir and cliCache: the claude CLI's own folders; runtime and tmp: where the pictures, the
// recording and the screenshots pass; log: the daemon's log
export type Places = {
  history: string;
  brainDir: string;
  claudeDir: string;
  cliCache: string;
  runtime: string;
  tmp: string;
  log: string;
};

export function places(history = HISTORY_FILE): Places {
  return {
    history,
    brainDir: BRAIN_DIR,
    claudeDir: process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'),
    cliCache: join(dirname(CACHE_DIR), 'claude-cli-nodejs'),
    runtime: process.env.XDG_RUNTIME_DIR || '/tmp',
    tmp: tmpdir(),
    log: LOG_FILE,
  };
}

// The claude CLI's name for a project's folder: the path with every character but a letter or a digit as '-'
export const projectFolder = (dir: string): string => dir.replace(/[^a-zA-Z0-9]/g, '-');
// A session's folder in a project (its tool results, its subagents), named by the session's id
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// What pick takes in a folder goes (a folder with what it holds); no folder, nothing to do
async function removeIn(dir: string, pick: (name: string) => boolean): Promise<void> {
  const names = await readdir(dir).catch(() => [] as string[]);
  await Promise.all(
    names
      .filter(pick)
      .map((n) =>
        rm(join(dir, n), { recursive: true, force: true }).catch((e) =>
          console.error(`bmo: not erased: ${join(dir, n)} (${e.code})`),
        ),
      ),
  );
}

// Run once the brains have stopped (no claude process writes its transcript any more)
export async function eraseCopies(at: Places = places()): Promise<void> {
  const name = basename(at.history);
  const project = projectFolder(at.brainDir);
  await Promise.all([
    // a file of format 1 copied aside when it was converted, an unreadable or newer one set aside (history.ts)
    removeIn(dirname(at.history), (n) => n.startsWith(`${name}.v1-`) || n.startsWith(`${name}.bad-`)),
    // claude's transcripts of BMO's sessions and their folders; its memory/ and every other project stay
    removeIn(join(at.claudeDir, 'projects', project), (n) => n.endsWith('.jsonl') || SESSION.test(n)),
    // claude's logs of which tool BMO called when
    removeIn(join(at.cliCache, project), (n) => n.startsWith('mcp-logs-')),
    // the pictures pasted in the chat (Composer.qml) and a dictation's recording (voice.ts)
    removeIn(at.runtime, (n) => n.startsWith('heybmo-paste-') || n === 'bmo-voice.wav'),
    // a window's screenshot whose server died before it cleaned up (mcp/src/tools/windows.ts)
    removeIn(at.tmp, (n) => n.startsWith('bmo-shot-')),
    // no message is written to the daemon's log, but an old error may have quoted one
    truncate(at.log, 0).catch(() => {}),
  ]);
}
