import { describe, expect, it } from "vitest";
import { compareBill } from "./compare";
import { billSources, estimateText, headline } from "./explain";
import { parseBillText } from "./parse";
import { sampleBillText, sampleEobText } from "./sampleBill";
import { completeBenefits, kneeEstimate, testProfile } from "./testFixtures";
import { textBillDocument } from "./upload";
import type { BillLineItem } from "./types";

function sampleItems() {
  const bill = parseBillText(textBillDocument("bill.txt", "bill", sampleBillText));
  const eob = parseBillText(textBillDocument("eob.txt", "eob", sampleEobText));
  return {
    items: [...bill.items, ...eob.items],
    statedPatientDue: bill.statedPatientDue,
  };
}
const kinds = (c: ReturnType<typeof compareBill>) => c.flags.map((f) => f.kind);

describe("compareBill", () => {
  it("splits patient and insurer responsibility and matches the saved estimate", () => {
    const c = compareBill({
      ...sampleItems(),
      estimate: kneeEstimate,
      profile: testProfile(completeBenefits()),
    });
    expect(c.totals).toMatchObject({
      allowed: 1175,
      insurerPaid: 460,
      patient: 715,
      billPatientDue: 900,
    });
    expect(c.estimate).toMatchObject({
      codeFound: true,
      actualAllowed: 1175,
      allowedDifference: 0,
      actualPatient: 715,
      patientDifference: 0,
      expected: { deductible: 600, copay: 0, coinsurance: 115, patientPay: 715 },
    });
    expect(kinds(c)).toEqual(
      expect.arrayContaining(["not-on-eob", "balance-bill"]),
    );
    expect(kinds(c)).not.toContain("patient-above-expected");
    expect(kinds(c)).not.toContain("code-mismatch");
  });

  it("never calculates an expected share from incomplete benefits", () => {
    const benefits = completeBenefits();
    benefits.values.remainingDeductible = { value: "", unknown: true };
    const c = compareBill({
      ...sampleItems(),
      estimate: kneeEstimate,
      profile: testProfile(benefits),
    });
    expect(c.estimate?.expected).toBeUndefined();
    expect(c.benefitsMissing.length).toBeGreaterThan(0);
    expect(estimateText(c).join(" ")).toMatch(/incomplete/);
  });

  it("handles a missing profile without treating values as zero", () => {
    const c = compareBill({ ...sampleItems(), estimate: kneeEstimate });
    expect(c.estimate?.expected).toBeUndefined();
    expect(c.benefitsMissing).toEqual(["Benefits have not been collected"]);
  });

  it("flags a code that differs from the estimate", () => {
    const { items } = sampleItems();
    const changed = items.map((i) => ({ ...i, code: i.code === "73721" ? "73722" : i.code }));
    const c = compareBill({ items: changed, estimate: kneeEstimate });
    expect(kinds(c)).toContain("code-mismatch");
    expect(c.estimate?.codeFound).toBe(false);
  });

  it("flags duplicate lines on the same date", () => {
    const { items } = sampleItems();
    const dup = { ...items[0], id: "dup" };
    const c = compareBill({ items: [...items, dup] });
    expect(c.flags.find((f) => f.kind === "duplicate")?.itemId).toBe("dup");
  });

  it("flags patient share above what the benefits imply and a high allowed amount", () => {
    const { items } = sampleItems();
    const eob = items.map((i) =>
      i.source === "eob"
        ? { ...i, allowed: "1400.00", insurerPaid: "400.00", patientResponsibility: "1000.00" }
        : i,
    );
    const c = compareBill({
      items: eob,
      estimate: kneeEstimate,
      profile: testProfile(completeBenefits()),
    });
    expect(c.estimate?.expected?.patientPay).toBe(760);
    expect(kinds(c)).toEqual(
      expect.arrayContaining(["patient-above-expected", "allowed-above-estimate"]),
    );
  });

  it("flags line math above the allowed amount and keeps blanks unknown", () => {
    const line: BillLineItem = {
      ...sampleItems().items[2],
      patientResponsibility: "800.00",
    };
    const c = compareBill({ items: [line] });
    expect(kinds(c)).toContain("line-math");
    const blank = { ...line, patientResponsibility: "", insurerPaid: "" };
    const unknown = compareBill({ items: [blank] });
    expect(unknown.totals.patient).toBeUndefined();
    expect(unknown.totals.insurerPaid).toBeUndefined();
    expect(headline(unknown)).not.toMatch(/\$0\.00/);
  });

  it("asks for the EOB when only a bill is uploaded", () => {
    const { items, statedPatientDue } = sampleItems();
    const c = compareBill({
      items: items.filter((i) => i.source === "bill"),
      statedPatientDue,
    });
    expect(kinds(c)).toContain("no-eob");
    expect(kinds(c)).not.toContain("not-on-eob");
    expect(headline(c)).toMatch(/Add your EOB/);
  });

  it("flags service dates outside the saved benefit period", () => {
    const { items } = sampleItems();
    const old = items.map((i) => ({ ...i, serviceDate: "2026-01-05" }));
    const c = compareBill({ items: old, profile: testProfile(completeBenefits()) });
    expect(kinds(c)).toContain("outside-period");
  });
});

describe("billSources", () => {
  it("excludes member name and ID from model context", () => {
    const profile = testProfile(completeBenefits());
    const c = compareBill({ ...sampleItems(), estimate: kneeEstimate, profile });
    const text = JSON.stringify(billSources(c, profile));
    expect(text).not.toContain(profile.details.memberId);
    expect(text).not.toContain(profile.details.memberName);
    expect(text).toContain("73721");
  });
});
