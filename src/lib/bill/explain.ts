import type { Source } from "../chatbot/chat";
import type { PlanProfile } from "../plan";
import { money, type BillComparison, type LineSplit } from "./compare";
import type { BillLineItem } from "./types";

export function headline(c: BillComparison): string {
  const { allowed, insurerPaid, patient, billed } = c.totals;
  if (!c.eobItems.length)
    return billed !== undefined
      ? `Your bill lists ${money(billed)} in charges. Add your EOB to see how much your plan covered and what you actually owe.`
      : "Add your EOB to see how much your plan covered and what you actually owe.";
  if (patient !== undefined && insurerPaid !== undefined && allowed !== undefined)
    return `For these services your plan allowed ${money(allowed)}. Your plan paid ${money(insurerPaid)} and your EOB says your share is ${money(patient)}.`;
  if (patient !== undefined)
    return `Your EOB says your share is ${money(patient)}. Some amounts are missing, so the plan's part can't be shown for every line.`;
  return "Your EOB was read, but your share isn't listed on every line. Fill in the missing amounts to see the split.";
}

export function splitText(s: LineSplit): string {
  const name = s.item.description || s.item.code || "This service";
  if (s.item.denied)
    return `${name}: marked as denied or not covered. Your share depends on the reason code; don't assume it's $0 or the full charge.`;
  if (s.allowed === undefined)
    return `${name}: the EOB doesn't show an allowed amount, so the split between you and your plan is unknown.`;
  const billed = Number(s.item.billed);
  const discount =
    s.item.billed && billed > s.allowed
      ? ` The provider billed ${money(billed)}; the ${money(billed - s.allowed)} above the allowed amount is a network discount you don't pay.`
      : "";
  const you =
    s.patient === undefined ? "an unlisted amount" : money(s.patient);
  const plan =
    s.insurer === undefined
      ? "an unlisted amount"
      : `${money(s.insurer)}${s.insurerCalculated ? " (calculated from allowed minus your share)" : ""}`;
  return `${name}: of the ${money(s.allowed)} allowed, your plan is responsible for ${plan} and you are responsible for ${you}.${discount}`;
}

export function estimateText(c: BillComparison): string[] {
  const e = c.estimate;
  if (!e) return [];
  const lines = [
    `Before care you estimated ${money(e.estimate.share.patientPay)} for ${e.estimate.displayName} (CPT ${e.estimate.cptCode}) at ${e.estimate.hospitalName}, using a ${money(e.estimate.negotiatedAmount)} sample rate.`,
  ];
  if (!e.codeFound) {
    lines.push(
      "That code doesn't appear on the uploaded documents, so the estimate can't be matched line for line.",
    );
    return lines;
  }
  if (e.actualAllowed === undefined) {
    lines.push(
      "The EOB doesn't show an allowed amount for that code yet, so the actual price can't be compared.",
    );
  } else {
    const d = e.allowedDifference ?? 0;
    lines.push(
      `Your plan allowed ${money(e.actualAllowed)}: ${Math.abs(d) < 0.01 ? "the same as your estimate" : `${money(Math.abs(d))} ${d > 0 ? "more" : "less"} than your estimate`}.`,
    );
  }
  if (e.actualPatient !== undefined) {
    const d = e.patientDifference ?? 0;
    lines.push(
      `The EOB says you owe ${money(e.actualPatient)} for it: ${Math.abs(d) < 0.01 ? "exactly what you estimated" : `${money(Math.abs(d))} ${d > 0 ? "more" : "less"} than you estimated`}.`,
    );
  }
  if (e.expected) {
    const x = e.expected;
    lines.push(
      `With your saved benefits and that allowed amount, you'd expect ${money(x.patientPay)}: ${money(x.deductible)} toward your remaining deductible, ${money(x.copay)} copay and ${money(x.coinsurance)} coinsurance.${e.copayAssumedZero ? " Like the estimate, this assumes no copay applies to this service." : ""}`,
    );
  } else if (e.expectedBlocked.length) {
    lines.push(
      "Your saved benefits are incomplete, so ClearCover can't recalculate your share; it's only showing what the documents say.",
    );
  }
  return lines;
}

const itemFacts = (i: BillLineItem) => ({
  document: i.source === "eob" ? "EOB" : "Itemized bill",
  code: i.code || null,
  description: i.description || null,
  serviceDate: i.serviceDate || null,
  units: i.units || null,
  billed: i.billed || null,
  allowed: i.allowed || null,
  planPaid: i.insurerPaid || null,
  adjustment: i.adjustment || null,
  patientResponsibility: i.patientResponsibility || null,
  denied: i.denied,
  readingUncertain: i.needsReview,
});

// Member name and ID are deliberately excluded from model context.
export function billSources(c: BillComparison, profile?: PlanProfile): Source[] {
  const sources: Source[] = [
    {
      label:
        "Uploaded bill and EOB line items (read by OCR/text extraction, reviewed by the user; null means not stated, not $0)",
      text: JSON.stringify([...c.billItems, ...c.eobItems].map(itemFacts)),
    },
    {
      label: "ClearCover bill comparison (calculated by the app)",
      text: JSON.stringify({
        totals: c.totals,
        summary: headline(c),
        perLine: c.splits.map(splitText),
        flags: c.flags.map((f) => ({ severity: f.severity, title: f.title, detail: f.detail })),
      }),
    },
  ];
  if (c.estimate)
    sources.push({
      label:
        "Pre-care estimate saved earlier this session (synthetic sample rate, illustrative only)",
      text: JSON.stringify({
        procedure: c.estimate.estimate.displayName,
        cptCode: c.estimate.estimate.cptCode,
        hospital: c.estimate.estimate.hospitalName,
        sampleRate: c.estimate.estimate.negotiatedAmount,
        estimatedPatientShare: c.estimate.estimate.share,
        comparison: estimateText(c),
      }),
    });
  const b = profile?.benefits;
  if (profile)
    sources.push({
      label: "Saved plan benefits (user reviewed, not verified)",
      text: JSON.stringify({
        insurer: profile.details.insurer,
        planName: profile.details.planName,
        planType: profile.details.planType,
        benefits: b
          ? {
              scope: b.scope,
              network: b.network,
              periodStart: b.periodStart,
              periodEnd: b.periodEnd,
              balancesAsOf: b.balancesAsOf,
              values: Object.fromEntries(
                Object.entries(b.values).map(([k, v]) => [
                  k,
                  v.unknown || v.conflicts?.length || !v.value ? null : v.value,
                ]),
              ),
              notes: b.notes,
            }
          : null,
        incomplete: c.benefitsMissing,
      }),
    });
  return sources;
}

export function chargeQuestion(i: BillLineItem): string {
  return `Can you explain the ${i.code ? `${i.code} ` : ""}charge${i.description ? ` for "${i.description}"` : ""} on my ${i.source === "eob" ? "EOB" : "bill"}? What am I responsible for, and is there anything I should follow up on?`;
}
