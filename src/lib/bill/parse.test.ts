import { describe, expect, it } from "vitest";
import { normalizeDate, parseBillText, toAmount } from "./parse";
import { sampleBillText, sampleEobText } from "./sampleBill";
import { textBillDocument } from "./upload";

describe("parseBillText", () => {
  it("reads itemized bill lines, units and the balance due", () => {
    const parsed = parseBillText(
      textBillDocument("bill.txt", "bill", sampleBillText),
    );
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toMatchObject({
      source: "bill",
      code: "73721",
      description: "MRI knee joint without contrast",
      serviceDate: "2026-11-12",
      units: "1",
      billed: "2761.25",
      allowed: "",
      patientResponsibility: "",
      needsReview: false,
    });
    expect(parsed.items[1]).toMatchObject({ code: "A9579", billed: "185.00" });
    expect(parsed.statedPatientDue).toBe("900.00");
  });

  it("maps EOB amounts by header order and skips deductible/coinsurance columns", () => {
    const parsed = parseBillText(
      textBillDocument("eob.txt", "eob", sampleEobText),
    );
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({
      code: "73721",
      billed: "2761.25",
      allowed: "1175.00",
      insurerPaid: "460.00",
      patientResponsibility: "715.00",
    });
    expect(parsed.columns).toEqual([
      "billed",
      "allowed",
      "insurerPaid",
      "patientResponsibility",
    ]);
  });

  it("leaves amounts blank and flags review when columns cannot be matched", () => {
    const parsed = parseBillText(
      textBillDocument(
        "eob.txt",
        "eob",
        "Claim summary\n11/12/2026 73721 MRI knee $2,761.25 $1,175.00 $0.00",
      ),
    );
    expect(parsed.items[0]).toMatchObject({
      needsReview: true,
      billed: "",
      allowed: "",
      insurerPaid: "",
      patientResponsibility: "",
    });
  });

  it("keeps a genuine $0.00 distinct from a missing amount", () => {
    const parsed = parseBillText(
      textBillDocument(
        "eob.txt",
        "eob",
        "Date Code Service Allowed Plan paid You owe\n2026-11-12 99395 Preventive visit $210.00 $210.00 $0.00",
      ),
    );
    expect(parsed.items[0].patientResponsibility).toBe("0.00");
    expect(parsed.items[0].billed).toBe("");
  });

  it("ignores address ZIP codes and claim numbers without amounts", () => {
    const parsed = parseBillText(
      textBillDocument(
        "bill.txt",
        "bill",
        "Pittsburgh, PA 15213\nClaim 12345678\nAccount 55555 total $40.00",
      ),
    );
    expect(parsed.items.map((i) => i.code)).toEqual(["55555"]);
  });

  it("marks denied lines", () => {
    const parsed = parseBillText(
      textBillDocument(
        "eob.txt",
        "eob",
        "Date Code Service Amount billed You owe\n11/12/2026 97161 PT evaluation - not covered $165.00 $165.00",
      ),
    );
    expect(parsed.items[0].denied).toBe(true);
  });
});

describe("helpers", () => {
  it("normalizes dates and amounts", () => {
    expect(normalizeDate("on 3/4/26")).toBe("2026-03-04");
    expect(normalizeDate("2026-11-12")).toBe("2026-11-12");
    expect(toAmount("$1,175.50")).toBe(1175.5);
    expect(toAmount("")).toBeUndefined();
    expect(toAmount("abc")).toBeUndefined();
    expect(toAmount("0")).toBe(0);
  });
});
