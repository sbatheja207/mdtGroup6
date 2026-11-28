import { describe, expect, it } from "vitest";
import { searchSampleRates } from "./sampleRates";

describe("searchSampleRates", () => {
  it("returns synthetic procedure rates for a matching city and state", () => {
    const rates = searchSampleRates("73721", "Pittsburgh, PA");

    expect(rates).toHaveLength(2);
    expect(rates[0]).toMatchObject({
      hospitalName: "Pittsburgh Sample Medical Center",
      location: "Pittsburgh, PA",
      procedureCode: "73721",
      payer: "Sample data",
    });
    expect(rates[0].negotiatedAmount).toBeGreaterThan(0);
  });

  it("matches city names without case sensitivity", () => {
    expect(searchSampleRates("99213", "boston")).toHaveLength(1);
  });

  it("returns no records for unsupported locations or procedures", () => {
    expect(searchSampleRates("73721", "Denver, CO")).toEqual([]);
    expect(searchSampleRates("not-a-code", "Pittsburgh, PA")).toEqual([]);
  });
});
