import type { PlanProfile } from '../plan';
import { amount, derived } from './calculations';
import type { BenefitKey } from '../benefits';
const money = (n: number) => n.toLocaleString('en-US', {style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2});
export function directAnswer(question: string, profile?: PlanProfile): string | undefined {
  const b = profile?.benefits;
  // Documents may contain conflicting terms; leave reconciliation to evidence-aware generation.
  if (!b?.reviewed || profile?.documents.some(d => d.kind === 'plan' && d.text.trim())) return;
  const q = question.toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
  if (/\b(and|also|or|versus|compare|except|family|out of network|hypothetical|if)\b/.test(q)) return;
  const scope = `${b.scope}, ${b.network === 'in' ? 'in-network' : 'out-of-network'}`;
  const get = (k: BenefitKey) => amount(b,k);
  const facts = derived(b);
  const date = b.balancesAsOf ? ` (balance as of ${b.balancesAsOf})` : ' (saved balance)';
  const deductible = /\bdeductible\b/.test(q), oop = /out of pocket|\boop\b/.test(q);
  if (deductible && !oop && /^(what is|how much is) my (annual |medical )*deductible$/.test(q)) {
    const n=get('annualDeductible');
    if(n!==undefined) {
      const lines = [`Your annual deductible (${scope}) is **${money(n)}**.`];
      const met = facts.deductibleSatisfied, remaining = get('remainingDeductible');
      if (typeof met === 'number' && remaining !== undefined) {
        lines.push(`### Your deductible progress${date}\n\n- **Annual deductible:** ${money(n)}\n- **Amount satisfied:** ${money(met)}\n- **Remaining deductible:** ${money(remaining)}`);
      }
      lines.push('Once you meet your deductible, your plan generally starts sharing the cost of services subject to that deductible. Copays or coinsurance may still apply. Some services may be covered before you meet it.');
      return lines.join('\n\n');
    }
  }
  if ((deductible || oop) && /^(how much|what amount)\b/.test(q) && !/\b(pay|cost|visit|service|will|would)\b/.test(q)) {
    const met = /\b(met|satisfied|accumulated|already|spent)\b/.test(q);
    const remaining = /\b(remaining|remains|left)\b/.test(q);
    if (met !== remaining) {
      const n = met ? facts[oop?'oopSatisfied':'deductibleSatisfied'] : get(oop?'remainingOop':'remainingDeductible');
      if(typeof n==='number') {
        const name = oop ? 'out-of-pocket maximum' : 'deductible';
        const annual = get(oop?'annualOopMax':'annualDeductible');
        const remaining = get(oop?'remainingOop':'remainingDeductible');
        const satisfied = facts[oop?'oopSatisfied':'deductibleSatisfied'];
        const lines = [`You have **${money(n)}** ${met?'counted toward':'remaining toward'} your ${name} (${scope})${date}.`];
        if (annual !== undefined && remaining !== undefined && typeof satisfied === 'number') lines.push(`### Your progress\n\n- **Annual ${name}:** ${money(annual)}\n- **Amount satisfied:** ${money(satisfied)}\n- **Remaining:** ${money(remaining)}`);
        lines.push(oop ? 'After reaching the applicable out-of-pocket maximum, your plan generally pays the full cost of covered in-network services for the rest of the plan year. Premiums and excluded care are not included.' : 'Meeting your deductible does not eliminate all costs. Applicable copays and coinsurance may continue.');
        return lines.join('\n\n');
      }
    }
  }
  if (/^(who pays|who is responsible for) (the |my )?(\d+ )?(member )?coinsurance$/.test(q)) {
    const n=get('coinsuranceRate'); const stated=q.match(/\b(\d+)\b/);
    if(n!==undefined && (!stated || Number(stated[1])===n)) return `You pay **${n}%** of the applicable allowed amount for services subject to this coinsurance; the plan generally pays ${100-n}%. Other service-specific rules may apply.`;
  }
  return undefined;
}
