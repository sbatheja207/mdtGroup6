// Original educational summaries; public reference links, not live policy data.
const glossary = "https://www.healthcare.gov/glossary/";
const cms = "https://www.cms.gov/medical-bill-rights";
export const knowledge = [
  [
    "Plan documents and evidence",
    "An insurance card identifies a plan but does not establish coverage. Summary of Benefits and Coverage (SBC) summarizes common benefits and limitations; Evidence of Coverage, certificate or plan document contains detailed terms. Check amendments, dates, exclusions, network and service-specific conditions. Conflicting or missing information requires insurer confirmation.",
    glossary,
  ],
  [
    "Premium deductible copay coinsurance",
    "Premium is the recurring cost of coverage, not usually counted toward deductible or out-of-pocket maximum. Deductible is the amount owed for applicable covered services before the plan begins paying. Copay is a fixed amount; coinsurance is a percentage of the allowed amount. Some services bypass deductible; copay and coinsurance may apply differently by service. Annual deductible is not remaining deductible.",
    glossary,
  ],
  [
    "Out-of-pocket maximum and family limits",
    "For applicable covered in-network benefits, the out-of-pocket maximum limits qualifying cost sharing during the plan year. Premiums, noncovered care and many out-of-network charges do not count. Individual and family accumulators may differ; embedded versus aggregate family deductibles matter. Do not infer current balances from annual limits.",
    glossary,
  ],
  [
    "Network HMO PPO EPO POS specialists",
    "Network participation depends on exact plan, provider, facility and date. HMO and EPO plans generally restrict nonemergency out-of-network coverage; PPO plans often allow it at higher cost; POS plans may require referrals. Specialist referrals and prior authorization are distinct. Verify clinician, facility, lab and anesthesia separately with insurer.",
    glossary,
  ],
  [
    "Prior authorization referral medical necessity",
    "Prior authorization is advance insurer review, not a guarantee of payment. A referral is a direction from a primary care provider when required. Coverage may also depend on medical necessity, diagnosis, coding, site of care and eligibility on service date. Ask insurer which requirements apply and obtain reference numbers.",
    glossary,
  ],
  [
    "Preventive versus diagnostic care",
    "Many non-grandfathered plans cover specified preventive services without cost sharing when requirements are met, generally in network. Diagnostic follow-up, symptoms, additional services or different coding may incur costs. Do not assume every annual visit or screening is free.",
    "https://www.healthcare.gov/coverage/preventive-care-benefits/",
  ],
  [
    "Allowed amount negotiated rate estimate",
    "Billed charge is provider list charge; allowed amount is the amount recognized by the plan. In-network patient share depends on applicable remaining deductible, copay, coinsurance and remaining out-of-pocket limit. Example only: allowed $500, remaining deductible $200, 20% coinsurance on remaining $300 gives $260 before other rules. Facility, professional and ancillary charges may be separate. Sample rates are not actual negotiated prices.",
    glossary,
  ],
  [
    "EOB explanation of benefits versus bill",
    "An EOB is not a bill. It explains claim processing, billed and allowed amounts, plan payment, adjustments, patient responsibility and denial or remark codes. Compare provider bill to the corresponding final EOB by service date, provider and claim. Account for prior payments and pending claims; ask for an itemized bill and clarification before paying disputed amounts.",
    cms,
  ],
  [
    "Denial appeals claims deadlines",
    "A denial may involve eligibility, exclusions, coding, missing information, authorization or medical necessity. Read the written denial and appeal instructions, deadline and required evidence. Request correction for billing errors; internal appeal and external review may be available depending on plan and issue. Do not invent deadlines.",
    "https://www.healthcare.gov/appeal-insurance-company-decision/",
  ],
  [
    "Surprise billing balance billing emergency",
    "Federal No Surprises Act protections generally apply to emergency services, certain out-of-network services at participating facilities, and air ambulance services for applicable coverage. Exceptions and notice/consent rules exist; ground ambulance is generally not covered by federal protections. State rules may add protections. Balance billing is billing beyond allowed amount and applicable cost sharing; verify applicability before concluding a bill is illegal.",
    cms,
  ],
  [
    "Good faith estimate self-pay",
    "Uninsured or self-pay patients generally can request a good faith estimate for scheduled care. A federal patient-provider dispute process may apply when a bill is at least $400 above the estimate from a provider or facility, subject to eligibility and deadlines. This is different from an insured cost estimate.",
    cms,
  ],
  [
    "Billing codes CPT HCPCS ICD modifiers",
    "Procedure codes describe services; diagnosis codes describe conditions; modifiers add context. Codes alone do not establish coverage or price. Compare itemized bill and EOB, ask about duplicate charges, units, facility fees and coding corrections. Do not infer diagnosis or recommend changing codes to obtain payment.",
    cms,
  ],
  [
    "Prescription formulary pharmacy",
    "Check formulary tier, pharmacy network, drug deductible, copay or coinsurance, quantity limits, step therapy and prior authorization. Medical and pharmacy benefits may have different rules. Ask about exceptions or covered alternatives with clinician and insurer.",
    glossary,
  ],
  [
    "Student insurance SHIP waiver eligibility",
    "Student health insurance plans and waiver requirements vary by institution, term and location. Check school waiver deadlines and minimum coverage requirements, plan effective dates, dependent eligibility, local network and referral rules. A waiver does not itself establish alternative coverage.",
    glossary,
  ],
  [
    "Financial assistance and payment plans",
    "Ask the billing office about itemized statements, financial assistance, discounts and payment plans. Nonprofit hospitals generally have financial assistance policies for eligible patients. Eligibility and covered providers vary. Do not promise forgiveness or advise ignoring a bill.",
    cms,
  ],
  [
    "Coordination of benefits and secondary coverage",
    "When multiple plans cover a person, coordination of benefits determines which pays first and how secondary coverage applies. Secondary coverage does not automatically pay every remaining charge. Confirm primary payer and submit required EOBs.",
    glossary,
  ],
].map(([label, text, url]) => ({
  label: `General guidance: ${label}`,
  text: `${text}\nReference: ${url}`,
}));
