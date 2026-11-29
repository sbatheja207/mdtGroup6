import type { PatientShare } from "../cost/types";

export type BillDocument = {
  id: string;
  name: string;
  kind: "bill" | "eob";
  mime: string;
  size: number;
  text: string;
  status: "ready" | "needs-review";
  message?: string;
};

export type MoneyField =
  | "billed"
  | "allowed"
  | "insurerPaid"
  | "adjustment"
  | "patientResponsibility";

export type BillLineItem = {
  id: string;
  source: BillDocument["kind"];
  documentId: string;
  documentName: string;
  code: string;
  description: string;
  serviceDate: string;
  units: string;
  // Money values are strings so "" (not stated) stays distinct from "0.00".
  billed: string;
  allowed: string;
  insurerPaid: string;
  adjustment: string;
  patientResponsibility: string;
  denied: boolean;
  rawLine: string;
  needsReview: boolean;
};

export type SavedEstimate = {
  version: 1;
  profileId: string;
  procedureId: string;
  cptCode: string;
  displayName: string;
  rateId: string;
  hospitalName: string;
  location: string;
  rateLabel: string;
  negotiatedAmount: number;
  share: PatientShare;
  createdAt: string;
};
