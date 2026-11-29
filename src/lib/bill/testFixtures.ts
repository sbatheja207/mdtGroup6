import { emptyBenefits, type PlanBenefits } from "../benefits";
import { demoDetails, type PlanProfile } from "../plan";
import type { SavedEstimate } from "./types";

export function completeBenefits(): PlanBenefits {
  const b = emptyBenefits();
  b.scope = "individual";
  b.network = "in";
  b.periodStart = "2026-08-01";
  b.periodEnd = "2027-07-31";
  b.balancesAsOf = "2026-11-01";
  const values: Record<keyof PlanBenefits["values"], string> = {
    annualDeductible: "1500",
    remainingDeductible: "600",
    annualOopMax: "5000",
    remainingOop: "3000",
    coinsuranceRate: "20",
    primaryCopay: "25",
    specialistCopay: "50",
    emergencyCopay: "200",
  };
  for (const [key, value] of Object.entries(values))
    b.values[key as keyof typeof values] = { value, unknown: false };
  b.reviewed = true;
  return b;
}

export function testProfile(benefits?: PlanBenefits): PlanProfile {
  return {
    schemaVersion: 1,
    id: "profile-1",
    updatedAt: "2026-11-01T00:00:00.000Z",
    details: demoDetails,
    documents: [],
    reviewed: true,
    coverageVerified: false,
    benefits,
  };
}

export const kneeEstimate: SavedEstimate = {
  version: 1,
  profileId: "profile-1",
  procedureId: "mri-knee",
  cptCode: "73721",
  displayName: "MRI of the knee (no contrast)",
  rateId: "DEMO-PA-001-73721",
  hospitalName: "Pittsburgh Sample Medical Center",
  location: "Pittsburgh, PA",
  rateLabel: "Illustrative sample rate",
  negotiatedAmount: 1175,
  share: {
    negotiatedAmount: 1175,
    deductible: 600,
    copay: 0,
    coinsurance: 115,
    patientPay: 715,
  },
  createdAt: "2026-11-01T00:00:00.000Z",
};
