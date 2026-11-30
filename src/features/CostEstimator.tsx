import { useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Calculator, X } from "lucide-react";
import { BenefitsSummary } from "./BenefitsIntake";
import { getEstimateInputs } from "../lib/benefits";
import type { PlanProfile } from "../lib/plan";
import type { SavedEstimate } from "../lib/bill/types";
import {
  searchSampleRates,
  type SampleHospitalRate,
} from "../lib/cost/sampleRates";
import {
  estimatePatientShare,
  PROCEDURES,
  searchProcedures,
  type PatientBenefits,
  type PatientShare,
} from "../lib/cost/estimate";

type HospitalGroup = {
  ccn: string;
  hospitalName: string;
  location: string;
  rates: SampleHospitalRate[];
};

const money = (amount: number) =>
  amount.toLocaleString("en-US", { style: "currency", currency: "USD" });

export function CostEstimator({
  profile,
  onBack,
  onEstimate,
  savedEstimate,
  onSelectEstimate,
}: {
  profile: PlanProfile | undefined;
  onBack: () => void;
  onEstimate?: (value: string) => void;
  savedEstimate?: SavedEstimate;
  onSelectEstimate?: (estimate: SavedEstimate) => void;
}) {
  if (!profile) {
    return (
      <section className="panel coming-soon">
        <Calculator size={36} />
        <span className="pill">COST ESTIMATE</span>
        <h2>Add your insurance first.</h2>
        <p>
          Cost estimates use built-in demonstration data, not actual hospital
          or insurer prices. Reviewed benefits can be used to estimate your
          patient responsibility.
        </p>
        <button className="primary" onClick={onBack}>
          Back to my insurance
          <ArrowRight size={17} />
        </button>
      </section>
    );
  }
  return (
    <CostEstimatorForm
      profile={profile}
      onBack={onBack}
      onEstimate={onEstimate}
      savedEstimate={savedEstimate}
      onSelectEstimate={onSelectEstimate}
    />
  );
}

function CostEstimatorForm({
  profile,
  onBack,
  onEstimate,
  savedEstimate,
  onSelectEstimate,
}: {
  profile: PlanProfile;
  onBack: () => void;
  onEstimate?: (value: string) => void;
  savedEstimate?: SavedEstimate;
  onSelectEstimate?: (estimate: SavedEstimate) => void;
}) {
  const [query, setQuery] = useState("");
  const [procedureId, setProcedureId] = useState("");
  const [location, setLocation] = useState("");
  const [searchError, setSearchError] = useState("");
  const [searchSummary, setSearchSummary] = useState("");
  const [hospitals, setHospitals] = useState<SampleHospitalRate[]>([]);

  const hospitalGroups = useMemo(() => {
    const groups = new Map<string, HospitalGroup>();
    for (const rate of hospitals) {
      let group = groups.get(rate.ccn);
      if (!group) {
        group = {
          ccn: rate.ccn,
          hospitalName: rate.hospitalName,
          location: rate.location,
          rates: [],
        };
        groups.set(rate.ccn, group);
      }
      group.rates.push(rate);
    }
    return [...groups.values()];
  }, [hospitals]);

  const matches = useMemo(() => searchProcedures(query), [query]);
  const selected = PROCEDURES.find((procedure) => procedure.id === procedureId);
  const estimateInputs = getEstimateInputs(profile.benefits);
  const benefits: PatientBenefits | undefined =
    estimateInputs.ready
      ? {
        remainingDeductible: estimateInputs.remainingDeductible,
        remainingOop: estimateInputs.remainingOop,
        copay: selected?.copayCategory
          ? estimateInputs.copays[selected.copayCategory]
          : 0,
        coinsuranceRate: estimateInputs.benefitOverrides.coinsuranceRate,
      }
      : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSearchError("");
    setSearchSummary("");
    setHospitals([]);

    if (!selected) {
      setSearchError("Choose a procedure from the list.");
      return;
    }
    if (!location.trim()) {
      setSearchError("Enter a city or city/state to estimate costs.");
      return;
    }

    const results = searchSampleRates(selected.cptCode, location.trim());
    setHospitals(results);
    onEstimate?.(
      JSON.stringify({
        kind: "cost estimate",
        procedure: selected,
        location: location.trim(),
        results: results.slice(0, 10).map((rate) => ({
          hospital: rate.hospitalName,
          allowed: rate.negotiatedAmount,
          patientShare: patientEstimate(rate),
        })),
      }),
    );
    setSearchSummary(
      "These estimates use built-in demonstration data, not actual hospital or insurer rates.",
    );
    if (results.length === 0) {
      setSearchError(
        "No estimates are available for that location. Try Pittsburgh, PA; Boston, MA; Chicago, IL; or Seattle, WA.",
      );
    }
  }

  function patientEstimate(
    hospital: SampleHospitalRate,
  ): PatientShare | undefined {
    if (!benefits) {
      return undefined;
    }
    return estimatePatientShare(hospital.negotiatedAmount, benefits);
  }

  function selectEstimate(rate: SampleHospitalRate, share: PatientShare) {
    if (!selected) return;
    onSelectEstimate?.({
      version: 1,
      profileId: profile.id,
      procedureId: selected.id,
      cptCode: selected.cptCode,
      displayName: selected.displayName,
      rateId: rate.hospitalId,
      hospitalName: rate.hospitalName,
      location: rate.location,
      rateLabel: rate.planName,
      negotiatedAmount: rate.negotiatedAmount,
      share,
      createdAt: new Date().toISOString(),
    });
  }

  return (
    <div className="cost-layout">
      <section className="panel cost-panel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">BEFORE CARE</div>
            <h2>Estimate your costs</h2>
            <p>
              Estimates use built-in demonstration data and are not specific
              to your insurer or plan.
            </p>
          </div>
        </div>
        <form className="cost-form" onSubmit={submit}>
          <div className="fields">
            <div className="cost-span-2 cost-procedure-field">
              <label htmlFor="cost-procedure">Procedure</label>
              <span className="cost-procedure-input">
                <input
                  id="cost-procedure"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setProcedureId("");
                    setHospitals([]);
                  }}
                  placeholder="e.g. MRI of the knee, colonoscopy, ER visit"
                  aria-autocomplete="list"
                />
                {query && (
                  <button
                    type="button"
                    className="icon-button cost-procedure-clear"
                    aria-label="Clear procedure"
                    onClick={() => {
                      setQuery("");
                      setProcedureId("");
                      setHospitals([]);
                      setSearchError("");
                      setSearchSummary("");
                    }}
                  >
                    <X size={17} />
                  </button>
                )}
              </span>
              <small>
                {selected
                  ? `Selected: ${selected.displayName} (CPT ${selected.cptCode})`
                  : "Select a procedure and code to search."}
              </small>
            </div>
          </div>
          <ul className="cost-suggestions" role="listbox" aria-label="Procedures">
            {(query ? matches : PROCEDURES).map((procedure) => (
              <li key={procedure.id}>
                <button
                  type="button"
                  className={
                    procedureId === procedure.id
                      ? "cost-suggestion active"
                      : "cost-suggestion"
                  }
                  onClick={() => {
                    setProcedureId(procedure.id);
                    setQuery(procedure.displayName);
                    setHospitals([]);
                  }}
                >
                  <strong>{procedure.displayName}</strong>
                  <span>CPT {procedure.cptCode}</span>
                </button>
              </li>
            ))}
            {query && matches.length === 0 && (
              <li className="cost-empty">No matching procedure in the search list.</li>
            )}
          </ul>
          <div className="fields">
            <label className="cost-span-2">
              Location
              <input
                value={location}
                onChange={(event) => {
                  setLocation(event.target.value);
                  setHospitals([]);
                }}
                placeholder="City or city/state, e.g. Pittsburgh, PA"
              />
              <small>
                Available locations: Pittsburgh, PA; Boston, MA; Chicago, IL;
                and Seattle, WA.
              </small>
            </label>
          </div>
          <div className="context-note cost-benefit-note">
            Patient responsibility uses the reviewed benefits saved in My
            Insurance. It is calculated only when those benefits are complete,
            individual, and include a copay category that matches
            the selected procedure.
          </div>
          <BenefitsSummary value={profile.benefits} />
          {!estimateInputs.ready && (
            <div className="context-note cost-benefit-note">
              <strong>Patient estimates unavailable</strong>
              <ul>
                {estimateInputs.missing.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <button type="button" className="text-button" onClick={onBack}>
                Update benefits in My Insurance
              </button>
            </div>
          )}
          <p className="cost-template">
            The saved primary-care copay is used for established office visits,
            and the emergency copay for emergency-department visits. Other
            procedures need a matching service-specific copay rule before a
            patient estimate can be calculated.
          </p>
          {searchError && (
            <div role="alert" className="error">
              {searchError}
            </div>
          )}
          <div className="step-footer">
            <button type="button" className="text-button" onClick={onBack}>
              <ArrowLeft size={16} />
              Back to my insurance
            </button>
            <button className="primary" type="submit">
              Estimate costs
              <ArrowRight size={17} />
            </button>
          </div>
        </form>
      </section>
      {(searchError || searchSummary || hospitals.length > 0) && (
        <section className="panel cost-panel hospital-search" aria-live="polite">
          <div className="section-heading">
            <div>
              <div className="eyebrow">COST ESTIMATE</div>
              <h2>Estimated costs</h2>
            </div>
          </div>
          {searchSummary && <p className="cost-template">{searchSummary}</p>}
          {hospitalGroups.length > 0 && (
            <div className="hospital-results">
              {hospitalGroups.map((hospital) => (
                <article className="hospital-card" key={hospital.ccn}>
                  <div>
                    <h3>{hospital.hospitalName}</h3>
                    <p>{hospital.location}</p>
                  </div>
                  <div className="hospital-rates">
                    {hospital.rates.map((rate) => {
                      const estimate = patientEstimate(rate);
                      return (
                        <section
                          className="hospital-rate"
                          key={rate.hospitalId}
                        >
                          <div className="hospital-rate-header">
                            <div>
                              <span className="hospital-price-label">
                                Pricing basis
                              </span>
                              <p>{rate.planName}</p>
                            </div>
                            <div className="hospital-rate-amount">
                              <strong className="hospital-price">
                                {money(rate.negotiatedAmount)}
                              </strong>
                              <span className="hospital-price-label">
                                Estimated rate
                              </span>
                            </div>
                          </div>
                          {estimate ? (
                            <div className="hospital-estimate">
                              <span>Estimated patient responsibility</span>
                              <strong>{money(estimate.patientPay)}</strong>
                              <small>
                                Deductible {money(estimate.deductible)} · Copay{" "}
                                {money(estimate.copay)} · Coinsurance{" "}
                                {money(estimate.coinsurance)}
                              </small>
                              {!selected?.copayCategory && (
                                <small>
                                  No service-specific copay category is
                                  available for this procedure; this estimate
                                  assumes a $0 copay.
                                </small>
                              )}
                              <small>
                                Uses your saved individual benefits and
                                demonstration pricing, not a confirmed plan
                                rate. Actual costs may differ.
                              </small>
                              {onSelectEstimate &&
                                (savedEstimate?.rateId === rate.hospitalId &&
                                savedEstimate.cptCode === rate.procedureCode ? (
                                  <span className="estimate-saved" role="status">
                                    Saved for bill comparison
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    className="secondary estimate-select"
                                    onClick={() => selectEstimate(rate, estimate)}
                                  >
                                    Use this estimate for my bill
                                  </button>
                                ))}
                            </div>
                          ) : (
                            <p className="hospital-estimate-note">
                              {!estimateInputs.ready
                                ? "Complete reviewed individual benefits in My Insurance before calculating patient responsibility."
                                : "Saved benefits are unavailable for this estimate."}
                            </p>
                          )}
                          <dl>
                            <dt>Estimated gross charge</dt>
                            <dd>{money(rate.grossCharge)}</dd>
                            <dt>Estimated cash price</dt>
                            <dd>{money(rate.cashPrice)}</dd>
                          </dl>
                          <span>Source: built-in demonstration data</span>
                        </section>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="context-note cost-disclaimer">
            Estimates are based on built-in demonstration data, not verified
            hospital or insurer rates. They are not a quote, prior
            authorization, or explanation of benefits; your actual costs may
            differ.
          </div>
        </section>
      )}
    </div>
  );
}
