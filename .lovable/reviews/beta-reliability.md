# Final beta reliability review

## Delivered
- Google Retry-After and RetryInfo delays survive the server-to-browser error boundary. Both exam runners and all shared pause wrappers prefer that delay; growing fallback waits apply only when it is missing. Requests remain paced after short limits; daily/zero quotas and rejected keys are not treated as temporary limits.
- The four presentation upload entry points upload bytes once, then repeat processing from the same stored path. Both processing handlers retain the file on temporary Gemini failure. OCR restarts from stored bytes rather than uploading a duplicate; local PDF extraction may be repeated. OCR is currently one stage, not a page-by-page checkpointed process.
- Completed exam visuals are retained. Continue missing visuals asks only for the missing part and appends new questions without changing existing questions, answers or the absolute deadline. Pending photograph requests retain their already-generated question data so checks resume without rewriting them. Duplicates do not count as newly completed questions; late continuation results do not modify a submitted/reset exam.
- Live recording keeps completed terms even when the response finishes during Pause/Stop; temporary limits retry the same transcript chunk. Final pending segments drain after Stop. A failure keeps the pending text and offers Retry pending terms. Long backlogs are split into valid requests without discarding words. Tests found and fixed a React state/ref race before draining the next segment.
- Understanding Gaps and Slide Connections propagate AI failures through the shared pause behavior, keep prior completed results, and save only after successful AI completion. Previously cached non-AI Understanding results are not reused for tested evidence; saved uncertain slide matches are rechecked.
- Audited notes, practice, calendar extraction, term explanations, concept maps, assignments, lecture recovery, professor language, exams, photo checks and scanned PDFs. All use the existing Gemini key pool and bounded pause policies. Dictionary editing and storage-only screens do not call Gemini. Key connection tests remain bounded connection checks, not study-generation workflows.

## Verification
- 229 automated tests passed across 24 files. Tests use simulated Google/Supabase/Deepgram responses and controlled clocks; no new behavior is claimed to have been verified with a real Gemini API key.
- Simulated behavior includes Google seconds/fractional RetryInfo and header delays, RPM/TPM classification, fallback delays, bounded waits, pacing, same stored-file retries in both processing handlers, both study tools rejecting incomplete results without caching, completed recording terms during Pause, temporary-limit recovery and draining after Stop, long backlog preservation, pending photo checks, duplicate visuals, and later visual completion with existing answers and deadline preserved.
- The preview's latest build reports build OK. Content routes use the existing app-specific page metadata helper.
- Real-key verification was attempted through the available student-session tool, which refused because this Supabase backend is user-managed. No student credentials or encrypted keys were accessed to bypass that restriction. Real Gemini quota recovery, real OCR, real microphone/Deepgram audio and authenticated persistence still require beta testing by a signed-in student.

## Boundaries for beta
- No schema changes, paid services, model substitutions, key-format changes or Supabase configuration changes were introduced.
- Pending live analysis and unsaved exam continuation are retained while their screen remains open; this pass does not introduce a cross-reload/closed-tab draft system. Saved completed exams and existing cached material analyses keep their existing persistence.
- A late visual continuation may append questions, so the final exam can have more questions than its original requested count; this deliberately avoids replacing already-answered text questions. It cannot be continued after submission.
- If automatic OCR retries are exhausted, the stored object remains; this pass does not add a new cross-session upload-resume screen or a durable per-page OCR checkpoint.
- Reliability feature additions stop here unless beta testing exposes a critical issue.
