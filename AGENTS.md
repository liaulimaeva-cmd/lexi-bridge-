<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Application rules
- Keep student content routes under the existing pathless authenticated layout; their public URLs stay unchanged and server functions independently validate sessions.
- Use the existing user-managed Supabase connection and generated schema types; never substitute a database during an application audit.
- Keep Gemini and Deepgram provider/model choices during unrelated improvements; the encrypted-key format must remain compatible with existing records.
- Store validated chart, table and process specifications inside existing question JSON; this preserves question/visual relationships without new tables or paid image services.
- Measure optional exam timing against an absolute deadline and check it on focus/visibility changes; question changes must never restart the countdown.
- Keep learning validation and timer calculations in browser-safe helpers with focused tests; generation and provider credentials stay behind server execution boundaries.
- Live Lecture reconnects in-session via `appendTranscriptSegment`; `takePendingTranscript`, retained pending text and ref-first updates prevent term loss on Pause/Stop.
- Mock exam text questions and visual questions are generated in separate Gemini calls and both pass `normalizeExamQuestions`; a failed visual step returns a `visualNotice`, never an exam failure or an unvalidated question.
- New study tools keep server functions in `src/lib/academic.functions.ts`, Gemini access in `academic-ai.server.ts`, and rules/schemas in browser-safe `academic-tools.ts`; this keeps keys server-side and the rules unit-testable.
- AI output is filtered against the student's real records before display or saving (concept sources, quoted assignment evidence, phrases present in the transcript); statuses in the Understanding Gap Detector are computed from answers, never chosen by the model.
- Cache AI analyses with a source signature (`sourceSignature`) in their own owner-only table and regenerate only when the inputs change.
- Transcript timestamps are estimated from text position and lecture duration because no word timings are stored; always label them as approximate.
- Every Gemini request goes through `geminiFetchWithKeys` with the pool from `loadGeminiKeys`; failure kinds, retry timing and student messages live in browser-safe `src/lib/ai-errors.ts`.
- Async screens use the shared states in `src/components/lexi/states.tsx` so loading, empty, error and retry behave identically.
- The workspace menu is data in `src/lib/navigation.ts`; every screen appears there exactly once (tested), and regrouping never changes a URL.
- Overview reads only through `getOverview` and the pure `buildOverview` in `src/lib/overview.ts`; it shows empty states, never sample values.
- Colours come from the tokens in `src/styles.css`; Tailwind's pink and purple scales and the `tint-N` course/branch tints are defined there, so do not add raw hex colours to components.
- Visuals are data, never markup: every kind has a schema in browser-safe `src/lib/visual-engine.ts` and is drawn by `educational-visual.tsx`; AI output passes `generatedVisual` (diagrams only), stored visuals pass `validatedVisual`.
- Photographs enter only through `src/lib/visual-images.server.ts` (free-licence search, host allow-list, Gemini relevance check) and keep source, author and licence in the question JSON; no match means no image.
- Regenerating a visual returns only a visual (`regenerateQuestionVisual`) and is applied with `replaceQuestionVisual`; question text, options, answer, explanation, timer and answers are never rewritten.
- Concept Map layout, relation types, search and zoom maths are pure in `src/lib/concept-layout.ts` (tested); new map fields stay optional so saved maps open.
- `.env` stays tracked and holds only public values (backend URL, publishable key, project id); the build reads them, so removing or ignoring the file blanks the app. Private keys go in project secrets only.
- Mock Exam material size is decided in tokens by `src/lib/exam-materials.ts`; never add a character or file-count limit. Small selections go as original text, larger ones as the merged knowledge base.
- Large selections are analysed one batch per server call (`analyzeExamMaterialBatch`) driven by `runMaterialPipeline` in the browser; a failed file is named and skipped, only key or quota failures stop the run.
- Batch analyses are cached in owner-only `exam_material_analyses` by text signature (`planMaterial`); bump `MATERIAL_ANALYSIS_VERSION` when the prompt or shape changes.
- Gemini keys live in owner-only `gemini_api_keys` (encrypted with the existing `api-key-crypto` format); `user_api_keys` keeps Deepgram and the pre-multi-key Gemini copy only. Never read a Gemini key anywhere but `gemini-keys.server.ts`, and never return a key or its encrypted form from a server function.
- `readGeminiLimit` reserves quota for daily/zero limits; `aiErrorMessage`/`aiRetryAfterMs` carry Google delays through RPC so pause runners honour RPM/TPM timing.
- PDF retries retain the owner-validated stored file and repeat processing, not upload, to avoid duplicates.
- Visual continuation retains blueprint/photo JSON and appends without altering answers/deadlines; reset/submission invalidates late results to protect exams. Failed study AI never replaces completed caches.
- Key order, switching, rest times and same-project grouping are pure rules in `src/lib/gemini-keys.ts` (tested); only quota, rate-limit, rejected-key and project-permission failures switch keys, once per key per request.
- Ask Lexi is one tutor (`src/lib/ask-lexi.ts`, `components/lexi/ask-lexi.tsx`, server `askLexi`); screens join via `useLexiPage`/`AskLexiButton` only, and `LEXI_LIMITS` caps cost per message.
- Exam question count is a requirement: the server tops up only missing questions (`moreQuestions`), drops near-duplicates, and a short exam shows "Continue generating".
- Setup step state is the `ai_setup_done` user-metadata flag (`src/lib/onboarding.ts`), enforced in `_authenticated/route.tsx`; no table.
- Unfinished exams and unsaved live lectures are per-user device drafts (`src/lib/work-drafts.ts`); final saves send the draft id as `clientId` so retries never duplicate.
