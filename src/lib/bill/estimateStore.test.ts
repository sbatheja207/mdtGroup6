import { beforeEach, expect, it, vi } from "vitest";
import { clearEstimate, estimateKey, loadEstimate, saveEstimate } from "./estimateStore";
import { kneeEstimate } from "./testFixtures";

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

it("saves, loads and clears an estimate per profile", () => {
  saveEstimate(kneeEstimate);
  expect(loadEstimate("profile-1")).toEqual(kneeEstimate);
  expect(loadEstimate("someone-else")).toBeUndefined();
  clearEstimate("profile-1");
  expect(loadEstimate("profile-1")).toBeUndefined();
});

it("rejects malformed or mismatched stored estimates", () => {
  sessionStorage.setItem(estimateKey("profile-1"), "{not json");
  expect(loadEstimate("profile-1")).toBeUndefined();
  sessionStorage.setItem(
    estimateKey("profile-1"),
    JSON.stringify({ ...kneeEstimate, share: { patientPay: "715" } }),
  );
  expect(loadEstimate("profile-1")).toBeUndefined();
  sessionStorage.setItem(
    estimateKey("profile-1"),
    JSON.stringify({ ...kneeEstimate, profileId: "other" }),
  );
  expect(loadEstimate("profile-1")).toBeUndefined();
});
