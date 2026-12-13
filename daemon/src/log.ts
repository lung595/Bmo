// What the daemon's log says of an error: its kind and where it came from, never its message, which may quote what
// the user said or what a tool answered. The log keeps no conversation, so clearing the history leaves it alone.
export const logged = (e: unknown): string =>
  e instanceof Error ? [e.name, ...(e.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l))].join('\n') : typeof e;
