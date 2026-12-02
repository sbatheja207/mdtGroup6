import { SourceCitation } from './SourceCitation';
import { directAnswer } from '../lib/chatbot/reasoning';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { PlanProfile } from '../lib/plan';
import { formatChatMath, askModel, retrieve, requireReferences, renderSourceMarkers, type Message, type Source } from '../lib/chatbot/chat';
import { readHistory, writeHistory, relatedHistory, type Chat } from '../lib/chatbot/history';
import './InsuranceChat.css';
export function InsuranceChat({
  profile,
  estimates,
}: {
  profile?: PlanProfile;
  estimates: string[];
}) {
  const scope = profile?.id ?? 'guest';
  const [initial] = useState(() => {
    try {
      return { chats: readHistory(scope), error: '' };
    } catch {
      return {
        chats: [] as Chat[],
        error: 'Saved chats could not be loaded. History is disabled until you reload.',
      };
    }
  });
  const [chats, setChats] = useState(initial.chats);
  const chatsRef = useRef(chats);
  const [active, setActive] = useState<string | null>(initial.chats[0]?.id ?? null);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(initial.error);
  const [useHistory, setUseHistory] = useState(true);
  const [partial, setPartial] = useState('');
  const [partialSources, setPartialSources] = useState<Source[]>([]);
  const controller = useRef<AbortController | null>(null);
  const thread = useRef<HTMLDivElement>(null);
  const messages = chats.find((c) => c.id === active)?.messages ?? [];
  useEffect(() => () => controller.current?.abort(), []);
  useLayoutEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [active, chats, busy, error, partial]);
  function commit(next: Chat[]) {
    chatsRef.current = next;
    setChats(next);
    if (initial.error) return;
    try {
      writeHistory(scope, next);
      setStorageError('');
    } catch {
      setStorageError('Chat history could not be saved. Changes may be lost when you leave.');
    }
  }
  function select(id: string | null) {
    setActive(id);
    setQuestion('');
    setError('');
  }
  function remove(id: string) {
    if (!window.confirm('Delete this conversation permanently?')) return;
    const next = chatsRef.current.filter((c) => c.id !== id);
    commit(next);
    if (active === id) select(next[0]?.id ?? null);
  }
  function update(id: string, next: Message[]) {
    const existing = chatsRef.current.find((c) => c.id === id);
    const chat: Chat = {
      id,
      title: existing?.title ?? next[0].content.replace(/\s+/g, ' ').slice(0, 55),
      updatedAt: Date.now(),
      messages: next,
    };
    commit([chat, ...chatsRef.current.filter((c) => c.id !== id)]);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!question.trim() || busy || controller.current) return;
    const id = active ?? crypto.randomUUID();
    const next: Message[] = [...messages, { role: 'user', content: question.trim() }];
    const query = question.trim();
    const routeStarted = performance.now();
    const previousQuestion = [...messages].reverse().find(m => m.role === 'user')?.content ?? '';
    const priorVisitEstimate = directAnswer(previousQuestion, profile);
    const isVisitFollowup = priorVisitEstimate?.startsWith('Your estimated office visit copays') && /additional|extra|other (?:costs|charges)/i.test(query) && /cover|insurance|pay/i.test(query) && /visit|these|those|them/i.test(query);
    const direct = isVisitFollowup
      ? 'Not necessarily. The earlier estimate covers the listed office visit copays you pay, not every service performed during those visits. Tests, imaging or other separately billed services may have their own deductible, copay or coinsurance rules. Your plan may pay part of those charges, but the office visit copays alone do not establish how much. Check the specific service benefit before assuming it is covered in full.'
      : directAnswer(query, profile);
    console.info("[ClearCover] Answer route", {
      route: direct ? "deterministic" : "Ollama",
      routingMs: Math.round(performance.now() - routeStarted),
      reason: direct ? "Supported reviewed benefit" : "No safe direct answer matched",
    });
    if (direct) {
      setActive(id); setQuestion(''); setError('');
      const sources = retrieve(isVisitFollowup ? previousQuestion + ' ' + query : query, profile, estimates);
      const content = renderSourceMarkers(requireReferences(direct, previousQuestion + ' ' + query, sources), sources);
      update(id, [...next, { role: 'assistant', content, sources }]);
      return;
    }
    const context = [
      ...retrieve([...messages.filter(m => m.role === 'user').slice(-2).map(m => m.content), query].join(' '), profile, estimates),
      ...(useHistory ? relatedHistory(question, chatsRef.current, id) : []),
    ];
    setPartialSources(context);
    setBusy(true);
    setError('');
    setQuestion('');
    setActive(id);
    update(id, next);
    const c = new AbortController();
    controller.current = c;
    let generated = '';
    setPartial('');
    try {
      const result = await askModel(next.slice(-10), context, c.signal, (text) => {
        generated = text;
        setPartial(text);
      });
      generated = result.answer;
      if (result.truncated)
        setError(
          'The response reached its length limit. Ask ClearCover to continue from where it stopped.',
        );
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'Unable to answer');
    } finally {
      if (controller.current === c) {
        if (generated.trim())
          update(id, [...next, { role: 'assistant', content: generated.trim(), sources: context }]);
        setPartial('');
        controller.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <section className="panel insurance-chat">
      <div className="eyebrow">BEFORE CARE · INSURANCE ASSISTANT</div>
      <h2>Ask ClearCover</h2>
      <p>
        {profile
          ? `Using your saved ${profile.details.insurer} plan and ${profile.documents.length} document(s).`
          : 'No saved plan yet. Answers will be general guidance only.'}{' '}
        Coverage is not verified.
      </p>
      <div className="cc-chat-layout">
        <aside className="cc-chat-sidebar" aria-label="Chat history">
          <button type="button" className="primary" disabled={busy} onClick={() => select(null)}>
            + New chat
          </button>
          <h3>Recent chats</h3>
          <div className="cc-chat-list">
            {chats.length === 0 && <small>No saved chats yet.</small>}
            {chats.map((c) => (
              <div className={`cc-chat-item ${active === c.id ? 'selected' : ''}`} key={c.id}>
                <button
                  type="button"
                  disabled={busy}
                  aria-current={active === c.id ? 'true' : undefined}
                  title={c.title}
                  onClick={() => select(c.id)}
                >
                  {c.title}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Delete ${c.title}`}
                  title="Delete chat"
                  onClick={() => remove(c.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <label className="cc-chat-memory">
            <input
              type="checkbox"
              checked={useHistory}
              onChange={(e) => setUseHistory(e.target.checked)}
            />{' '}
            Use relevant past chats
          </label>
          {storageError && (
            <p role="alert" className="error">
              {storageError}
            </p>
          )}
        </aside>
        <div className="cc-chat-main">
          <div ref={thread} className="chat-thread" aria-live="polite">
            {messages.length === 0 && (
              <p className="cc-chat-welcome">
                Try asking about a specialist visit, your deductible, or an explanation of benefits.
              </p>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`chat-message ${m.role}`}>
                <strong>{m.role === 'user' ? 'You' : 'ClearCover'}</strong>
                {m.role === 'assistant' ? (
                  <div className="cc-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{ a: ({href, children}) => href?.startsWith('#cc-source-') ? <SourceCitation href={href} sources={m.sources} documents={profile?.documents}>{children}</SourceCitation> : <a href={href} target="_blank" rel="noreferrer">{children}</a> }}>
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
                    <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{ a: ({href, children}) => href?.startsWith('#cc-source-') ? <SourceCitation href={href} sources={partialSources} documents={profile?.documents}>{children}</SourceCitation> : <a href={href} target="_blank" rel="noreferrer">{children}</a> }}>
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
              aria-label="Insurance question"
              value={question}
              maxLength={2000}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (!busy && question.trim() && !e.repeat) e.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder="What would you like to understand?"
              rows={3}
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
              <button className="primary" disabled={!question.trim()}>
                Ask a question
              </button>
            )}
          </form>
          <small>
            AI may make mistakes. Confirm coverage and costs with your insurer. Not medical or legal
            advice.
          </small>
        </div>
      </div>
    </section>
  );
}
