import { PROCEDURES } from "./catalog";

export type SampleHospitalRate = {
  ccn: string;
  hospitalId: string;
  hospitalName: string;
  location: string;
  procedureCode: string;
  procedureDescription: string;
  payer: string;
  planName: string;
  grossCharge: number;
  cashPrice: number;
  negotiatedAmount: number;
};

const samplePrices: Record<string, number> = {
  "office-visit-est": 145,
  "preventive-physical": 210,
  "mri-knee": 1250,
  "mri-brain": 1480,
  "ct-abdomen": 1780,
  "chest-xray": 190,
  mammogram: 310,
  "colonoscopy-screening": 1650,
  "ed-moderate": 1120,
  cbc: 48,
  "pt-eval": 165,
  "skin-biopsy": 390,
  "knee-arthroscopy": 6200,
};

const sampleHospitals = [
  {
    ccn: "DEMO-PA-001",
    name: "Pittsburgh Sample Medical Center",
    city: "Pittsburgh",
    state: "PA",
    priceFactor: 0.94,
  },
  {
    ccn: "DEMO-PA-002",
    name: "Three Rivers Sample Hospital",
    city: "Pittsburgh",
    state: "PA",
    priceFactor: 1.08,
  },
  {
    ccn: "DEMO-MA-001",
    name: "Boston Sample Medical Center",
    city: "Boston",
    state: "MA",
    priceFactor: 1.12,
  },
  {
    ccn: "DEMO-IL-001",
    name: "Chicago Sample Hospital",
    city: "Chicago",
    state: "IL",
    priceFactor: 1.03,
  },
  {
    ccn: "DEMO-WA-001",
    name: "Seattle Sample Medical Center",
    city: "Seattle",
    state: "WA",
    priceFactor: 1.16,
  },
] as const;

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const roundMoney = (value: number) => Math.round(value * 100) / 100;

export function searchSampleRates(
  procedureCode: string,
  location: string,
): SampleHospitalRate[] {
  const procedure = PROCEDURES.find((item) => item.cptCode === procedureCode);
  const basePrice = procedure ? samplePrices[procedure.id] : undefined;
  const query = normalize(location);
  if (!procedure || basePrice === undefined || !query) return [];

  return sampleHospitals
    .filter((hospital) =>
      normalize(`${hospital.city}${hospital.state}`).includes(query),
    )
    .map((hospital) => {
      const negotiatedAmount = roundMoney(basePrice * hospital.priceFactor);
      return {
        ccn: hospital.ccn,
        hospitalId: `${hospital.ccn}-${procedureCode}`,
        hospitalName: hospital.name,
        location: `${hospital.city}, ${hospital.state}`,
        procedureCode,
        procedureDescription: procedure.displayName,
        payer: "Sample data",
        planName: "Illustrative sample rate",
        grossCharge: roundMoney(negotiatedAmount * 2.35),
        cashPrice: roundMoney(negotiatedAmount * 0.78),
        negotiatedAmount,
      };
    });
}
