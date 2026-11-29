import type { SavedEstimate } from "./types";

export const estimateKey = (profileId: string) =>
  `clearcover.estimate.v1:${profileId}`;

const isNumber = (n: unknown) => typeof n === "number" && Number.isFinite(n);

function isSavedEstimate(value: unknown): value is SavedEstimate {
  if (!value || typeof value !== "object") return false;
  const e = value as SavedEstimate;
  return (
    e.version === 1 &&
    typeof e.profileId === "string" &&
    typeof e.procedureId === "string" &&
    typeof e.cptCode === "string" &&
    typeof e.displayName === "string" &&
    typeof e.hospitalName === "string" &&
    isNumber(e.negotiatedAmount) &&
    !!e.share &&
    ["negotiatedAmount", "deductible", "copay", "coinsurance", "patientPay"].every(
      (k) => isNumber(e.share[k as keyof SavedEstimate["share"]]),
    )
  );
}

export function saveEstimate(estimate: SavedEstimate) {
  sessionStorage.setItem(
    estimateKey(estimate.profileId),
    JSON.stringify(estimate),
  );
}

export function loadEstimate(profileId: string): SavedEstimate | undefined {
  try {
    const raw = sessionStorage.getItem(estimateKey(profileId));
    if (!raw) return undefined;
    const data: unknown = JSON.parse(raw);
    return isSavedEstimate(data) && data.profileId === profileId
      ? data
      : undefined;
  } catch {
    return undefined;
  }
}

export function clearEstimate(profileId: string) {
  try {
    sessionStorage.removeItem(estimateKey(profileId));
  } catch {
    // Storage may be blocked; nothing was saved in that case.
  }
}
