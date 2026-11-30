import type { BillDocument, BillLineItem, MoneyField } from "./types";

type Column = MoneyField | "ignored";

const columnLabels: [Column, RegExp][] = [
  [
    "patientResponsibility",
    /\b(?:you owe|amount you owe|what you owe|your (?:share|responsibility|cost)|patient (?:responsibility|balance|share|owes)|member (?:responsibility|owes)|balance due)\b/gi,
  ],
  [
    "insurerPaid",
    /\b(?:plan paid|paid by (?:plan|insurer|insurance)|insurance paid|insurer paid|plan payment|amount paid|plan pays|insurance payment)\b/gi,
  ],
  [
    "allowed",
    /\b(?:allowed(?: amount)?|approved amount|plan allowance|negotiated (?:rate|amount))\b/gi,
  ],
  [
    "adjustment",
    /\b(?:adjustments?|discounts?|not allowed|network savings|plan discount|contractual)\b/gi,
  ],
  [
    "billed",
    /\b(?:amount billed|billed(?: amount)?|total charges?|charges?|provider charged?|amount charged)\b/gi,
  ],
  ["ignored", /\b(?:deductible|copay(?:ment)?|co-?insurance)\b/gi],
];

const CODE = /(?<![\d.$,])\b(\d{5}|[A-V]\d{4})\b(?![.,]\d)/;
const MONEY =
  /(\(|-\s*)?\$?\s*(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})\b\)?/g;
const DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b|\b(\d{4})-(\d{2})-(\d{2})\b/;
const DENIED = /\b(?:denied|denial|not covered|non-?covered|rejected)\b/i;
const UNITS = /\b(?:qty|quantity|units?)\s*[:#]?\s*(\d{1,3})\b|\bx\s?(\d{1,3})\b/i;
const HEADER_HINT = /\b(?:code|cpt|hcpcs|description|service|date)\b/i;
const STATED_DUE =
  /\b(?:balance due|amount due|total (?:patient )?(?:balance|responsibility)|total you owe|patient balance|please pay|pay this amount)\b/i;

export type ParsedDocument = {
  items: BillLineItem[];
  statedPatientDue?: string;
  columns: MoneyField[];
};

function headerColumns(line: string): Column[] {
  const hits: { index: number; end: number; column: Column }[] = [];
  for (const [column, pattern] of columnLabels)
    for (const match of line.matchAll(pattern))
      hits.push({
        index: match.index,
        end: match.index + match[0].length,
        column,
      });
  hits.sort((a, b) => a.index - b.index || b.end - a.end);
  const kept: typeof hits = [];
  for (const hit of hits)
    if (!kept.length || hit.index >= kept[kept.length - 1].end) kept.push(hit);
  return kept.map((h) => h.column);
}

function normalizeMoney(whole: string, cents: string) {
  return `${Number(whole.replace(/,/g, ""))}.${cents}`;
}

function amountsIn(line: string) {
  return [...line.matchAll(MONEY)].map((m) => ({
    value: normalizeMoney(m[2], m[3]),
    text: m[0],
  }));
}

export function normalizeDate(raw: string): string {
  const m = raw.match(DATE);
  if (!m) return "";
  if (m[4]) return `${m[4]}-${m[5]}-${m[6]}`;
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

function describe(line: string, code: string) {
  return line
    .replace(DATE, " ")
    .replace(MONEY, " ")
    .replace(new RegExp(`\\b${code}\\b(?:-[A-Z0-9]{2})?`), " ")
    .replace(UNITS, " ")
    .replace(/\b(?:CPT|HCPCS|code|svc|service)\b[:#]?/gi, " ")
    .replace(/[|•·]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Conservative: amounts are mapped to columns only when a header was found and
// the line has exactly one amount per header money column. Anything else is
// left blank for the user to fill in. Blank never means $0.
export function parseBillText(doc: BillDocument): ParsedDocument {
  const lines = doc.text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const items: BillLineItem[] = [];
  let columns: Column[] = [];
  let unitsColumn = false;
  let statedPatientDue: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const amounts = amountsIn(line);
    const code = line.match(CODE)?.[1];
    if (!amounts.length) {
      const header = headerColumns(line);
      if (
        !code &&
        HEADER_HINT.test(line) &&
        header.some((c) => c !== "ignored")
      ) {
        columns = header;
        unitsColumn = /\b(?:qty|quantity|units?)\b/i.test(line);
      }
      continue;
    }
    if (!code) {
      if (STATED_DUE.test(line) && amounts.length === 1)
        statedPatientDue = amounts[0].value;
      continue;
    }
    const item: BillLineItem = {
      id: crypto.randomUUID(),
      source: doc.kind,
      documentId: doc.id,
      documentName: doc.name,
      code,
      description: describe(line, code),
      serviceDate: normalizeDate(line),
      units: line.match(UNITS)?.slice(1).find(Boolean) ?? "",
      billed: "",
      allowed: "",
      insurerPaid: "",
      adjustment: "",
      patientResponsibility: "",
      denied: DENIED.test(line) || DENIED.test(lines[i + 1] ?? ""),
      rawLine: line,
      needsReview: false,
    };
    const trailingUnits = unitsColumn
      ? item.description.match(/\s(\d{1,3})$/)
      : null;
    if (!item.units && trailingUnits) {
      item.units = trailingUnits[1];
      item.description = item.description.slice(0, trailingUnits.index).trim();
    }
    if (columns.length === amounts.length) {
      columns.forEach((column, index) => {
        if (column !== "ignored") item[column] = amounts[index].value;
      });
    } else if (doc.kind === "bill" && amounts.length === 1 && !columns.length) {
      item.billed = amounts[0].value;
    } else {
      item.needsReview = true;
    }
    if (!item.description) item.needsReview = true;
    items.push(item);
  }
  return {
    items,
    statedPatientDue,
    columns: columns.filter((c): c is MoneyField => c !== "ignored"),
  };
}

export function emptyLineItem(source: BillDocument["kind"]): BillLineItem {
  return {
    id: crypto.randomUUID(),
    source,
    documentId: "",
    documentName: "Added manually",
    code: "",
    description: "",
    serviceDate: "",
    units: "",
    billed: "",
    allowed: "",
    insurerPaid: "",
    adjustment: "",
    patientResponsibility: "",
    denied: false,
    rawLine: "",
    needsReview: true,
  };
}

export function toAmount(value: string): number | undefined {
  const trimmed = value.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return undefined;
  return Number(trimmed);
}
