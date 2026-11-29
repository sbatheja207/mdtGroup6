import { expect, it } from "vitest";
import { retrieve } from "./chat";
import { demoDetails, type PlanProfile } from "../plan";
it("uses only the supplied profile and does not include structured member ID", () => {
  const p: PlanProfile = {
    schemaVersion: 1,
    id: "a",
    updatedAt: "",
    details: demoDetails,
    documents: [],
    reviewed: true,
    coverageVerified: false,
  };
  expect(JSON.stringify(retrieve("deductible", p))).not.toContain(
    demoDetails.memberId,
  );
  expect(retrieve("deductible", p)[0].label).toContain("Saved plan");
  expect(
    retrieve("deductible").some((s) => s.label.includes("Saved plan")),
  ).toBe(false);
});
it("includes sample estimates as separate evidence", () => {
  expect(
    retrieve("MRI", undefined, ["fictional MRI estimate"]).some(
      (s) => s.text === "fictional MRI estimate",
    ),
  ).toBe(true);
});
