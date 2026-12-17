// The chat as plain text, as Claude Code's /export writes it: "❯" opens a user turn, "●" an assistant turn or a tool
// call, "⎿" the start of a tool's result. No colours, so it pastes anywhere. One formatter for both chats: the daemon
// calls it, so the Island and the terminal copy the same text.
import type { Message } from './protocol.ts';

const RESULT_LINES = 3;

// A paragraph under a marker: the next lines are indented to sit under its first word
const block = (marker: string, text: string): string => `${marker} ${text.trimEnd().replace(/\n/g, '\n  ')}`;

export function exportChat(messages: Message[]): string {
  const turns: string[] = [];
  for (const m of messages) {
    if (m.role === 'user') {
      turns.push(block('❯', m.text));
      for (const t of m.did ?? []) {
        const call = block('●', `${t.name}(${(t.input ?? '').replace(/\s+/g, ' ').slice(0, 120)})`);
        const lines = (t.result ?? '').split('\n').filter(Boolean);
        const shown = lines.slice(0, RESULT_LINES).join('\n     ');
        const more = lines.length > RESULT_LINES ? `\n     … +${lines.length - RESULT_LINES} lines` : '';
        turns.push(shown || t.ok === false ? `${call}\n  ⎿  ${shown || 'failed'}${more}` : call);
      }
    } else turns.push(block('●', m.interrupted ? `${m.text} […interrupted]` : m.text));
  }
  return turns.join('\n\n') + (turns.length ? '\n' : '');
}
