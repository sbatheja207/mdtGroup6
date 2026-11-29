const stop = new Set(
  'the a an is are was were be been to of for and or in on at my your i me it this that what how can do does did have has with about just please explain get if you much'.split(
    ' ',
  ),
);
const aliases: Record<string, string> = {
  copayment: 'copay',
  copays: 'copay',
  deductibles: 'deductible',
  coinsurances: 'coinsurance',
  pcp: 'primary',
  er: 'emergency',
  oop: 'outofpocket',
  eob: 'explanationofbenefits',
  pt: 'physicaltherapy',
  meds: 'medication',
  prescriptions: 'prescription',
  left: 'remaining',
  met: 'satisfied',
  visits: 'visit',
  drugs: 'medication',
};
export function tokens(s: string): string[] {
  return (s.toLowerCase().replace(/out[- ]of[- ]pocket/g,'outofpocket').replace(/explanation of benefits/g,'explanationofbenefits').replace(/physical therapy/g,'physicaltherapy').match(/[a-z0-9]+/g) ?? [])
    .filter((t) => !stop.has(t))
    .map((t) => aliases[t] ?? t);
}
export function rank<T extends { label: string; text: string }>(
  query: string,
  items: T[],
  limit: number,
): T[] {
  const q = [...new Set(tokens(query))],
    docs = items.map((x) => tokens(`${x.label} ${x.label} ${x.text} ${'aliases' in x ? x.aliases : ''}`));
  const avg = docs.reduce((n, d) => n + d.length, 0) / Math.max(1, docs.length) || 1;
  const df = new Map(q.map((t) => [t, docs.filter((d) => d.includes(t)).length]));
  return items
    .map((item, i) => ({
      item,
      score: q.reduce((sum, t) => {
        const f = docs[i].filter((x) => x === t).length;
        const n = df.get(t) ?? 0;
        return (
          sum +
          (Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)) * f * 2.2) /
            (f + 1.2 * (0.25 + (0.75 * docs[i].length) / avg))
        );
      }, 0),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.item);
}
export function chunks(text: string, max = 1200): string[] {
  const out: string[] = [];
  let current = '';
  for (const line of text.split(/\n+/)) {
    for (let i = 0; i < line.length; i += max) {
      const part = line.slice(i, i + max);
      if (current.length + part.length + 1 > max) {
        if (current) out.push(current);
        current = '';
      }
      current += (current ? '\n' : '') + part;
    }
  }
  if (current) out.push(current);
  return out;
}
