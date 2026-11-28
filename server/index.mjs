import express from "express";

const app = express();
app.use(express.json({ limit: "1mb" }));

const PAYERPRICE_API_KEY = process.env.PAYERPRICE_API_KEY;
const PAYERPRICE_API_URL = "https://api.payerprice.com";
const MAX_HOSPITALS = 10;

const supportedPayers = [
  "BCBS",
  "United",
  "Aetna",
  "Cigna",
  "FirstHealth",
  "BannerHealth",
  "MeritainHealth",
  "Centene",
  "Fidelis",
  "Ambetter",
  "QualChoice",
  "HealthNet",
  "ManagedHealthNetwork",
  "WellCare",
  "DeanHealthPlan",
  "Prevea360",
  "TripleSSalud",
  "AlliantHealthPlans",
  "AmeriHealth",
  "AveraHealthPlans",
  "BaylorScottWhiteHealthPlan",
  "CareSource",
  "CommunityCareOklahoma",
  "PriorityHealth",
  "TuftsHealthPlan",
  "MVPHealthCare",
  "HarvardPilgrimHealthCare",
  "HealthAlliance",
  "HealthAllianceHAP",
  "HealthFirst",
  "HealthLink",
  "HealthNewEngland",
  "HealthPartners",
  "HealthSmart",
  "HometownHealth",
  "IndependentHealthAssociation",
  "InterWestHealth",
  "JohnsHopkinsHealthPlans",
  "KaiserPermanente",
  "LyraHealth",
  "LuminareHealth",
  "MagnaCare",
  "MassGeneralBrigham",
  "Medica",
  "MedicalMutual",
  "MidlandsChoice",
  "ModaHealth",
  "Molina",
  "MultiPlan",
  "NeighborhoodHealthPlanOfRhodeIsland",
  "OSUHealthPlan",
  "OptimaHealth",
  "Oscar",
  "PacificSource",
  "PhysiciansHealthPlan",
  "PresbyterianHealthPlan",
  "ProvidenceHealthPlan",
  "Quartz",
  "SanfordHealthPlan",
  "SelectHealth",
  "TexasChildrensHealthPlan",
  "TheAlliance",
  "TrilogyHealthSolutions",
  "UCare",
  "UHAHealthInsurance",
  "UPMCHealthPlan",
];

const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function resolvePayer(value) {
  const normalized = normalize(value);
  if (
    normalized.includes("bluecross") &&
    normalized.includes("blueshield")
  ) {
    return "BCBS";
  }
  if (
    normalized === "uhc" ||
    normalized === "unitedhealthcare" ||
    normalized === "unitedhealthcareinsurance"
  ) {
    return "United";
  }
  return supportedPayers.find((payer) => normalize(payer) === normalized);
}

class PayerPriceRequestError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = "PayerPriceRequestError";
    this.status = status;
    this.payload = payload;
  }
}

function invalidCcnsFromError(error) {
  if (!(error instanceof PayerPriceRequestError) || error.status !== 400) {
    return [];
  }

  const response = JSON.stringify(error.payload);
  const invalidCcns = [];
  for (const match of response.matchAll(
    /Invalid highlighted CCNs?:\s*([A-Z0-9,\s]+)/gi,
  )) {
    invalidCcns.push(
      ...match[1]
        .split(",")
        .map((ccn) => ccn.trim())
        .filter(Boolean),
    );
  }
  return [...new Set(invalidCcns)];
}

async function payerPriceRequest(path, body) {
  const response = await fetch(`${PAYERPRICE_API_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${PAYERPRICE_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const responseBody = await response.text();
  let payload;
  try {
    payload = JSON.parse(responseBody);
  } catch {
    console.info("PayerPrice API response", {
      path,
      status: response.status,
      body: responseBody,
    });
    throw new Error("PayerPrice returned an unreadable response.");
  }

  console.info(
    "PayerPrice API response",
    JSON.stringify({ path, status: response.status, body: payload }, null, 2),
  );

  if (!response.ok) {
    const messages = {
      401: "PayerPrice rejected the API key. Check PAYERPRICE_API_KEY.",
      402: "PayerPrice API credit is insufficient.",
      403: "Your PayerPrice organization does not have access to this endpoint.",
      429: "PayerPrice rate limit reached. Wait before searching again.",
    };
    const message =
      messages[response.status] ||
      (typeof payload?.error === "string" ? payload.error : null) ||
      (typeof payload?.message === "string" ? payload.message : null) ||
      "PayerPrice could not complete the pricing search.";
    throw new PayerPriceRequestError(message, response.status, payload);
  }
  return payload;
}

function amountOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function toHospitalResult(rate, facility, requestedPayer) {
  const plans = Array.isArray(rate.planName)
    ? rate.planName.filter((plan) => typeof plan === "string")
    : [];
  const reportedPayer =
    typeof rate.payer === "string" ? rate.payer : requestedPayer;

  return {
    ccn: facility.ccn,
    hospitalId: [
      facility.ccn,
      rate.billingCode,
      reportedPayer,
      plans.join(","),
      rate.billingClass || "",
      rate.negotiatedTypeGroup || "",
      rate.serviceCode || "",
      rate.billingCodeModifier || "",
      rate.value,
    ].join("-"),
    hospitalName: facility.name,
    location: [facility.city, facility.state].filter(Boolean).join(", "),
    procedureCode: rate.billingCode,
    procedureDescription: rate.billingCode,
    payer: reportedPayer,
    planName: plans.length ? plans.join(", ") : "Plan not listed",
    grossCharge: null,
    cashPrice: null,
    negotiatedAmount: amountOrNull(rate.value),
    setting: "unknown",
    sourceUrl: null,
    filePeriod: null,
  };
}

app.post("/api/cost-search", async (req, res) => {
  if (!PAYERPRICE_API_KEY) {
    res.status(503).json({
      error:
        "PayerPrice search is not configured. Set PAYERPRICE_API_KEY on the server.",
    });
    return;
  }

  const { procedureName, cptCode, location, payer, planName = "" } =
    req.body ?? {};

  if (!procedureName || !cptCode || !location || !payer) {
    res.status(400).json({
      error: "Procedure, CPT code, location, and insurer are required.",
    });
    return;
  }
  if (/^\d{5}$/.test(String(location).trim())) {
    res.status(400).json({
      error:
        "PayerPrice facility search supports city names, not ZIP codes. Enter a city or city and state.",
    });
    return;
  }

  const payerId = resolvePayer(String(payer));
  if (!payerId) {
    res.status(400).json({
      error: `PayerPrice does not list a supported payer matching "${payer}".`,
    });
    return;
  }

  const requestedPlanName =
    typeof planName === "string" ? planName.trim() : "";
  const normalizedPlanName = normalize(requestedPlanName);

  try {
    const locationParts = String(location)
      .trim()
      .match(/^(.*?),\s*([A-Za-z]{2})$/);
    const cityOrSearch = locationParts ? locationParts[1].trim() : String(location).trim();
    if (!cityOrSearch) {
      res.status(400).json({ error: "Enter a city name to search." });
      return;
    }
    const facilitySearch = await payerPriceRequest("/api/v1/ccnSearch", {
      searchTerms: [cityOrSearch.slice(0, 40)],
      facilityTypes: ["HOSPITAL"],
      ...(locationParts ? { states: [locationParts[2].toUpperCase()] } : {}),
      limit: MAX_HOSPITALS,
    });

    if (!Array.isArray(facilitySearch)) {
      throw new Error("PayerPrice returned an invalid facility search result.");
    }

    const facilities = facilitySearch
      .filter(
        (facility) =>
          facility &&
          typeof facility.ccn === "string" &&
          typeof facility.name === "string" &&
          typeof facility.city === "string" &&
          typeof facility.state === "string",
      )
      .filter(
        (facility, index, list) =>
          list.findIndex((entry) => entry.ccn === facility.ccn) === index,
      )
      .slice(0, MAX_HOSPITALS);

    const rateResults = [];
    for (let index = 0; index < facilities.length; index += 2) {
      let pendingFacilities = facilities.slice(index, index + 2);
      while (pendingFacilities.length > 0) {
        const batch = pendingFacilities;
        const batchResults = [];
        let cursor;
        try {
          do {
            const rates = await payerPriceRequest("/api/v1/provider/rates", {
              providers: { ccns: batch.map((facility) => facility.ccn) },
              payers: [payerId],
              billingCodeAndTypes: [{ code: String(cptCode), type: "CPT" }],
              negotiatedTypeGroups: ["dollar"],
              // ...(normalizedPlanName
              //   ? { planNames: [normalizedPlanName] }
              //   : {}),
              groupBy: [
                "payer",
                "billingCode",
                "billingCodeType",
                "billingClass",
                "negotiatedTypeGroup",
                "serviceCode",
                "billingCodeModifier",
                "planName",
              ],
              pagination: cursor ? { cursor } : {},
            });
            if (
              !rates ||
              !Array.isArray(rates.data) ||
              (rates.nextCursor !== null &&
                (typeof rates.nextCursor !== "string" ||
                  rates.nextCursor.length === 0))
            ) {
              throw new Error("PayerPrice returned invalid hospital rate data.");
            }
            for (const rate of rates.data) {
              if (
                !rate ||
                typeof rate !== "object" ||
                typeof rate.metrics !== "string" ||
                typeof rate.billingCode !== "string"
              ) {
                throw new Error(
                  "PayerPrice returned an invalid hospital rate record.",
                );
              }
              const ccn = rate.metrics.startsWith("ccn_")
                ? rate.metrics.slice(4)
                : null;
              const facility = batch.find((entry) => entry.ccn === ccn);
              if (
                facility &&
                rate.billingCode === String(cptCode) &&
                rate.billingCodeType === "CPT"
                // &&
                // (!normalizedPlanName ||
                //   (Array.isArray(rate.planName) &&
                //     rate.planName.some(
                //       (plan) =>
                //         typeof plan === "string" &&
                //         normalize(plan) === normalizedPlanName,
                //     )))
              ) {
                batchResults.push(toHospitalResult(rate, facility, payerId));
              }
            }
            cursor = rates.nextCursor;
          } while (cursor !== null);

          rateResults.push(...batchResults);
          pendingFacilities = [];
        } catch (error) {
          const invalidCcnSet = new Set(
            invalidCcnsFromError(error).map(normalize),
          );
          const skippedFacilities = batch.filter((facility) =>
            invalidCcnSet.has(normalize(facility.ccn)),
          );
          if (skippedFacilities.length === 0) {
            throw error;
          }

          console.warn(
            "Skipping CCNs rejected by PayerPrice provider rates",
            skippedFacilities.map((facility) => facility.ccn),
          );
          pendingFacilities = batch.filter(
            (facility) => !invalidCcnSet.has(normalize(facility.ccn)),
          );
        }
      }
    }

    const diagnostics = {
      facilitiesFound: facilities.length,
      rateRecordsFound: rateResults.length,
      facilityLimit: MAX_HOSPITALS,
    };
    console.info("PayerPrice search diagnostics", diagnostics);

    res.json({
      hospitals: rateResults,
      diagnostics,
      summary: facilities.length
        ? rateResults.length
          ? `Pricing data is from PayerPrice provider rate records${normalizedPlanName ? " filtered by the requested plan name" : ""}. The insurer's final allowed amount is not confirmed.`
          : `PayerPrice found ${facilities.length} hospitals near the requested location, but no rate records for this payer${requestedPlanName ? " and plan" : ""} and CPT code.`
        : "PayerPrice found no hospitals matching the requested location.",
    });
  } catch (error) {
    console.error("PayerPrice cost search failed", error);
    res.status(502).json({
      error:
        error instanceof Error
          ? error.message
          : "Could not complete the PayerPrice hospital search.",
    });
  }
});

const port = Number(process.env.API_PORT || 3001);
app.listen(port, () => {
  console.log(`Cost search API listening on http://localhost:${port}`);
});
