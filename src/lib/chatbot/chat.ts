import type { PlanProfile } from '../plan';
import { rank, chunks } from './retrieval';
import { derived } from './calculations';
import { knowledge } from './insuranceKnowledge';
export type Message = { role: 'user' | 'assistant'; content: string };
export type Source = { label: string; text: string };
export function retrieve(
  question: string,
  profile?: PlanProfile,
  estimates: string[] = [],
): Source[] {
  const broad = /\b(entire|every|all|breakdown|comprehensive|summari[sz]e)\b/i.test(question);
  const docs = (profile?.documents ?? [])
    .filter((d) => d.kind === 'plan')
    .flatMap((d) =>
      chunks(d.text).map((text, i) => ({
        label: `Plan document ${d.name}, excerpt ${i + 1}${d.status === 'needs-review' ? ' (needs review)' : ''}`,
        text,
      })),
    );
  const details = profile?.details;
  const b = profile?.benefits;
  const benefits = b
    ? {
        scope: b.scope,
        network: b.network,
        periodStart: b.periodStart,
        periodEnd: b.periodEnd,
        balancesAsOf: b.balancesAsOf,
        reviewed: b.reviewed,
        values: Object.fromEntries(
          Object.entries(b.values).map(([key, v]) => [
            key,
            {
              value: v.unknown || v.conflicts?.length ? null : v.value,
              unknown: v.unknown,
              conflicts: v.conflicts,
            },
          ]),
        ),
        notes: b.notes,
      }
    : undefined;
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
            benefits,
          }),
        },
      ]
    : [];
  if (b) {
    const facts = derived(b);
    if (Object.keys(facts).length)
      privateSources.push({
        label: 'Calculated from comparable reviewed saved benefits; not independent verification',
        text: JSON.stringify(facts),
      });
  }
  const selected = broad ? [] : rank(question, knowledge, 3);
  const related = selected.flatMap(e => ('related' in e && Array.isArray(e.related)) ? knowledge.filter(k => 'id' in k && (e.related as string[]).includes(String(k.id))) : []);
  const general = [...new Set([...selected, ...related])].slice(0,5);
  return [
    ...privateSources,
    ...rank(question, docs, broad ? 5 : 3),
    ...rank(
      question,
      estimates.map((text) => ({ label: 'Hypothetical cost estimate', text })),
      1,
    ),
    ...general,
  ];
}
export async function askModel(
  messages: Message[],
  sources: Source[],
  signal: AbortSignal,
  onDelta: (answer: string) => void,
  mode: 'plan' | 'bill' = 'plan',
): Promise<{ answer: string; truncated: boolean }> {
  const start = performance.now();
  const body = JSON.stringify({ messages, sources, mode });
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
      if (typeof event.replacement === 'string') { answer = event.replacement; onDelta(answer); }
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
