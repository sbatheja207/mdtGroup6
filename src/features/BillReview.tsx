import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Info,
  LoaderCircle,
  MessageCircle,
  Plus,
  ReceiptText,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { PlanProfile } from "../lib/plan";
import type { BillDocument, BillLineItem, SavedEstimate } from "../lib/bill/types";
import {
  extractBillDocument,
  MAX_BILL_FILES,
  textBillDocument,
  validateFile,
} from "../lib/bill/upload";
import { emptyLineItem, parseBillText, toAmount } from "../lib/bill/parse";
import { compareBill, money, type BillFlag } from "../lib/bill/compare";
import {
  billSources,
  chargeQuestion,
  estimateText,
  headline,
  splitText,
} from "../lib/bill/explain";
import { sampleBillText, sampleEobText } from "../lib/bill/sampleBill";
import { BillChat } from "./BillChat";
import "./BillReview.css";

type Step = "upload" | "review" | "explain";
const steps: [Step, string][] = [
  ["upload", "Upload bill & EOB"],
  ["review", "Check the charges"],
  ["explain", "Explanation"],
];
const moneyColumns = [
  ["billed", "Billed"],
  ["allowed", "Allowed"],
  ["insurerPaid", "Plan paid"],
  ["patientResponsibility", "You owe"],
] as const;

export function BillReview({
  profile,
  estimate,
  onNavigate,
}: {
  profile: PlanProfile | undefined;
  estimate: SavedEstimate | undefined;
  onNavigate: (page: "plan" | "cost") => void;
}) {
  const [step, setStep] = useState<Step>("upload");
  const [documents, setDocuments] = useState<BillDocument[]>([]);
  const [items, setItems] = useState<BillLineItem[]>([]);
  const [billDue, setBillDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [question, setQuestion] = useState<{ text: string; id: number }>();
  const chatRef = useRef<HTMLElement>(null);

  const comparison = useMemo(
    () =>
      compareBill({ items, estimate, profile, statedPatientDue: billDue }),
    [items, estimate, profile, billDue],
  );
  const sources = useMemo(
    () => billSources(comparison, profile),
    [comparison, profile],
  );

  function addParsed(doc: BillDocument) {
    const parsed = parseBillText(doc);
    setDocuments((prev) => [...prev, doc]);
    setItems((prev) => [...prev, ...parsed.items]);
    if (doc.kind === "bill" && parsed.statedPatientDue)
      setBillDue((prev) => prev || parsed.statedPatientDue!);
  }

  async function addFiles(files: File[], kind: BillDocument["kind"]) {
    if (busy || !files.length) return;
    setError("");
    if (files.length + documents.length > MAX_BILL_FILES) {
      setError("You can add up to four files. Remove one before adding more.");
      return;
    }
    const invalid = files.map(validateFile).filter(Boolean);
    if (invalid.length) {
      setError(invalid.join(" "));
      return;
    }
    setBusy(true);
    try {
      for (const file of files)
        addParsed(await extractBillDocument(file, kind, setProgress));
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  function loadSample() {
    setDocuments([]);
    setItems([]);
    setBillDue("");
    addParsed(
      textBillDocument("fictional-demo-bill.txt", "bill", sampleBillText),
    );
    addParsed(textBillDocument("fictional-demo-eob.txt", "eob", sampleEobText));
    setError("");
  }

  function removeDocument(id: string) {
    const doc = documents.find((d) => d.id === id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    setItems((prev) => prev.filter((i) => i.documentId !== id));
    if (doc?.kind === "bill") setBillDue("");
  }

  function updateItem(id: string, patch: Partial<BillLineItem>) {
    setItems((prev) =>
      prev.map((i) =>
        i.id === id ? { ...i, ...patch, needsReview: false } : i,
      ),
    );
  }

  function go(next: Step) {
    setError("");
    if (next !== "upload" && !items.length) {
      setError(
        "No charges were found yet. Upload a bill or EOB, or add the charges manually.",
      );
      setStep("review");
      return;
    }
    if (next === "explain") {
      const invalid = items.find((i) =>
        moneyColumns.some(([key]) => i[key] && toAmount(i[key]) === undefined),
      );
      if (invalid) {
        setError(
          `Check the amounts for ${invalid.code || "a charge"}: use numbers like 125.00, or leave a blank if the document doesn't say.`,
        );
        return;
      }
      if (billDue && toAmount(billDue) === undefined) {
        setError("Enter the bill's balance due as a number, or leave it blank.");
        return;
      }
    }
    setStep(next);
  }

  function ask(text: string) {
    setQuestion({ text, id: Date.now() });
    requestAnimationFrame(() =>
      chatRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  const review = comparison.flags.filter((f) => f.severity === "review");
  const info = comparison.flags.filter((f) => f.severity === "info");

  return (
    <div className="bill-layout">
      <section className="panel bill-panel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">DURING & AFTER CARE</div>
            <h2>Understand your bill</h2>
            <p>
              Upload your itemized bill and your insurer’s explanation of
              benefits (EOB). Files are read on your device and kept separate
              from your plan documents.
            </p>
          </div>
        </div>
        <ol className="steps bill-steps" aria-label="Bill review progress">
          {steps.map(([key, label], index) => {
            const current = steps.findIndex(([s]) => s === step);
            return (
              <li
                key={key}
                className={
                  key === step ? "current" : current > index ? "done" : ""
                }
                aria-current={key === step ? "step" : undefined}
              >
                <span>
                  {current > index ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    `0${index + 1}`
                  )}
                </span>
                {label}
              </li>
            );
          })}
        </ol>
        <StatusNotes
          profile={profile}
          estimate={estimate}
          missing={comparison.benefitsMissing}
          onNavigate={onNavigate}
        />
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}

        {step === "upload" && (
          <div className="step-content">
            <div className="bill-dropzones">
              <BillDropzone
                kind="bill"
                title="Itemized bill"
                hint="From the hospital or provider"
                busy={busy}
                progress={progress}
                onFiles={(files) => void addFiles(files, "bill")}
              />
              <BillDropzone
                kind="eob"
                title="Explanation of benefits"
                hint="From your insurer, usually marked “This is not a bill”"
                busy={busy}
                progress={progress}
                onFiles={(files) => void addFiles(files, "eob")}
              />
            </div>
            <p className="file-note">
              PDF, JPG, or PNG · Up to 10 MB each · 4 files max. Use fictional
              documents only.
            </p>
            {documents.length > 0 && (
              <div className="document-list">
                {documents.map((d) => (
                  <div className="document" key={d.id}>
                    <FileText size={20} />
                    <div>
                      <strong>{d.name}</strong>
                      <small>
                        {d.kind === "eob" ? "EOB" : "Itemized bill"} ·{" "}
                        {items.filter((i) => i.documentId === d.id).length}{" "}
                        charge line(s) found
                      </small>
                      {d.message && (
                        <p className="document-warning">{d.message}</p>
                      )}
                      {d.text.trim() && (
                        <details>
                          <summary>View extracted text</summary>
                          <pre>{d.text}</pre>
                        </details>
                      )}
                    </div>
                    <button
                      className="icon-button"
                      aria-label={`Remove ${d.name}`}
                      disabled={busy}
                      onClick={() => removeDocument(d.id)}
                    >
                      <X size={17} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="sample-row">
              <span>Practicing the demo?</span>
              <button
                className="inline-button"
                disabled={busy}
                onClick={loadSample}
              >
                Try a sample bill and EOB <ArrowRight size={14} />
              </button>
            </div>
            <div className="step-footer">
              <button
                className="text-button"
                disabled={busy}
                onClick={() => setStep("review")}
              >
                Enter charges manually
              </button>
              <button
                className="primary"
                disabled={busy || !documents.length}
                onClick={() => go("review")}
              >
                Check the charges
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        )}

        {step === "review" && (
          <div className="step-content">
            <p className="bill-hint">
              Check each line against your paper copy. Leave an amount blank if
              the document doesn’t show it; blanks are treated as unknown, not
              $0.
            </p>
            {(["bill", "eob"] as const).map((source) => (
              <div key={source} className="bill-table-group">
                <div className="bill-table-heading">
                  <h3>{source === "eob" ? "EOB lines" : "Bill lines"}</h3>
                  <button
                    className="text-button"
                    onClick={() =>
                      setItems((prev) => [...prev, emptyLineItem(source)])
                    }
                  >
                    <Plus size={15} /> Add a line
                  </button>
                </div>
                <LineItemTable
                  items={items.filter((i) => i.source === source)}
                  onChange={updateItem}
                  onRemove={(id) =>
                    setItems((prev) => prev.filter((i) => i.id !== id))
                  }
                />
              </div>
            ))}
            <label className="bill-due">
              Balance due on the bill
              <input
                value={billDue}
                inputMode="decimal"
                placeholder="Leave blank if not shown"
                onChange={(e) => setBillDue(e.target.value)}
              />
            </label>
            <div className="step-footer">
              <button className="text-button" onClick={() => setStep("upload")}>
                <ArrowLeft size={16} />
                Back
              </button>
              <button className="primary" onClick={() => go("explain")}>
                Explain my bill
                <ArrowRight size={17} />
              </button>
            </div>
          </div>
        )}

        {step === "explain" && (
          <div className="step-content bill-explain">
            <div className="bill-totals" aria-label="Who pays what">
              <Total
                label="Allowed by your plan"
                value={comparison.totals.allowed}
              />
              <Total
                label="Your plan pays"
                value={comparison.totals.insurerPaid}
              />
              <Total
                label="You owe (per EOB)"
                value={comparison.totals.patient}
                strong
              />
              <Total
                label="Bill balance due"
                value={comparison.totals.billPatientDue}
              />
            </div>
            <p className="bill-headline">{headline(comparison)}</p>
            {comparison.splits.length > 0 && (
              <ul className="bill-splits">
                {comparison.splits.map((s) => (
                  <li key={s.item.id}>
                    {splitText(s)}
                    <button
                      className="inline-button"
                      onClick={() => ask(chargeQuestion(s.item))}
                    >
                      Ask about this charge
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="bill-card">
              <h3>Compared with your estimate</h3>
              {comparison.estimate ? (
                <>
                  <EstimateTable comparison={comparison} />
                  {estimateText(comparison).map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                  <small>
                    Estimates used synthetic sample prices and are not a quote.
                    Differences are prompts to ask questions, not proof of an
                    error.
                  </small>
                </>
              ) : (
                <p>
                  No estimate was saved this session. Run an estimate for the
                  same procedure and choose “Use this estimate for my bill” to
                  compare.
                </p>
              )}
            </div>

            <div className="bill-card">
              <h3>
                {review.length
                  ? `${review.length} item(s) worth a closer look`
                  : "Nothing stood out"}
              </h3>
              {review.length === 0 && (
                <p>
                  No mismatches were found between the bill, the EOB and your
                  estimate. Still check names, dates and the provider before
                  paying.
                </p>
              )}
              <FlagList flags={review} onAsk={ask} />
              {info.length > 0 && (
                <>
                  <h4>Good to know</h4>
                  <FlagList flags={info} onAsk={ask} />
                </>
              )}
            </div>

            <div className="step-footer">
              <button className="text-button" onClick={() => setStep("review")}>
                <ArrowLeft size={16} />
                Edit charges
              </button>
              <button
                className="secondary"
                onClick={() => ask("Summarize what I owe on this bill and what I should do next.")}
              >
                <MessageCircle size={16} />
                Ask a follow-up question
              </button>
            </div>
          </div>
        )}
      </section>
      {step === "explain" && (
        <BillChat
          ref={chatRef}
          sources={sources}
          question={question}
          hasEob={comparison.eobItems.length > 0}
        />
      )}
    </div>
  );
}

function StatusNotes({
  profile,
  estimate,
  missing,
  onNavigate,
}: {
  profile: PlanProfile | undefined;
  estimate: SavedEstimate | undefined;
  missing: string[];
  onNavigate: (page: "plan" | "cost") => void;
}) {
  return (
    <div className="bill-status">
      {!profile ? (
        <div className="context-note">
          <Info size={17} />
          <span>
            No saved insurance yet. ClearCover can explain what the documents
            say, but can’t check your share against your benefits.{" "}
            <button className="inline-button" onClick={() => onNavigate("plan")}>
              Add your insurance
            </button>
          </span>
        </div>
      ) : missing.length > 0 ? (
        <div className="context-note">
          <Info size={17} />
          <span>
            Your saved benefits are incomplete, so your expected share can’t be
            recalculated. Missing: {missing.join("; ")}.{" "}
            <button className="inline-button" onClick={() => onNavigate("plan")}>
              Update benefits
            </button>
          </span>
        </div>
      ) : null}
      {estimate ? (
        <div className="context-note">
          <CheckCircle2 size={17} />
          <span>
            Comparing with your estimate: <strong>{estimate.displayName}</strong>{" "}
            (CPT {estimate.cptCode}) at {estimate.hospitalName},{" "}
            {money(estimate.share.patientPay)} estimated for you.
          </span>
        </div>
      ) : (
        <div className="context-note">
          <Info size={17} />
          <span>
            No estimate saved this session.{" "}
            <button className="inline-button" onClick={() => onNavigate("cost")}>
              Estimate a cost first
            </button>{" "}
            to compare the bill with what you expected.
          </span>
        </div>
      )}
    </div>
  );
}

function BillDropzone({
  kind,
  title,
  hint,
  busy,
  progress,
  onFiles,
}: {
  kind: BillDocument["kind"];
  title: string;
  hint: string;
  busy: boolean;
  progress: string;
  onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className={"dropzone bill-dropzone" + (busy ? " busy" : "")}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="upload-icon">
        {busy ? (
          <LoaderCircle className="spin" size={22} />
        ) : kind === "bill" ? (
          <ReceiptText size={22} />
        ) : (
          <Upload size={22} />
        )}
      </div>
      <h3>{title}</h3>
      <p>
        {busy ? (
          progress || "Reading…"
        ) : (
          <>
            {hint}.{" "}
            <button
              className="inline-button"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              Browse files
            </button>
          </>
        )}
      </p>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        disabled={busy}
        aria-label={`Upload ${title.toLowerCase()}`}
        accept="application/pdf,image/jpeg,image/png"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </div>
  );
}

function LineItemTable({
  items,
  onChange,
  onRemove,
}: {
  items: BillLineItem[];
  onChange: (id: string, patch: Partial<BillLineItem>) => void;
  onRemove: (id: string) => void;
}) {
  if (!items.length)
    return <p className="muted">No lines yet.</p>;
  return (
    <div className="bill-table-wrap">
      <table className="bill-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Code</th>
            <th>Description</th>
            {moneyColumns.map(([key, label]) => (
              <th key={key}>{label}</th>
            ))}
            <th>Denied</th>
            <th>
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.id}
              className={item.needsReview ? "needs-review" : undefined}
              title={item.rawLine ? `Read from: ${item.rawLine}` : undefined}
            >
              <td>
                <input
                  aria-label="Service date"
                  value={item.serviceDate}
                  placeholder="YYYY-MM-DD"
                  onChange={(e) =>
                    onChange(item.id, { serviceDate: e.target.value })
                  }
                />
              </td>
              <td>
                <input
                  aria-label="Billing code"
                  value={item.code}
                  maxLength={12}
                  onChange={(e) =>
                    onChange(item.id, { code: e.target.value.trim().toUpperCase() })
                  }
                />
              </td>
              <td>
                <input
                  aria-label="Description"
                  value={item.description}
                  onChange={(e) =>
                    onChange(item.id, { description: e.target.value })
                  }
                />
              </td>
              {moneyColumns.map(([key, label]) => (
                <td key={key}>
                  <input
                    aria-label={label}
                    inputMode="decimal"
                    value={item[key]}
                    placeholder="—"
                    onChange={(e) => onChange(item.id, { [key]: e.target.value })}
                  />
                </td>
              ))}
              <td>
                <input
                  type="checkbox"
                  aria-label="Marked denied or not covered"
                  checked={item.denied}
                  onChange={(e) => onChange(item.id, { denied: e.target.checked })}
                />
              </td>
              <td>
                <button
                  className="icon-button"
                  aria-label={`Remove ${item.code || "line"}`}
                  onClick={() => onRemove(item.id)}
                >
                  <Trash2 size={15} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Total({
  label,
  value,
  strong,
}: {
  label: string;
  value: number | undefined;
  strong?: boolean;
}) {
  return (
    <div className={strong ? "bill-total strong" : "bill-total"}>
      <span>{label}</span>
      <strong>{value === undefined ? "Not shown" : money(value)}</strong>
    </div>
  );
}

function EstimateTable({
  comparison,
}: {
  comparison: ReturnType<typeof compareBill>;
}) {
  const e = comparison.estimate!;
  const cell = (n: number | undefined) => (n === undefined ? "—" : money(n));
  return (
    <table className="bill-compare">
      <thead>
        <tr>
          <th />
          <th>Your estimate</th>
          <th>Actual (EOB)</th>
          {e.expected && <th>Expected from your benefits</th>}
        </tr>
      </thead>
      <tbody>
        <tr>
          <th>Price for {e.estimate.cptCode}</th>
          <td>{money(e.estimate.negotiatedAmount)}</td>
          <td>{cell(e.actualAllowed)}</td>
          {e.expected && <td>{money(e.expected.negotiatedAmount)}</td>}
        </tr>
        <tr>
          <th>Toward deductible</th>
          <td>{money(e.estimate.share.deductible)}</td>
          <td>—</td>
          {e.expected && <td>{money(e.expected.deductible)}</td>}
        </tr>
        <tr>
          <th>Copay + coinsurance</th>
          <td>{money(e.estimate.share.copay + e.estimate.share.coinsurance)}</td>
          <td>—</td>
          {e.expected && (
            <td>{money(e.expected.copay + e.expected.coinsurance)}</td>
          )}
        </tr>
        <tr>
          <th>You pay</th>
          <td>{money(e.estimate.share.patientPay)}</td>
          <td>{cell(e.actualPatient)}</td>
          {e.expected && <td>{money(e.expected.patientPay)}</td>}
        </tr>
      </tbody>
    </table>
  );
}

function FlagList({
  flags,
  onAsk,
}: {
  flags: BillFlag[];
  onAsk: (question: string) => void;
}) {
  return (
    <ul className="bill-flags">
      {flags.map((f, i) => (
        <li key={`${f.kind}-${f.itemId ?? i}`} className={f.severity}>
          {f.severity === "review" ? (
            <AlertTriangle size={17} />
          ) : (
            <Info size={17} />
          )}
          <div>
            <strong>{f.title}</strong>
            <p>{f.detail}</p>
            <button
              className="inline-button"
              onClick={() =>
                onAsk(`About "${f.title}": what does this mean for me and what should I ask?`)
              }
            >
              Ask about this
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
