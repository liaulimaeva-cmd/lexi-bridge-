# Lexi Bridge audit and improvements
- [x] Import inspected existing application, preserving target framework versions.
- [x] Audit routes, auth, data access, UI and existing feature reliability in source; confirm current schema and storage policies read-only.
- [x] Improve depth and grounding of both lecture note formats; validate paired outputs before saving.
- [x] Implement batch course presentation uploads with per-file progress and duplicate checks.
- [x] Implement optional timed/untimed exams with reliable deadline and expiry results; exercise screen submission with mocked services.
- [x] Add text/image-example custom generation to practice and exams using the existing Gemini integration.
- [x] Add validated chart/table/process visuals to question JSON and saved-session review.
- [x] Run automated tests and verify public desktop/mobile flows.

## Critical fixes and connected study tools
- [x] Fix Live Lecture pause/resume by reconnecting Deepgram in the same session, preserving duration and deduplicating transcript segments; focused tests added.
- [x] Repair visual Mock Exam generation: text questions first, visual questions generated and validated separately, one controlled repair retry, text-only fallback notice.
- [x] Add lecture and English/Korean filters to Vocabulary Practice without changing existing progress records.
- [x] Group Exam Preparation presentations by course, with course cards and a selected-course presentation view.
- [x] Add owner-only storage for dictionary entries, decoded assignments, concept maps, slide links, and cached understanding analysis.
- [x] Understanding Gap Detector from actual practice and exam evidence, including untested topics and review links.
- [x] Personal Academic Dictionary with merged sources, search/filter, manual add/edit, and Vocabulary Practice integration.
- [x] Saved-lecture Recovery and Professor's Language Decoder with selected-passage grounding and dictionary saving.
- [x] Interactive Academic Concept Maps linked to real lectures, notes and presentations.
- [x] Assignment Decoder with text/document/image input, confirmed-vs-unclear requirements, saving, and dictionary term saving.
- [x] Slide-to-Lecture Connection using existing presentations/transcripts, similarity matching, uncertainty, and section links.
- [x] Focused rule/component tests (58 passing) and signed-out browser checks of every new screen.
- [ ] Verify with a real student session: sign-in, live Deepgram pause/resume, Gemini generation for exams and each new tool, uploads, and saving/reading the new private tables. Blocked: this user-managed Supabase project cannot provide an agent student session.

## Product redesign and reliability (Dec 2026)
- [x] Audit routes, features and Gemini call sites before changing structure.
- [x] Gemini reliability: one request path with timeout, exponential backoff, Retry-After, bounded attempts, fallback model and distinct messages; tests added.
- [x] AI progress, retry buttons and preserved input on exams, lecture practice, notes and the six study tools.
- [x] Simplified, grouped, collapsible menu with every existing screen kept at its address.
- [x] Overview rebuilt from real student data with empty states.
- [x] New public home page and updated positioning.
- [x] Unified palette, shared loading/empty/error states, responsive checks at desktop, tablet and phone widths.
- [ ] Verify with a real student session: Overview numbers against real records, Gemini retry/fallback against the live service (including that the fallback model answers for the student's key), and visual mock-exam generation. Blocked: this user-managed Supabase project cannot provide an agent student session.
- [x] Retry visuals per question: each exam question has Regenerate visual / Add a visual, without regenerating the exam.
- [ ] Move remaining screens' plain "Loading..." text and inline error paragraphs (courses, lectures, vocabulary, calendar, settings) onto the shared state components.

## Burgundy identity, Concept Map and Visual Content Engine (Dec 9 2026)
- [x] Burgundy, beige, ivory and espresso tokens applied through shared tokens; old pink/lavender and raw hex colours removed from components.
- [x] Concept Map rebuilt: course → theme → concept branches, typed relationships, multi-lecture badges, search, zoom, drag, fit, reset, rebuild, details panel, empty/loading/error states.
- [x] Visual Content Engine: 16 validated visual kinds drawn by the app, licensed photographs from Wikimedia Commons / Openverse with a relevance check, stored attribution.
- [x] Regenerate one question's visual without touching the question, answers, timer or progress.
- [x] No database changes: new fields live in the existing question and map JSON.
- [ ] Verify with a real student session: a Concept Map built from real lectures, visual exam generation across subjects, licensed photo retrieval and its relevance check, and Regenerate visual during a timed exam. Blocked: this user-managed Supabase project cannot provide an agent student session.
- [ ] Dedicated AI image generation was evaluated and not added: it needs a separate paid provider or key and cannot guarantee accurate academic images. Waiting on the owner's decision.
- [ ] Regenerate visual is on Mock Exams only; Lecture Practice shows the new visual kinds but has no per-question regenerate button yet.

## Mock exams from a whole course (Dec 9 2026)
- [x] Found the limits: a fixed 80,000-character check, a 10-file cap on screen, and a silent cut to 10 ids on the server.
- [x] Token-based processing: slide-aware sections, batches, per-batch analysis, merged course knowledge base, fair question shares, source references on questions.
- [x] Saved analyses per material (new private table `exam_material_analyses`), reused until the file's text changes.
- [x] Step-by-step progress with source counts; unreadable or failed files are named and left out.
- [x] "Select whole course" for presentations.
- [x] Tests for 1, 5, 10 and 20 presentations, very large files, repeated concepts, formulas and tables, mixed sizes and an unreadable file.
- [ ] Verify with a real student session and Gemini key: a 10–20 presentation exam end to end, analysis quality, and reuse on the second run. Blocked: this user-managed Supabase project cannot provide an agent student session.
- [ ] Lecture Practice still uses its own 80,000-character limit; it was left unchanged on purpose and can be moved to the same processing if wanted.
- [ ] Slide numbers are only available when the uploaded file's text carries them; otherwise questions cite a section number.

## Multiple Gemini keys with automatic failover (Dec 9 2026)
- [x] New private tables for keys and the failover choice; existing saved keys copied in unchanged as "Primary".
- [x] Every Gemini feature uses the key pool: primary first, automatic switch on quota, rate limit, rejected key or project problem; never on bad requests, overload or safety refusals.
- [x] Same-project keys share one limit: grouped by the student's project name or the project number Google reports, and skipped together.
- [x] Settings "Gemini API Keys": add, name, masked key, project, status, last use, last error, test, primary, turn off, replace, remove, failover switch, quota explanation.
- [x] Tests for one key, two projects, same project, exhausted, rate limited, invalid, all exhausted, recovery, exam and multi-part failover, existing single-key accounts.
- [ ] Verify with real Gemini keys from two Google projects: a live quota or rate-limit switch, and the Settings actions against the real backend. Blocked: this user-managed Supabase project cannot provide an agent student session, and no test keys are available.

## Gemini limits: detect, pause, pace (Dec 9 2026)
- [x] Audit: per-minute limits were read as a used-up daily quota because of Google's general billing wording; whole-course analysis sends bursts; each account has one key.
- [x] Limits are read from Google's limit identifier and value; per-minute request and token limits are short, daily or zero limits are quota.
- [x] Exam analysis pauses for the time Gemini asks, repeats the same part, then continues one part at a time; pauses are bounded; the question-writing stage repeats after a pause.
- [ ] Track limits per key and per model: skip a model known to be exhausted, try the second model on every key, keep its own failure reason. Needs a small addition to the key table (ask first).
- [x] A rate-limited key rests for the time Google states (a minute when it gives none).
- [ ] "Continue" from the question-writing stage without repeating it, and ask before generating when selected files were left out.
- [ ] Confirm against a real limited key that Google's answer matches the format the detection expects (server log now records the limit type).
- [x] Pause-and-continue beyond exam analysis: exam visual questions and photo checks (only the missing visuals are asked for again), notes, Lecture Practice, Concept Map, Assignment Decoder, Lecture Recovery, calendar dates, term explanations, Regenerate visual and scanned PDF uploads; shared notice with a countdown; photo checks spaced out and stopped at the first limit.
- [x] Live terms, Understanding Gaps and Slide Connections now pause and continue; pending transcript is retained and failed AI results are not cached as completed analyses.
- [x] Google retry delays now survive text-only errors; fallback waits are used only when Google supplies no delay.

## Final beta reliability pass
- [x] Carry Google retry delays through every screen and preserve fallback waits.
- [x] Retry scanned PDF processing from the stored upload.
- [x] Keep completed exam visuals and offer Continue missing visuals.
- [x] Preserve live terms and retry pending transcript analysis.
- [x] Pause Understanding Gaps and Slide Connections; never cache a failed AI result.
- [x] Audit Gemini callers, run tests and distinguish simulated from real-key verification.

- [ ] Real-key beta verification: RPM/TPM recovery, scanned PDFs, missing visuals, recording terms, Understanding Gaps and Slide Connections. Blocked: Lovable cannot mint a student session for this user-managed Supabase project; no authorised real-key session is available.
- Scope closed: no further reliability additions unless beta testing reveals a critical issue.

## Mock test question count and Ask Lexi (Dec 2026)
- [x] Question count: missing questions are asked for again (only the missing ones), near-duplicates removed, short exams say so and offer "Continue generating".
- [x] Ask Lexi: one shared tutor panel, always-available button, "Ask Lexi" on selected text, per-item actions in Mock Test, Vocabulary, Dictionary, Concept Map, Assignment Decoder, Understanding Gaps, Slide Connections; page context in AI Notes, lectures, Live Lecture, Lecture Recovery.
- [ ] Verify both with a real student account and Gemini key (20-question exam; Lexi answers, language, follow-ups). Blocked: no student session is available to the agent.

## Registration onboarding and email confirmation (Dec 16 2026)
- [x] One-time "Set Up Your AI Experience" step after confirmation (both keys optional, skip remembered on the account, existing encrypted storage).
- [x] Confirmation links open a dedicated page: Email Verified, used/expired link, resend.
- [ ] Owner: in the backend's sign-in settings, change Site URL from http://localhost:3000 to the published address and add that address to the allowed redirect list.
- [ ] Try a real registration end to end (needs a real inbox; the agent cannot receive the email).

## Production sitemap
- [x] Confirm production 404 and inspect public routes and deployment configuration.
- [x] Install router-derived sitemap, preserve private subtree exclusions, and reference it in robots.txt.
- [x] Verify HTTP 200, public-only XML and robots.txt locally and on the production Vercel URL; focused tests and typecheck pass.

## Stage 1: protect student work (Dec 24 2026)
- [x] Mock exam: answers, position, settings, timer and status autosaved on the device; restored after reload or leaving; never submitted on restore; Abandon Exam with confirmation.
- [x] Live Lecture: transcript, terms and timer kept on the device; warning before leaving while recording; honest status when the microphone is stopped; restored as paused or stopped.
- [x] Saves retried on connection loss without duplicates.
- [ ] Owner and testers: run the manual checklist with a real account, microphone and phone (the agent has no student session).
