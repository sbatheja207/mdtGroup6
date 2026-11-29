// Fictional documents for the demo storyline: a knee MRI (CPT 73721) at the
// Pittsburgh sample hospital from the cost estimator. The bill includes one
// charge that does not appear on the EOB so the review flags have something to show.
export const sampleBillText = `FICTIONAL DEMO BILL — NOT A REAL STATEMENT
Pittsburgh Sample Medical Center
Patient statement · Account DEMO-4471
Statement date: 11/20/2026

Date of service   Code   Description                        Qty   Charges
11/12/2026        73721  MRI knee joint without contrast     1    $2,761.25
11/12/2026        A9579  Gadolinium contrast agent, per ml   1    $185.00

Insurance payments and adjustments have been applied.
Balance due: $900.00`;

export const sampleEobText = `FICTIONAL DEMO EXPLANATION OF BENEFITS — THIS IS NOT A BILL
Example Health (fictional) · Claim DEMO-CLM-0042
Provider: Pittsburgh Sample Medical Center · In-network

Service date   Code    Service                    Amount billed   Allowed amount   Plan paid   Deductible   Coinsurance   You owe
11/12/2026     73721   MRI knee without contrast   $2,761.25       $1,175.00        $460.00     $600.00      $115.00       $715.00

Total you owe: $715.00`;
