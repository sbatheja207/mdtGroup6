import { useEffect, useRef, type ReactNode } from 'react';
import type { Source } from '../lib/chatbot/chat';
import type { PlanDocument } from '../lib/plan';

export function SourceCitation({href, sources, documents, children}: {
  href: string; sources?: Source[]; documents?: PlanDocument[]; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const objectUrl = useRef<string | null>(null);
  const match = /^#cc-source-(\d+)$/.exec(href);
  const source = match ? sources?.[Number(match[1]) - 1] : undefined;
  const document = source?.documentId ? documents?.find(d => d.id === source.documentId) : undefined;
  const url = source?.sourceUrl && /^https:\/\//i.test(source.sourceUrl) ? source.sourceUrl : undefined;
  useEffect(() => () => { if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }, []);
  function openDocument() {
    if (!document) return;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = URL.createObjectURL(document.blob);
    const link = window.document.createElement('a');
    link.href = objectUrl.current;
    link.download = document.name;
    link.click();
  }
  let text = source?.text ?? '';
  try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* plain text */ }
  return <>
    <button ref={trigger} type="button" className="cc-source-chip cc-source-button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>{children}</button>
    <dialog ref={dialog} className="cc-source-dialog" aria-label="Citation source" onClose={() => trigger.current?.focus()}>
      <div className="cc-source-heading"><strong>{source?.label ?? 'Source unavailable'}</strong><button type="button" aria-label="Close source" onClick={() => dialog.current?.close()}>×</button></div>
      {source ? <>
        <small>Evidence supplied to the assistant for this response</small>
        <pre>{text}</pre>
        {document && <button type="button" className="secondary" onClick={openDocument}>Open original file (download)</button>}
        {source.documentId && !document && <small>The original file is no longer available in your saved plan.</small>}
        {url && <a href={url} target="_blank" rel="noopener noreferrer">Visit reference website ↗</a>}
        {url && <small>Reference link has not been independently verified.</small>}
      </> : <p>This older response did not save its source details. Ask the question again to view its evidence.</p>}
    </dialog>
  </>;
}
