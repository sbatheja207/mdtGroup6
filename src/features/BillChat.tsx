import { SourceCitation } from './SourceCitation';
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type Ref,
} from "react";
import { formatChatMath, askModel, retrieve, type Message, type Source } from "../lib/chatbot/chat";
import "./InsuranceChat.css";

export function BillChat({
  ref,
  sources,
  question,
  hasEob,
}: {
  ref?: Ref<HTMLElement>;
  sources: Source[];
  question?: { text: string; id: number };
  hasEob: boolean;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [partial, setPartial] = useState("");
  const [partialSources, setPartialSources] = useState<Source[]>([]);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const thread = useRef<HTMLDivElement>(null);
  const sendRef = useRef<(text: string) => void>(() => {});

  useEffect(() => () => controller.current?.abort(), []);
  useLayoutEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [messages, partial, busy]);

  async function send(text: string) {
    const content = text.trim();
    if (!content) return;
    if (controller.current) {
      setDraft(content);
      return;
    }
    const next: Message[] = [...messages, { role: "user", content }];
    setMessages(next);
    setDraft("");
    setError("");
    const context = [...sources.map(source => ({...source})), ...retrieve(next.filter(m => m.role === "user").slice(-3).map(m => m.content).join(" "))].slice(0, 20);
    setPartialSources(context);
    setBusy(true);
    setPartial("");
    const c = new AbortController();
    controller.current = c;
    let generated = "";
    try {
      const result = await askModel(
        next.slice(-10),
        context,
        c.signal,
        (answer) => {
          generated = answer;
          setPartial(answer);
        },
        "bill",
      );
      generated = result.answer;
      if (result.truncated)
        setError(
          "The answer reached its length limit. Ask ClearCover to continue.",
        );
    } catch (e) {
      if (!c.signal.aborted)
        setError(
          `${e instanceof Error ? e.message : "Unable to answer."} Follow-up questions need the local Ollama model running (see CHATBOT.md).`,
        );
    } finally {
      if (generated.trim())
        setMessages([...next, { role: "assistant", content: generated.trim(), sources: context }]);
      setPartial("");
      controller.current = null;
      setBusy(false);
    }
  }
  sendRef.current = (text) => void send(text);

  useEffect(() => {
    if (question) sendRef.current(question.text);
  }, [question]);

  function submit(e: FormEvent) {
    e.preventDefault();
    void send(draft);
  }

  return (
    <section ref={ref} className="panel insurance-chat bill-chat">
      <div className="eyebrow">AFTER CARE · BILL QUESTIONS</div>
      <h2>Ask about your bill</h2>
      <p>
        Answers use the charges you reviewed, the comparison above
        {hasEob ? ", your EOB" : ""} and your saved benefits. Your name and
        member ID are not sent.
      </p>
      <div className="cc-chat-main">
        <div ref={thread} className="chat-thread" aria-live="polite">
          {messages.length === 0 && !busy && (
            <p className="cc-chat-welcome">
              Try “Why is my bill higher than my EOB?” or “What should I ask
              the billing office?”
            </p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`chat-message ${m.role}`}>
              <strong>{m.role === "user" ? "You" : "ClearCover"}</strong>
              {m.role === "assistant" ? (
                <div className="cc-markdown">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{ a: ({href, children}) => href?.startsWith('#cc-source-') ? <SourceCitation href={href} sources={m.sources}>{children}</SourceCitation> : <a href={href} target="_blank" rel="noreferrer">{children}</a> }}>
                    {formatChatMath(m.content)}
                  </ReactMarkdown>
                </div>
              ) : (
                <div>{m.content}</div>
              )}
            </div>
          ))}
          {busy &&
            (partial ? (
              <div className="chat-message assistant">
                <strong>ClearCover</strong>
                <div className="cc-markdown">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{ a: ({href, children}) => href?.startsWith('#cc-source-') ? <SourceCitation href={href} sources={partialSources}>{children}</SourceCitation> : <a href={href} target="_blank" rel="noreferrer">{children}</a> }}>
                    {partial}
                  </ReactMarkdown>
                </div>
              </div>
            ) : (
              <p>Preparing response…</p>
            ))}
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <form onSubmit={submit}>
          <textarea
            aria-label="Question about your bill"
            value={draft}
            maxLength={2000}
            rows={3}
            placeholder="Ask about a charge, your share, or what to do next"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!busy && draft.trim() && !e.repeat)
                  e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <small>Enter to send · Shift + Enter for a new line</small>
          {busy ? (
            <button
              type="button"
              className="secondary"
              onClick={() => controller.current?.abort()}
            >
              Stop generating
            </button>
          ) : (
            <button className="primary" disabled={!draft.trim()}>
              Ask a question
            </button>
          )}
        </form>
        <small>
          AI may make mistakes. Confirm amounts with your provider and insurer.
          Not medical, legal or financial advice.
        </small>
      </div>
    </section>
  );
}
