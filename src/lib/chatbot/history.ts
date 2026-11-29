import type { Message, Source } from './chat';
export type Chat = { id: string; title: string; updatedAt: number; messages: Message[] };
export const historyKey = (scope: string) => `clearcover.chat.v1:${scope}`;
export function readHistory(scope: string): Chat[] {
  const raw = localStorage.getItem(historyKey(scope));
  if (!raw) return [];
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('Invalid chat history');
  return data.filter(
    (c) =>
      c &&
      typeof c.id === 'string' &&
      typeof c.title === 'string' &&
      typeof c.updatedAt === 'number' &&
      Array.isArray(c.messages) &&
      c.messages.every(
        (m: Message) =>
          m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string',
      ),
  );
}
export function writeHistory(scope: string, chats: Chat[]) {
  localStorage.setItem(historyKey(scope), JSON.stringify(chats));
}
export function deleteHistory(scope: string) {
  localStorage.removeItem(historyKey(scope));
}
const stop = new Set(
  'what which when where would could should about have does with from that this your mine insurance plan please tell explain how the and for are was can you my'.split(
    ' ',
  ),
);
const terms = (s: string) =>
  new Set((s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((t) => !stop.has(t)));
export function relatedHistory(question: string, chats: Chat[], activeId: string): Source[] {
  const query = terms(question);
  return chats
    .filter((c) => c.id !== activeId)
    .flatMap((c) =>
      c.messages
        .filter((m) => m.role === 'user')
        .map((m) => {
          const words = terms(m.content);
          return {
            text: m.content.slice(0, 500),
            score: [...query].filter((t) => words.has(t)).length,
            updatedAt: c.updatedAt,
          };
        }),
    )
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt)
    .slice(0, 2)
    .map((m) => ({
      label: 'Earlier chat: user statement or question, unverified; not coverage evidence',
      text: m.text,
    }));
}
