import { extractDocument } from "../extract";
import type { BillDocument } from "./types";

export { MAX_BYTES, validateFile } from "../extract";
export const MAX_BILL_FILES = 4;

// Reuses the intake reader (PDF text + image OCR). The returned document is
// never added to the plan profile, so plan retrieval cannot see bill text.
export async function extractBillDocument(
  file: File,
  kind: BillDocument["kind"],
  progress: (message: string) => void,
): Promise<BillDocument> {
  const doc = await extractDocument(file, "plan", progress);
  return {
    id: doc.id,
    name: doc.name,
    kind,
    mime: doc.mime,
    size: doc.size,
    text: doc.text,
    status: doc.status,
    message: billMessage(doc.text, doc.message),
  };
}

function billMessage(text: string, message?: string) {
  if (!message) return undefined;
  if (message.includes("100 pages")) return message;
  if (!text.trim())
    return "No text could be read from this file. Try a clearer photo or a text-based PDF, or add the charges manually.";
  if (message.includes("no readable text"))
    return "Some pages had no readable text (scanned PDF pages need a photo upload instead). Check the charges below.";
  return "Some text could not be read. Check the charges below against your paper copy.";
}

export function textBillDocument(
  name: string,
  kind: BillDocument["kind"],
  text: string,
): BillDocument {
  return {
    id: crypto.randomUUID(),
    name,
    kind,
    mime: "text/plain",
    size: text.length,
    text,
    status: "ready",
  };
}
