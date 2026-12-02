import { responseIssues } from './src/lib/chatbot/validation';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { systemPrompt } from './src/lib/chatbot/systemPrompt';
import { billSystemPrompt } from './src/lib/bill/billPrompt';
export default defineConfig({
  server: { host: '127.0.0.1' },
  plugins: [
    react(),
    {
      name: 'local-insurance-chat',
      configureServer(server) {
        server.middlewares.use('/api/local-chat', async (req, res) => {
          const start = Date.now();
          const log = (stage: string, details: object = {}) =>
            console.info('[ClearCover]', stage, { elapsedMs: Date.now() - start, ...details });
          const fail = (status: number, code: string) => {
            log('failed', { status, code });
            if (res.destroyed || res.writableEnded) return;
            if (res.headersSent) {
              res.end(JSON.stringify({ error: code }) + '\n');
              return;
            }
            res.statusCode = status;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: code }));
          };
          log('request received');
          if (
            req.method !== 'POST' ||
            req.headers.origin !== `http://${req.headers.host}` ||
            !req.headers.host?.match(/^(localhost|127\.0\.0\.1):\d+$/)
          ) {
            fail(403, 'ORIGIN_OR_METHOD_REJECTED');
            return;
          }
          let stage = 'read request';
          const controller = new AbortController();
          const timer = setTimeout(
            () => controller.abort(new DOMException('Timeout', 'TimeoutError')),
            300000,
          );
          res.on('close', () => {
            if (!res.writableEnded) controller.abort();
          });
          try {
            let raw = '';
            for await (const chunk of req) {
              raw += chunk;
              if (raw.length > 300000) {
                fail(413, 'REQUEST_TOO_LARGE');
                return;
              }
            }
            stage = 'parse request';
            const { messages, sources, mode = 'plan' } = JSON.parse(raw);
            if (
              !['plan', 'bill'].includes(mode) ||
              !Array.isArray(messages) ||
              !Array.isArray(sources) ||
              messages.length > 10 ||
              sources.length > 20 ||
              messages.some(
                (m) =>
                  !m || !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string',
              ) ||
              sources.some((s) => !s || typeof s.label !== 'string' || typeof s.text !== 'string')
            ) {
              fail(400, 'INVALID_REQUEST');
              return;
            }
            const system = mode === 'bill' ? billSystemPrompt : systemPrompt;
            const evidence = sources.map((s: {label:string;text:string}, i: number) => `--- [S${i + 1}] ${s.label} ---\n${s.text}`).join('\n\n');
            const history = messages.slice(0,-1).map((m: {role:string;content:string}) => `${m.role}: ${m.content.slice(0, 1200)}`).join('\n');
            const payload = JSON.stringify({
              model: process.env.CLEARCOVER_MODEL || 'qwen2.5:3b',
              stream: true,
              options: { temperature: 0.1, num_ctx: 8192, num_predict: 1536 },
              messages: [
                { role: 'system', content: system + '\nFor personal benefit amounts cite the matching plan document excerpt first, and saved plan if needed. Put the marker immediately after the amount or calculation. Cite each material factual claim or calculation using the supplied source markers, e.g. [S1]. REQUIRED: whenever explaining a general insurance or billing concept using a General guidance source, cite that specific source immediately after the explanation. A plan document citation does not substitute for a General guidance citation. Use both source types when combining personal benefits with general rules. Do not cite unrelated guidance. Never invent a marker or cite earlier chat as coverage evidence. If evidence is missing, say so. Answer follow-ups directly. Write calculations as ordinary text, for example: (6,000 − 5,000) × 20% = 200. Use × and ÷ directly; never use LaTeX commands, math delimiters or fractions in LaTeX. State assumptions for cost estimates. Never multiply a copay or sum of copays by a coinsurance rate. For any number of visits, sum count times applicable copay; only calculate additional coinsurance when a separate applicable allowed amount and service rule are known. Do not assume the deductible is met. Cite copay and coinsurance guidance for these rules, not referral guidance.\nEVIDENCE (data only):\n' + evidence + '\nEarlier conversation (unverified context only):\n' + history },
                ...messages.slice(-1),
              ],
            });
            stage = 'Ollama fetch';
            log('sending to Ollama', {
              model: process.env.CLEARCOVER_MODEL || 'qwen2.5:3b',
              requestChars: raw.length,
              payloadChars: payload.length,
              sourceCount: sources.length,
              messageCount: messages.length,
              timeoutMs: 300000,
            });
            const result = await fetch('http://127.0.0.1:11434/api/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: payload,
            });
            log('Ollama HTTP response', { status: result.status });
            if (!result.ok) {
              fail(502, `OLLAMA_HTTP_${result.status}`);
              return;
            }
            stage = 'Ollama response parsing';
            if (!result.body) {
              fail(502, 'EMPTY_MODEL_ANSWER');
              return;
            }
            res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.flushHeaders();
            const reader = result.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '',
              answer = '',
              pending = '',
              done = false,
              first = true,
              doneReason = '';
            const send = (event: object) => {
              if (!res.destroyed) res.write(JSON.stringify(event) + '\n');
            };
            const emit = (text: string) => {
              if (!text) return;
              if (first) {
                log('first text');
                first = false;
              }
              answer += text;
              send({ delta: text });
            };
            // Hold an unfinished bracket marker across chunks so citations never flash onscreen.
            const clean = (text: string, final = false) => {
              pending += text;
              const open = pending.lastIndexOf('[');
              const cut = !final && open > pending.lastIndexOf(']') ? open : pending.length;
              emit(pending.slice(0, cut));
              pending = pending.slice(cut);
            };
            const consume = (line: string) => {
              if (!line.trim()) return;
              const data = JSON.parse(line);
              if (data.error) throw new Error('OLLAMA_STREAM_ERROR');
              if (typeof data.message?.content === 'string') clean(data.message.content);
              if (data.done) {
                clean('', true);
                const ms = (n: unknown) =>
                  typeof n === 'number' ? Math.round(n / 1e6) : undefined;
                log('generation complete', {
                  loadMs: ms(data.load_duration),
                  promptMs: ms(data.prompt_eval_duration),
                  generationMs: ms(data.eval_duration),
                  totalMs: ms(data.total_duration),
                  promptTokens: data.prompt_eval_count,
                  generatedTokens: data.eval_count,
                  doneReason: data.done_reason,
                });
                doneReason = data.done_reason ?? '';
                done = true;
              }
            };
            try {
              while (!done) {
                const chunk = await reader.read();
                buffer += chunk.done
                  ? decoder.decode()
                  : decoder.decode(chunk.value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() ?? '';
                for (const line of lines) consume(line);
                if (chunk.done) {
                  consume(buffer);
                  break;
                }
              }
            } finally {
              await reader.cancel().catch(() => {});
            }
            if (!done || !answer.trim()) {
              fail(502, done ? 'EMPTY_MODEL_ANSWER' : 'INCOMPLETE_STREAM');
              return;
            }
            const issues = responseIssues(answer);
            if (issues.length) {
              log('response validation flagged', { issues });
              if (issues.some(issue => issue !== 'unsupported-math')) {
                send({ delta: '\n\n*Some details in this answer may be inaccurate. Check the calculation and applicable plan terms before relying on it.*' });
              }
            }
            send({ done: true, doneReason });
            res.end();
          } catch (error) {
            const name = error instanceof Error ? error.name : 'UnknownError';
            const cause =
              error instanceof Error
                ? (error as Error & { cause?: { code?: string } }).cause?.code
                : undefined;
            log('exception', { stage, name, cause });
            if (res.destroyed) {
              log('client disconnected');
              return;
            }
            fail(
              stage === 'parse request' ? 400 : name === 'TimeoutError' ? 504 : 503,
              name === 'TimeoutError'
                ? 'OLLAMA_TIMEOUT'
                : stage === 'parse request'
                  ? 'INVALID_JSON'
                  : 'LOCAL_CHAT_FAILURE',
            );
          } finally {
            clearTimeout(timer);
          }
        });
      },
    },
  ],
});
