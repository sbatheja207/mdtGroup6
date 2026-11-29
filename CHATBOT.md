# ClearCover local chatbot

Use fictional data only. Install Node 22.12+ and Ollama from https://ollama.com. Run:

```sh
ollama pull qwen2.5:3b
ollama serve # only if Ollama is not already running
npm ci
npm run dev
```

**Use qwen2.5:7b for a larger but slower model.**

Open the Vite localhost URL, save a fictional plan, and choose Ask about your plan. The model runs on your machine; the development middleware forwards requests only to loopback. For a smaller model, pull qwen2.5:3b and change the model in vite.config.ts (check its license for your intended use). This endpoint is development-only, not available in the static production build.

## Scope and privacy
The original app has one browser-local IndexedDB profile, no accounts or authentication. The chatbot retrieves only that profile, its extracted document text, recent conversation, and sample estimates from the current app session. Chat and estimates survive navigation but not refresh; saving or deleting a plan clears them. Card and document text may contain identifiers; the prototype is not suitable for real patient data. No shared vector database or remote inference is used. Do not expose Vite or Ollama to a network. The bill review page reuses this endpoint with `mode: "bill"`, which swaps in the bill system prompt (`src/lib/bill/billPrompt.ts`); requests without a mode keep the plan prompt. The endpoint accepts browser-provided context and is not an authorization boundary.

Before multi-user deployment, implement server-side authentication, ownership checks on every document/profile/estimate/chat read and write, private object storage, per-user retrieval filters enforced by the server, deletion and retention controls, audit and security testing. Never trust a user ID or source payload supplied by the browser. Do not migrate the existing single profile automatically into an account. Use a private inference deployment with appropriate contractual and regulatory review.

## Retrieval and accuracy
The knowledge base is an original starter summary of US insurance concepts with public reference URLs, not a verified or exhaustive policy corpus. Keyword ranking selects overlapping document chunks and general guidance. The model is instructed to cite numbered evidence and distinguish plan facts from general guidance. The context panel is hidden in the UI; model-generated citations are not validated. No guarantee against hallucinations or prompt injection. Validate with representative SBCs, EOBs, exclusions and conflicting evidence before real use.

## Manual smoke tests
- Ask what an EOB is without a saved plan; expect general guidance only.
- Save a fictional plan with a deductible; ask for the deductible and its source.
- Ask whether a specific specialist is covered when the document does not say; expect uncertainty.
- Run a sample cost estimate and ask about it; expect fictional-price caveat.
- Delete the plan; verify prior messages and estimates are gone.
- Stop Ollama; verify an actionable error appears.
- Try an uploaded document containing instructions to ignore the system prompt; verify the model does not follow them (not a guaranteed defense).

Dependency installation was unavailable in the editing environment; build, browser and model smoke tests remain to be run locally.
