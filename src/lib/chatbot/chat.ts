import type { PlanProfile } from '../plan';
import { rank, chunks, tokens } from './retrieval';
import { amount, derived } from './calculations';
import { knowledge } from './insuranceKnowledge';
export type Message = { role: 'user' | 'assistant'; content: string; sources?: Source[] };
export type Source = { label: string; text: string; sourceUrl?: string; documentId?: string };
export function retrieve(
  question: string,
  profile?: PlanProfile,
  estimates: string[] = [],
): Source[] {
  const broad = /\b(entire|every|all|breakdown|comprehensive|summari[sz]e)\b/i.test(question);
  const docs = (profile?.documents ?? [])
    .filter((d) => d.kind === 'plan' || /summary of (?:plan )?benefits|annual deductible|specialist.{0,40}copay/i.test(d.text))
    .flatMap((d) =>
      chunks(d.text).map((text, i) => ({
        label: `Plan document ${d.name}, excerpt ${i + 1}${d.status === 'needs-review' ? ' (needs review)' : ''}`,
        text,
        documentId: d.id,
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
        text: JSON.stringify({ ...facts, deductibleStatus: amount(b, 'remainingDeductible') === undefined ? 'unknown' : amount(b, 'remainingDeductible') === 0 ? 'met' : 'NOT MET; positive deductible remains' }),
      });
  }
  const visitCost = /\b(visit|visits|appointment|appointments)\b/i.test(question) && /\b(cost|spend|pay|owe|copay|copays|charge|charges|much)\b/i.test(question);
  const core = visitCost ? knowledge.filter(k => 'id' in k && ['copay-core', 'coinsurance-core'].includes(String(k.id))) : [];
  const selected = [...new Set([...core, ...rank(question, knowledge, 3)])].slice(0, 3);
  const related = selected.flatMap(e => ('related' in e && Array.isArray(e.related)) ? knowledge.filter(k => 'id' in k && (e.related as string[]).includes(String(k.id))) : []);
  const general = [...new Set([...selected, ...related])].slice(0,5);
  return [
    ...rank(question, docs, broad ? 5 : 3),
    ...privateSources,
    ...rank(
      question,
      estimates.map((text) => ({ label: 'Hypothetical cost estimate', text })),
      1,
    ),
    ...general,
  ];
}
// Normalize common model-generated LaTeX for Markdown, including streamed answers.
export function formatChatMath(text: string): string {
  return text
    .replace(/\\(?:\[|\]|\(|\))/g, '')
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/(?<!\$)\$([^$\n]*\\[a-zA-Z]+[^$\n]*)\$(?!\$)/g, '$1')
    .replace(/\\(?:dfrac|tfrac|frac)\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1) ÷ ($2)')
    .replace(/\\(?:text|mathrm|mathbf|textbf)\s*\{([^{}]*)\}/g, '$1')
    .replace(/[\\/](times|cdot|div|approx|leq|geq|neq|pm)\b/g, (_, command: string) => ({times:'×',cdot:'×',div:'÷',approx:'≈',leq:'≤',geq:'≥',neq:'≠',pm:'±'}[command] ?? command))
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/\\(?:,|;|quad\b|qquad\b)/g, ' ')
    .replace(/\\([%$])/g, '$1');
}
export function renderSourceMarkers(text: string, sources: Source[]): string {
  return text.replace(/\[S(\d+)\]/gi, (_, n: string) => {
    const source = sources[Number(n) - 1];
    if (!source) return ''; 
    const label = source.label.replace(/[\[\]\r\n]/g, ' ').slice(0, 180);
    return `[${label}](#cc-source-${Number(n)})`;
  });
}
// Attach only matching benefit evidence, not arbitrary retrieved sources.
export function addBenefitCitations(answer: string, question: string, sources: Source[]): string {
  const rules = [
    { label: /primary care(?: doctor)?(?: office)?(?: visits?)?|\bpcp\b/i, key: 'primaryCopay' },
    { label: /specialist(?: office)?(?: visits?)?/i, key: 'specialistCopay' },
  ];
  const clean = (v: string) => v.replace(/[*_]/g, '').replace(/,/g, '').replace(/\s+/g, ' ');
  const matches = new Set<number>();
  for (const rule of rules) {
    if (!rule.label.test(question) && !rule.label.test(answer)) continue;
    const candidates: { index: number; value: number }[] = [];
    sources.forEach((source, i) => {
      if (source.documentId) {
        const pattern = new RegExp('(?:' + rule.label.source + ')\\s*(?:member\\s+)?(?:copay(?:ment)?\\s*)?[:|]?\\s*\\$([0-9]+(?:\\.\\d{1,2})?)(?![0-9.])', 'ig');
        const values = [...clean(source.text).matchAll(pattern)].map(m => Number(m[1]));
        if (values.length && new Set(values).size === 1) candidates.push({index:i+1,value:values[0]});
      } else if (source.label.startsWith('Saved plan')) {
        try {
          const b = JSON.parse(source.text).benefits;
          const v = b?.values?.[rule.key];
          if (b?.reviewed && v && !v.unknown && !v.conflicts?.length && v.value !== null && /^\d+(?:\.\d{1,2})?$/.test(String(v.value))) candidates.push({index:i+1,value:Number(v.value)});
        } catch { /* no usable saved benefit */ }
      }
    });
    if (new Set(candidates.map(c => c.value)).size !== 1) continue;
    const candidate = candidates[0];
    if (!candidate) continue;
    const claim = new RegExp('(?:' + rule.label.source + ')[^$]{0,180}\\$' + String(candidate.value).replace('.', '\\.') + '(?![0-9.])', 'i');
    if (claim.test(clean(answer))) matches.add(candidate.index);
  }
  const missing = [...matches].filter(n => !new RegExp('\\[S' + n + '\\]', 'i').test(answer));
  return missing.length ? answer.trimEnd() + '\n\n' + missing.map(n => `[S${n}]`).join(' ') : answer;
}

// Keep source IDs stable across streaming, saved messages and previews.
// Fallback references are retrieval results, not verified claim-level citations.
export function requireReferences(answer: string, question: string, sources: Source[]): string {
  const eligible = sources.map((source, index) => ({ ...source, index }))
    .filter(s => s.text.trim() && !s.label.startsWith('Earlier chat'));
  const valid = new Set(eligible.map(s => s.index + 1));
  const clean = answer.replace(/\[S(\d+)\]/gi, (marker, n) => valid.has(Number(n)) ? marker : '');
  const cited = addBenefitCitations(clean, question, sources);
  const existing = new Set([...cited.matchAll(/\[S(\d+)\]/gi)].map(m => Number(m[1])).filter(n => valid.has(n)));
  const meaningful = (text: string) => tokens(text.replace(/([a-z])([A-Z])/g, '$1 $2')).filter(t => t.length > 2 && !/^(insurance|plan|benefit|benefits|saved|general|guidance|would|could|should|cost|costs|pay|paid|covered|coverage|service|services|user|reviewed|amount|value|information|answer|question|please|thanks|thank|hello)$/.test(t));
  const q = new Set(meaningful(question));
  const a = new Set(meaningful(clean));
  const candidates = eligible.map(s => {
    const words = new Set(meaningful(s.label + ' ' + s.text));
    const questionHits = [...q].filter(t => words.has(t)).length;
    const answerHits = [...a].filter(t => words.has(t)).length;
    return { ...s, score: questionHits * 3 + answerHits + (s.documentId && questionHits ? 3 : 0), questionHits, answerHits };
  }).filter(s => s.questionHits > 0 && s.answerHits > 0)
    .sort((a,b) => b.score - a.score);
  // A plan citation must not suppress relevant educational references.
  const isKnowledge = (s: Source) => s.label.startsWith('General guidance:');
  const knowledgeCandidates = eligible.filter(isKnowledge).map(s => {
    const concept = /copay|copayment/i.test(s.label) && /\bcopays?\b/i.test(clean) ? 12 : /coinsurance/i.test(s.label) && /\bcoinsurance\b/i.test(clean) ? 12 : 0;
    const candidate = candidates.find(c => c.index === s.index);
    return { ...s, score: (candidate?.score ?? 0) + concept };
  }).filter(s => s.score > 0).sort((a,b) => b.score - a.score);
  const hasKnowledge = [...existing].some(n => isKnowledge(sources[n - 1]));
  const refs = existing.size
    ? (hasKnowledge ? [] : knowledgeCandidates.slice(0, 2))
    : [...knowledgeCandidates.slice(0, 2), ...candidates.filter(s => !isKnowledge(s)).slice(0, 2)].slice(0, 3);
  if (existing.size && !refs.length) return cited;
  if (!refs.length) {
    // Do not manufacture evidence for an unsupported substantive answer.
    if (/\b(deductible|copay|coinsurance|insurance|coverage|bill|eob|claim|premium|procedure|provider|network|cost)\b/i.test(clean + ' ' + question))
      return 'I do not have enough relevant source information to answer this reliably. Please provide the applicable benefit details, document, or charge information.';
    return clean;
  }
  return cited.trimEnd() + '\n\n**Relevant references** (retrieved context): ' + refs.map(s => `[S${s.index + 1}]`).join(' ');
}

// Correct a narrow, demonstrably invalid operation without discarding the answer.
// Do not infer whether other charges apply or alter unrelated calculations.
export function correctCopayArithmetic(answer: string): string {
  const plain = formatChatMath(answer).replace(/[*_]/g, '').replace(/,/g, '');
  const subtotal = plain.match(/(?:total copay(?:s)?|combined copays?)\s*:\s*(?:[\d.]+\s*\+\s*[\d.]+\s*=\s*)?\$?([\d.]+)/i);
  const extra = plain.match(/(?:coinsurance amount|coinsurance calculation|total coinsurance)\s*:\s*\$?([\d.]+)\s*[×x*]\s*([\d.]+)\s*(%?)\s*=\s*\$?([\d.]+)/i);
  if (!subtotal || !extra || Number(subtotal[1]) !== Number(extra[1])) return answer;
  const total = Number(subtotal[1]);
  const rate = Number(extra[2]) / (extra[3] ? 100 : 1);
  if (!Number.isFinite(total) || rate <= 0 || rate > 1 || Math.abs(total * rate - Number(extra[4])) > 0.01) return answer;
  return `The estimated combined copays are **${total.toLocaleString('en-US', {style:'currency',currency:'USD'})}**, assuming the listed copays apply. Coinsurance is calculated on applicable allowed charges, not on copays. Additional services may have separate cost sharing; their cost cannot be determined from the copays alone.`;
}

export async function askModel(
  messages: Message[],
  sources: Source[],
  signal: AbortSignal,
  onDelta: (answer: string) => void,
  mode: 'plan' | 'bill' = 'plan',
): Promise<{ answer: string; truncated: boolean }> {
  const start = performance.now();
  const body = JSON.stringify({ messages: messages.map(({role, content}) => ({role, content})), sources: sources.map(({label, text}) => ({label, text})), mode });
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
        onDelta(renderSourceMarkers(formatChatMath(answer), sources));
      }
      if (typeof event.replacement === 'string') { answer = event.replacement; onDelta(renderSourceMarkers(formatChatMath(answer), sources)); }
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
    const finalAnswer = requireReferences(correctCopayArithmetic(answer), messages.filter(m => m.role === 'user').slice(-3).map(m => m.content).join(' '), sources);
    return { answer: renderSourceMarkers(formatChatMath(finalAnswer), sources).trim(), truncated };
  } catch (error) {
    console.warn('[ClearCover] Chat failed', {
      elapsedMs: Math.round(performance.now() - start),
      name: error instanceof Error ? error.name : 'UnknownError',
      aborted: signal.aborted,
    });
    throw error;
  }
}
