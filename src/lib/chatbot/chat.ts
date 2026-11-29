import type { PlanProfile } from '../plan';
import { knowledge } from './insuranceKnowledge';
export type Message = { role: 'user' | 'assistant'; content: string };
export type Source = { label: string; text: string };
export function retrieve(
  question: string,
  profile?: PlanProfile,
  estimates: string[] = [],
): Source[] {
  const terms = new Set(question.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
  const score = (s: Source) =>
    [...terms].reduce(
      (n, t) =>
        n +
        Number(s.text.toLowerCase().includes(t)) +
        2 * Number(s.label.toLowerCase().includes(t)),
      0,
    );
  const rank = (items: Source[], limit: number) =>
    items
      .filter((item) => score(item) > 0)
      .sort((a, b) => score(b) - score(a))
      .slice(0, limit);
  const docs = (profile?.documents ?? []).flatMap((d) => {
    const chunks: Source[] = [];
    for (let i = 0; i < d.text.length; i += 1400)
      chunks.push({
        label: `Document ${d.name}, excerpt ${chunks.length + 1}${d.status === 'needs-review' ? ' (needs review)' : ''}`,
        text: d.text.slice(i, i + 1800),
      });
    return chunks;
  });
  const details = profile?.details;
  const privateSources: Source[] = details
    ? [
        {
          label: 'Saved plan (user reviewed, not verified)',
          text: JSON.stringify({
            insurer: details.insurer,
            planName: details.planName,
            planType: details.planType,
            network: details.network,
            effectiveDate: details.effectiveDate,
            endDate: details.endDate,
            benefits: profile?.benefits,
          }),
        },
      ]
    : [];
  return [
    ...privateSources,
    ...rank(docs, 3),
    ...rank(
      estimates.map((text, i) => ({ label: `Sample estimate ${i + 1}`, text })),
      1,
    ),
    ...rank(
      knowledge.map((k) => ({ ...k })),
      3,
    ),
  ];
}
export async function askModel(
  messages: Message[],
  sources: Source[],
  signal: AbortSignal,
  onDelta: (answer: string) => void,
): Promise<{ answer: string; truncated: boolean }> {
  const start = performance.now();
  const body = JSON.stringify({ messages, sources });
  console.info('[ClearCover] Sending chat request', {
    messageCount: messages.length,
    sourceCount: sources.length,
    requestChars: body.length,
  });
  try {
    const response = await fetch('/api/local-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body,
    });
    console.info('[ClearCover] Chat response', {
      status: response.status,
      elapsedMs: Math.round(performance.now() - start),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      const code =
        typeof data.error === 'string' && /^[A-Z0-9_]+$/.test(data.error)
          ? data.error
          : 'UNKNOWN_ERROR';
      throw new Error(
        `Chat request failed (HTTP ${response.status}: ${code}). Check the Vite terminal.`,
      );
    }
    if (!response.body) throw new Error('No response stream received.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '',
      answer = '',
      done = false,
      truncated = false;
    const consume = (line: string) => {
      if (!line.trim()) return;
      const event = JSON.parse(line);
      if (event.error)
        throw new Error(`Chat stream failed: ${event.error}. Check the Vite terminal.`);
      if (typeof event.delta === 'string') {
        answer += event.delta;
        onDelta(answer);
      }
      if (event.done === true) {
        done = true;
        truncated = event.doneReason === 'length';
      }
    };
    try {
      while (!done) {
        const chunk = await reader.read();
        buffer += chunk.done ? decoder.decode() : decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) consume(line);
        if (chunk.done) {
          consume(buffer);
          break;
        }
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    if (!done || !answer.trim()) throw new Error('The response ended early. Try again.');
    return { answer: answer.trim(), truncated };
  } catch (error) {
    console.warn('[ClearCover] Chat failed', {
      elapsedMs: Math.round(performance.now() - start),
      name: error instanceof Error ? error.name : 'UnknownError',
      aborted: signal.aborted,
    });
    throw error;
  }
}
