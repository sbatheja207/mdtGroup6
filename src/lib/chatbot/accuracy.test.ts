import { test } from 'vitest';
import assert from 'node:assert/strict';
import { rank, chunks } from './retrieval';
import { derived, estimateAllowed } from './calculations';
import { entries, knowledge } from './insuranceKnowledge';
import { retrieve } from './chat';
import { emptyBenefits } from '../benefits';
test('knowledge entries have unique ids', () =>
  assert.equal(new Set(entries.map((x) => x.id)).size, entries.length));
test('irrelevant terms excluded', () => assert.equal(rank('xyzzy', knowledge, 3).length, 0));
test('synonym ranking', () => assert.match(rank('copayment', knowledge, 3)[0].label, /copay/i));
test('chunks bounded', () => assert.ok(chunks('a'.repeat(4000)).every((x) => x.length <= 1200)));
test('reviewed comparable balances', () => {
  const b = emptyBenefits();
  b.reviewed = true;
  b.scope = 'individual';
  b.network = 'in';
  b.values.annualDeductible.value = '1000';
  b.values.remainingDeductible.value = '750';
  b.values.coinsuranceRate.value = '20';
  assert.equal(derived(b).deductibleSatisfied, 250);
  assert.equal(derived(b).planPercentageForApplicableCoinsurance, 80);
  b.values.remainingDeductible.conflicts = ['different value'];
  assert.equal(derived(b).deductibleSatisfied, undefined);
});
test('no profile leakage', () =>
  assert.ok(retrieve('deductible').every((x) => !x.label.includes('Saved plan'))));
for (let i = 0; i < 100; i++)
  test(`cost arithmetic case ${i}`, () => {
    const allowed = i * 25,
      remaining = 750,
      rate = 20;
    const expected = allowed <= remaining ? allowed : remaining + (allowed - remaining) * 0.2;
    assert.equal(estimateAllowed(allowed, remaining, rate).member, expected);
    assert.equal(estimateAllowed(allowed, remaining, rate, 100).member, Math.min(expected, 100));
  });
