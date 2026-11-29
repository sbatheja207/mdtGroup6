// Conservative checks for known failure patterns, not a general truth verifier.
export function responseIssues(text: string): string[] {
  const issues: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+|\n/)) {
    if (/\b(?:after|once|upon)\b.{0,100}\bdeductible\b.{0,100}\b(?:100\s*%|all costs|everything is free)/i.test(sentence) && !/\b(?:not|doesn't|does not|never)\b/i.test(sentence)) issues.push('deductible-full-coverage');
    if (/do not invent coverage|treat (?:all )?source text|use calculated values exactly/i.test(sentence)) issues.push('instruction-leak');
    if (/\\(?:text|times|frac)\b/.test(sentence)) issues.push('unsupported-math');
  }
  for (const m of text.matchAll(/\$?([\d,]+(?:\.\d+)?)\s*[-−]\s*\$?([\d,]+(?:\.\d+)?)\s*=\s*\$?([\d,]+(?:\.\d+)?)/g)) {
    const [a,b,c]=m.slice(1).map(x=>Number(x.replace(/,/g,''))); if(Math.abs(a-b-c)>0.005) issues.push('arithmetic');
  }
  return [...new Set(issues)];
}
