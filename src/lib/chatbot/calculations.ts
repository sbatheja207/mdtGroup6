import type { PlanBenefits, BenefitKey } from '../benefits';
export function amount(b: PlanBenefits, key: BenefitKey): number | undefined {
  const v = b.values[key];
  if (
    !b.reviewed ||
    !b.scope ||
    !b.network ||
    !v ||
    v.unknown ||
    v.conflicts?.length ||
    !/^\d+(\.\d{1,2})?$/.test(v.value.trim())
  )
    return;
  const n = Number(v.value);
  return Number.isFinite(n) && n >= 0 && (key !== 'coinsuranceRate' || n <= 100) ? n : undefined;
}
export function derived(b: PlanBenefits): Record<string, number | string> {
  const result: Record<string, number | string> = {};
  for (const [annual, remaining, name] of [
    ['annualDeductible', 'remainingDeductible', 'deductibleSatisfied'],
    ['annualOopMax', 'remainingOop', 'oopSatisfied'],
  ] as const) {
    const a = amount(b, annual),
      r = amount(b, remaining);
    if (a !== undefined && r !== undefined) {
      if (r <= a) result[name] = Math.round((a - r) * 100) / 100;
      else result[name] = 'Conflict: remaining exceeds annual; do not calculate';
    }
  }
  const rate = amount(b, 'coinsuranceRate');
  if (rate !== undefined) result.planPercentageForApplicableCoinsurance = 100 - rate;
  return result;
}
export function estimateAllowed(allowed: number, remaining: number, rate: number, oop?: number) {
  if (
    ![allowed, remaining, rate, ...(oop === undefined ? [] : [oop])].every(
      (n) => Number.isFinite(n) && n >= 0,
    ) ||
    rate > 100
  )
    throw new Error('Invalid cost inputs');
  const deductible = Math.min(allowed, remaining),
    raw = deductible + ((allowed - deductible) * rate) / 100;
  const member = Math.round(Math.min(raw, oop ?? raw) * 100) / 100;
  return { member, plan: Math.round((allowed - member) * 100) / 100 };
}
