import { test, expect } from 'vitest';
import { emptyBenefits } from '../benefits';
import { emptyDetails, type PlanProfile } from '../plan';
import { directAnswer } from './reasoning';
import { responseIssues } from './validation';
const b=emptyBenefits(); b.reviewed=true; b.scope='individual'; b.network='in';
b.values.annualDeductible.value='1000'; b.values.remainingDeductible.value='750'; b.values.annualOopMax.value='5000'; b.values.remainingOop.value='4500';
const p:PlanProfile={schemaVersion:1,id:'test',updatedAt:'',details:emptyDetails,documents:[],reviewed:true,coverageVerified:false,benefits:b};
test('direct arithmetic',()=>{expect(directAnswer('How much of my out-of-pocket maximum have I satisfied?',p)).toContain('$500');expect(directAnswer('How much of my deductible have I already met?',p)).toContain('$250');});
test('unknown profile',()=>expect(directAnswer('What is my annual deductible?')).toBeUndefined());
test('validation catches observed failures',()=>{expect(responseIssues('$5000 - $4500 = $250')).toContain('arithmetic');expect(responseIssues('After meeting your deductible, insurance pays 100%.')).toContain('deductible-full-coverage');expect(responseIssues('An EOB describes claim processing; a bill requests payment.')).toEqual([]);});

test('annual deductible includes useful supported context',()=>{const answer=directAnswer('What is my annual deductible?',p);expect(answer).toContain('**$1,000**');expect(answer).toContain('**Amount satisfied:** $250');expect(answer).toContain('**Remaining deductible:** $750');expect(answer).toContain('Copays or coinsurance may still apply');});
