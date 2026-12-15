import { continueAfterPause } from "@/lib/ai-pause";
import { AiProgress, ErrorState, LoadingState } from "../states";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LifeBuoy, MessageSquareQuote, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "../shell";
import { useLexiPage } from "../ask-lexi";
import { decodeProfessorLanguage, getLectureSegments, getStudyLibrary, recoverLecturePassage } from "@/lib/academic.functions";
import { formatTimestamp } from "@/lib/academic-tools";
import { errorText, SaveTermButton } from "./save-term-button";

export function LectureRecovery({ lectureId, segment }: { lectureId?: string; segment?: number }) {
  const navigate = useNavigate();
  const loadLibrary = useServerFn(getStudyLibrary);
  const loadSegments = useServerFn(getLectureSegments);
  const recover = useServerFn(recoverLecturePassage);
  const decode = useServerFn(decodeProfessorLanguage);
  const library = useQuery({ queryKey: ["study-library"], queryFn: () => loadLibrary() });
  const lecture = useQuery({
    queryKey: ["lecture-segments", lectureId ?? "none"],
    enabled: Boolean(lectureId),
    queryFn: () => loadSegments({ data: { lectureId: lectureId ?? "" } }),
  });

  const [passage, setPassage] = useState("");
  const [activeSegment, setActiveSegment] = useState<number | null>(null);
  const segmentRefs = useRef(new Map<number, HTMLButtonElement>());
  const recovery = useMutation({ mutationFn: (text: string) => continueAfterPause(() => recover({ data: { lectureId: lectureId ?? "", passage: text } }), { label: "The explanation" }) });
  const language = useMutation({ mutationFn: (text: string) => continueAfterPause(() => decode({ data: { lectureId: lectureId ?? "", passage: text } }), { label: "The explanation" }) });

  // Arriving from a slide or timestamp link: select and show that part of the transcript.
  useEffect(() => {
    const target = lecture.data?.segments.find((item) => item.index === segment);
    if (!target) return;
    setActiveSegment(target.index);
    setPassage(target.text);
    segmentRefs.current.get(target.index)?.scrollIntoView({ block: "center" });
  }, [lecture.data, segment]);

  function chooseLecture(id: string) {
    setPassage(""); setActiveSegment(null); recovery.reset(); language.reset();
    void navigate({ to: "/lecture-recovery", search: id ? { lecture: id } : {} });
  }
  function useSelection() {
    const text = window.getSelection()?.toString().trim() ?? "";
    if (text.length >= 3) { setPassage(text.slice(0, 3000)); setActiveSegment(null); }
  }
  const segments = lecture.data?.segments ?? [];
  // Lexi gets the passage the student picked plus what the recovery already explained, not the whole transcript.
  useLexiPage(lecture.data ? {
    lecture: lecture.data.title,
    ...(passage.trim() ? { details: [{ label: "Transcript passage the student picked", text: passage.trim().slice(0, 1200) }] } : {}),
  } : null);
  const lectureLanguage = recovery.data?.lectureLanguage ?? language.data?.lectureLanguage ?? "English";

  return (
    <Shell title="Lecture Recovery">
      <div className="page-heading">
        <div>
          <h1>Recover what you missed</h1>
          <p className="sub">Pick a part of a saved lecture to get it explained, translated and decoded.</p>
        </div>
        <span className="badge"><LifeBuoy size={13} className="mr-1" /> Works with saved lectures</span>
      </div>

      <div className="panel mb-6">
        <div className="field mb-0">
          <label htmlFor="recovery-lecture">Lecture</label>
          <select id="recovery-lecture" value={lectureId ?? ""} onChange={(e) => chooseLecture(e.target.value)}>
            <option value="">Choose a saved lecture</option>
            {(library.data?.lectures ?? []).map((item) => (
              <option key={item.id} value={item.id}>{item.title}{item.hasTranscript ? "" : " (no transcript)"}</option>
            ))}
          </select>
          {library.isError && <span className="text-sm text-destructive" role="alert">Could not load your lectures.</span>}
          {library.data && library.data.lectures.length === 0 && <span className="small">Save a lecture first to use Lecture Recovery.</span>}
        </div>
      </div>

      {!lectureId ? null : lecture.isPending ? (
        <div className="panel"><LoadingState label="Loading transcript..." /></div>
      ) : lecture.isError ? (
        <p className="panel text-center text-muted-foreground" role="alert">Could not load this lecture.</p>
      ) : segments.length === 0 ? (
        <p className="panel text-center text-muted-foreground">This lecture has no saved transcript, so there is nothing to recover yet.</p>
      ) : (
        <div className="two-columns">
          <section className="panel">
            <div className="panel-title">
              <h2>Transcript</h2>
              <Link className="text-primary text-sm underline" to="/lectures/$lectureId" params={{ lectureId }}>Open original lecture</Link>
            </div>
            <p className="small mb-3">Click a passage, or highlight any words inside it. Times are estimated from the lecture length.</p>
            <div className="segment-list" onMouseUp={useSelection}>
              {segments.map((item) => (
                <button
                  type="button" key={item.index}
                  ref={(node) => { if (node) segmentRefs.current.set(item.index, node); else segmentRefs.current.delete(item.index); }}
                  className={`segment ${activeSegment === item.index ? "active" : ""}`}
                  onClick={() => { if (!window.getSelection()?.toString().trim()) { setActiveSegment(item.index); setPassage(item.text); } }}
                >
                  <span className="segment-time">≈ {formatTimestamp(item.timestamp)}</span>
                  <span>{item.text}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="grid gap-5 content-start">
            <div className="panel">
              <h2>Selected passage</h2>
              {passage ? <blockquote className="quote mt-3">{passage}</blockquote> : <p className="small mt-3">Nothing selected yet.</p>}
              <div className="flex flex-wrap gap-2 mt-4">
                <Button disabled={!passage || recovery.isPending} onClick={() => recovery.mutate(passage)}>
                  <Sparkles size={15} /> {recovery.isPending ? "Explaining..." : "Explain this passage"}
                </Button>
                <Button variant="outline" disabled={language.isPending} onClick={() => language.mutate(passage)}>
                  <MessageSquareQuote size={15} /> {language.isPending ? "Decoding..." : passage ? "Decode professor's language" : "Decode whole lecture"}
                </Button>
              </div>
              <div className="mt-3"><AiProgress active={recovery.isPending} label="Explaining this passage" /><AiProgress active={language.isPending} label="Decoding the professor's language" /></div>
              {recovery.isError && <div className="mt-3"><ErrorState message={errorText(recovery.error, "Could not explain this passage.")} onRetry={() => recovery.mutate(passage)} /></div>}
              {language.isError && <div className="mt-3"><ErrorState message={errorText(language.error, "Could not decode this lecture.")} onRetry={() => language.mutate(passage)} /></div>}
            </div>

            {recovery.data && (
              <div className="panel notes-body">
                <div className="panel-title">
                  <h2>Explanation</h2>
                  <Link className="small underline" to="/lecture-recovery" search={{ lecture: recovery.data.lectureId }}>
                    {recovery.data.lectureTitle} · ≈ {formatTimestamp(recovery.data.timestamp)}
                  </Link>
                </div>
                <blockquote className="quote">{recovery.data.passage}</blockquote>
                <h3>In simpler words</h3><p>{recovery.data.result.simplerExplanation}</p>
                <h3>Translation</h3><p>{recovery.data.result.translation}</p>
                <h3>Summary</h3><p>{recovery.data.result.summary}</p>
                {recovery.data.result.example && <><h3>Example</h3><p>{recovery.data.result.example}</p></>}
                {recovery.data.result.difficultTerms.length > 0 && <h3>Difficult terms</h3>}
                {recovery.data.result.difficultTerms.map((item) => (
                  <div className="term-row" key={item.term}>
                    <p><b>{item.term}</b> — {item.explanation}</p>
                    <SaveTermButton entry={{ term: item.term, originalLanguage: lectureLanguage, simpleExplanation: item.explanation, context: recovery.data.passage, lectureId: recovery.data.lectureId, timestamp: recovery.data.timestamp }} />
                  </div>
                ))}
              </div>
            )}

            {language.data && (
              <div className="panel notes-body">
                <h2>Professor's language</h2>
                {language.data.expressions.length === 0 ? (
                  <p className="mt-3">No difficult expressions were found here — the wording is straightforward.</p>
                ) : language.data.expressions.map((item) => (
                  <div className="term-row" key={item.phrase}>
                    <h3>“{item.phrase}”</h3>
                    <p><b>Means:</b> {item.meaning}</p>
                    <p><b>Translation:</b> {item.translation}</p>
                    <p className="example">Example: {item.example}</p>
                    <p className="example">In the lecture: {item.context}</p>
                    <SaveTermButton entry={{ term: item.phrase, originalLanguage: lectureLanguage, translation: item.translation, simpleExplanation: item.meaning, exampleUsage: item.example, context: item.context, lectureId: language.data.lectureId }} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </Shell>
  );
}
