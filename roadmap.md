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
- [ ] Fix Live Lecture pause/resume by reconnecting Deepgram in the same session, preserving duration and deduplicating transcript segments; add focused tests.
- [ ] Repair visual Mock Exam generation with structured validation, one controlled repair retry, and graceful per-question visual fallback.
- [ ] Add lecture and English/Korean filters to Vocabulary Practice without changing existing progress records.
- [ ] Group Exam Preparation presentations by course, with course cards and a selected-course presentation view.
- [ ] Add owner-only storage for personal dictionary entries, decoded assignments, concept maps, slide links, and cached understanding analysis.
- [ ] Implement Understanding Gap Detector from actual practice and exam evidence, including untested topics and review links.
- [ ] Implement Personal Academic Dictionary with merged sources, search/filter, manual add/edit, and Vocabulary Practice integration.
- [ ] Implement saved-lecture Recovery and Professor's Language Decoder with selected-passage grounding and dictionary saving.
- [ ] Implement interactive Academic Concept Maps linked to real lectures, notes, and presentations.
- [ ] implement Assignment Decoder with text/document/image input, confirmed-vs-unclear requirements, saving, and dictionary term saving.
- [ ] Implement Slide-to-Lecture Connection using existing presentations/transcripts, similarity matching, uncertainty, and timestamp/section links.
- [ ] Run focused rule/component tests and real browser checks; document any live Deepgram/Gemini/student-session checks that remain unavailable.
- [ ] Verify real student authentication, recordings, notes quality, batch storage uploads, text/image AI generation, and create/read/update persistence: blocked because this user-managed Supabase project cannot provide an agent student session.
