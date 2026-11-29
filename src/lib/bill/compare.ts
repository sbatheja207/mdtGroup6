import { getEstimateInputs } from "../benefits";
import { estimatePatientShare, PROCEDURES } from "../cost/estimate";
import type { PatientShare } from "../cost/types";
import type { PlanProfile } from "../plan";
import { toAmount } from "./parse";
import type { BillLineItem, SavedEstimate } from "./types";

export const ALLOWED_TOLERANCE = 0.1;
const CENT = 0.005;
const round = (n: number) => Math.round(n * 100) / 100;

export type FlagKind =
  | "code-mismatch"
  | "not-on-eob"
  | "not-on-bill"
  | "duplicate"
  | "allowed-above-estimate"
  | "patient-above-expected"
  | "balance-bill"
  | "line-math"
  | "denied"
  | "missing-allowed"
  | "needs-review"
  | "outside-period"
  | "no-eob";

export type BillFlag = {
  kind: FlagKind;
  severity: "review" | "info";
  itemId?: string;
  code?: string;
  title: string;
  detail: string;
};

export type LineSplit = {
  item: BillLineItem;
  allowed?: number;
  patient?: number;
  insurer?: number;
  insurerCalculated: boolean;
};

export type EstimateComparison = {
  estimate: SavedEstimate;
  codeFound: boolean;
  actualAllowed?: number;
  allowedDifference?: number;
  actualPatient?: number;
  patientDifference?: number;
  // Recalculated with the same formula as the estimator, using the EOB allowed amount.
  expected?: PatientShare;
  expectedBlocked: string[];
  copayAssumedZero: boolean;
};

export type BillComparison = {
  billItems: BillLineItem[];
  eobItems: BillLineItem[];
  splits: LineSplit[];
  totals: {
    billed?: number;
    allowed?: number;
    insurerPaid?: number;
    patient?: number;
    billPatientDue?: number;
  };
  estimate?: EstimateComparison;
  benefitsMissing: string[];
  flags: BillFlag[];
};

const sum = (values: (number | undefined)[]) =>
  values.length && values.every((v) => v !== undefined)
    ? round(values.reduce<number>((a, b) => a + (b ?? 0), 0))
    : undefined;

export const money = (amount: number) =>
  amount.toLocaleString("en-US", { style: "currency", currency: "USD" });

function splitFor(item: BillLineItem): LineSplit {
  const allowed = toAmount(item.allowed);
  const patient = toAmount(item.patientResponsibility);
  const paid = toAmount(item.insurerPaid);
  if (paid !== undefined)
    return { item, allowed, patient, insurer: paid, insurerCalculated: false };
  if (allowed !== undefined && patient !== undefined && patient <= allowed)
    return {
      item,
      allowed,
      patient,
      insurer: round(allowed - patient),
      insurerCalculated: true,
    };
  return { item, allowed, patient, insurerCalculated: false };
}

export function compareBill({
  items,
  estimate,
  profile,
  statedPatientDue,
}: {
  items: BillLineItem[];
  estimate?: SavedEstimate;
  profile?: PlanProfile;
  statedPatientDue?: string;
}): BillComparison {
  const billItems = items.filter((i) => i.source === "bill");
  const eobItems = items.filter((i) => i.source === "eob");
  const flags: BillFlag[] = [];
  const eobCodes = new Set(eobItems.map((i) => i.code));
  const billCodes = new Set(billItems.map((i) => i.code));
  const splits = eobItems.map(splitFor);
  const inputs = getEstimateInputs(profile?.benefits);
  const benefitsMissing = inputs.ready ? [] : inputs.missing;

  const billPatientDue =
    toAmount(statedPatientDue ?? "") ??
    sum(
      billItems
        .filter((i) => i.patientResponsibility)
        .map((i) => toAmount(i.patientResponsibility)),
    );
  const totals = {
    billed: sum((eobItems.length ? eobItems : billItems).map((i) => toAmount(i.billed))),
    allowed: sum(splits.map((s) => s.allowed)),
    insurerPaid: sum(splits.map((s) => s.insurer)),
    patient: sum(splits.map((s) => s.patient)),
    billPatientDue,
  };

  if (!eobItems.length)
    flags.push({
      kind: "no-eob",
      severity: "info",
      title: "No EOB yet",
      detail:
        "Without your insurer's explanation of benefits, ClearCover can't tell what your plan allowed or paid. Many providers bill before the claim is processed, so it's reasonable to wait for the EOB before paying.",
    });

  for (const item of items) {
    if (item.needsReview)
      flags.push({
        kind: "needs-review",
        severity: "info",
        itemId: item.id,
        code: item.code,
        title: `Check how ${item.code || "this line"} was read`,
        detail:
          "Some amounts on this line couldn't be matched to a column. Compare it with your paper copy and fill in any blanks; blanks are treated as unknown, not $0.",
      });
    if (item.denied)
      flags.push({
        kind: "denied",
        severity: "review",
        itemId: item.id,
        code: item.code,
        title: `${item.code || "A charge"} may have been denied`,
        detail:
          "This line mentions a denial or non-covered service. Look for the reason code on the EOB; you can ask the insurer why and whether an appeal or corrected claim is possible.",
      });
  }

  if (eobItems.length)
    for (const item of billItems)
      if (item.code && !eobCodes.has(item.code))
        flags.push({
          kind: "not-on-eob",
          severity: "review",
          itemId: item.id,
          code: item.code,
          title: `${item.code} is on the bill but not the EOB`,
          detail: `The bill charges ${item.billed ? money(Number(item.billed)) : "an amount"} for "${item.description || item.code}", but your EOB doesn't show this code. It may be on a separate claim, not yet processed, or billed in error. Ask the provider for the claim it was submitted on.`,
        });
  if (billItems.length)
    for (const item of eobItems)
      if (item.code && !billCodes.has(item.code))
        flags.push({
          kind: "not-on-bill",
          severity: "info",
          itemId: item.id,
          code: item.code,
          title: `${item.code} is on the EOB but not this bill`,
          detail:
            "The insurer processed this service, but it isn't on the bill you uploaded. It may be billed separately (for example by the radiologist or another provider).",
        });

  for (const group of [billItems, eobItems]) {
    const seen = new Map<string, BillLineItem>();
    for (const item of group) {
      if (!item.code) continue;
      const key = `${item.code}|${item.serviceDate}`;
      const first = seen.get(key);
      if (first)
        flags.push({
          kind: "duplicate",
          severity: "review",
          itemId: item.id,
          code: item.code,
          title: `${item.code} appears more than once`,
          detail: `The ${item.source === "eob" ? "EOB" : "bill"} lists ${item.code} twice${item.serviceDate ? ` on ${item.serviceDate}` : ""}. That can be legitimate (for example both knees), but duplicate charges are a common billing error, so ask the provider to confirm.`,
        });
      else seen.set(key, item);
    }
  }

  for (const s of splits) {
    if (s.allowed === undefined && !s.item.denied)
      flags.push({
        kind: "missing-allowed",
        severity: "info",
        itemId: s.item.id,
        code: s.item.code,
        title: `No allowed amount for ${s.item.code || "a service"}`,
        detail:
          "The allowed amount is the price your plan agreed to. Without it, ClearCover can't check the math on this line.",
      });
    if (
      s.allowed !== undefined &&
      s.patient !== undefined &&
      s.insurer !== undefined &&
      !s.insurerCalculated &&
      s.patient + s.insurer > s.allowed + CENT
    )
      flags.push({
        kind: "line-math",
        severity: "review",
        itemId: s.item.id,
        code: s.item.code,
        title: `${s.item.code}: you and your plan are charged more than the allowed amount`,
        detail: `Your share (${money(s.patient)}) plus the plan payment (${money(s.insurer)}) is more than the allowed amount (${money(s.allowed)}). For in-network care that usually shouldn't happen; ask the insurer to explain.`,
      });
  }

  if (
    totals.patient !== undefined &&
    billPatientDue !== undefined &&
    billPatientDue > totals.patient + CENT
  )
    flags.push({
      kind: "balance-bill",
      severity: "review",
      title: "The bill asks for more than the EOB says you owe",
      detail: `The bill's balance is ${money(billPatientDue)}, but the EOB says your share is ${money(totals.patient)} (a difference of ${money(round(billPatientDue - totals.patient))}). Ask the provider to explain the difference before paying it; in-network providers generally can't bill above your EOB share for covered services.`,
    });

  const period = profile?.benefits;
  if (period?.periodStart && period.periodEnd)
    for (const item of items)
      if (
        item.serviceDate &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.serviceDate) &&
        (item.serviceDate < period.periodStart || item.serviceDate > period.periodEnd)
      ) {
        flags.push({
          kind: "outside-period",
          severity: "review",
          itemId: item.id,
          code: item.code,
          title: "Service date is outside your saved benefit period",
          detail: `${item.serviceDate} falls outside ${period.periodStart} to ${period.periodEnd}, so your saved deductible and out-of-pocket balances may not apply to this bill.`,
        });
        break;
      }

  let comparison: EstimateComparison | undefined;
  if (estimate) {
    const matchEob = eobItems.filter((i) => i.code === estimate.cptCode);
    const matchBill = billItems.filter((i) => i.code === estimate.cptCode);
    const codeFound = matchEob.length + matchBill.length > 0;
    const actualAllowed = sum(matchEob.map((i) => toAmount(i.allowed)));
    const actualPatient = sum(
      matchEob.map((i) => toAmount(i.patientResponsibility)),
    );
    const procedure = PROCEDURES.find((p) => p.id === estimate.procedureId);
    let expected: PatientShare | undefined;
    if (inputs.ready && actualAllowed !== undefined)
      expected = estimatePatientShare(actualAllowed, {
        remainingDeductible: inputs.remainingDeductible,
        remainingOop: inputs.remainingOop,
        copay: procedure?.copayCategory
          ? inputs.copays[procedure.copayCategory]
          : 0,
        coinsuranceRate: inputs.benefitOverrides.coinsuranceRate,
      });
    comparison = {
      estimate,
      codeFound,
      actualAllowed,
      allowedDifference:
        actualAllowed === undefined
          ? undefined
          : round(actualAllowed - estimate.negotiatedAmount),
      actualPatient,
      patientDifference:
        actualPatient === undefined
          ? undefined
          : round(actualPatient - estimate.share.patientPay),
      expected,
      expectedBlocked: benefitsMissing,
      copayAssumedZero: !procedure?.copayCategory,
    };
    if (!codeFound && items.some((i) => i.code))
      flags.push({
        kind: "code-mismatch",
        severity: "review",
        code: estimate.cptCode,
        title: `Your estimate's code (${estimate.cptCode}) isn't on this bill`,
        detail: `You estimated ${estimate.displayName} (CPT ${estimate.cptCode}), but the uploaded documents show ${[...new Set(items.map((i) => i.code).filter(Boolean))].join(", ")}. A different code can mean a different service was billed or a coding error; ask the provider which service the code describes.`,
      });
    if (
      actualAllowed !== undefined &&
      actualAllowed > estimate.negotiatedAmount * (1 + ALLOWED_TOLERANCE)
    )
      flags.push({
        kind: "allowed-above-estimate",
        severity: "review",
        code: estimate.cptCode,
        title: "The allowed amount is well above your estimate",
        detail: `Your plan allowed ${money(actualAllowed)} for ${estimate.cptCode}, ${money(round(actualAllowed - estimate.negotiatedAmount))} more than the ${money(estimate.negotiatedAmount)} sample rate in your estimate. Sample rates are illustrative, but a gap this large is worth asking about.`,
      });
    if (
      expected &&
      actualPatient !== undefined &&
      actualPatient > expected.patientPay + CENT
    )
      flags.push({
        kind: "patient-above-expected",
        severity: "review",
        code: estimate.cptCode,
        title: "You're asked to pay more than your benefits suggest",
        detail: `Using your saved benefits and the allowed amount on the EOB, ClearCover expected about ${money(expected.patientPay)} for ${estimate.cptCode}, but the EOB says ${money(actualPatient)}. Your deductible balance may have changed since you saved it, or a different cost-sharing rule applied; ask the insurer which one.`,
      });
  }

  return {
    billItems,
    eobItems,
    splits,
    totals,
    estimate: comparison,
    benefitsMissing,
    flags,
  };
}
