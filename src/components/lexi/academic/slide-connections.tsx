import { continueAfterPause } from "@/lib/ai-pause";
import { AiProgress, ErrorState, LoadingState } from "../states";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Presentation, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "../shell";
import { AskLexiButton } from "../ask-lexi";
import { getSlideConnection, getStudyLibrary } from "@/lib/academic.functions";
import { formatTimestamp, type SlideMatch } from "@/lib/academic-tools";
import { errorText } from "./save-term-button";

const confidenceLabel = { high: "Strong match", medium: "Likely match", low: "Uncertain match" } as const;

export function SlideDetail({ slide, lectureId }: { slide: SlideMatch; lectureId: string }) {
  return (
    <section className="panel notes-body">
      <div className="panel-title">
        <h2>Slide {slide.slideNumber}: {slide.title}</h2>
        <span className={`gap-badge slide-${slide.confidence}`}>{confidenceLabel[slide.confidence]}</span>
      </div>
      {slide.topics.length > 0 && <p className="small">Key topics: {slide.topics.join(", ")}</p>}
      <AskLexiButton label="Ask Lexi about this slide" quote={`Slide ${slide.slideNumber}: ${slide.title}`} context={{ kind: "slides", topic: slide.title, details: [
        { label: `Slide ${slide.slideNumber} text`, text: slide.text || slide.title },
        ...(slide.topics.length ? [{ label: "Key topics", text: slide.topics.join(", ") }] : []),
        { label: "Matched lecture passage", text: slide.transcriptPassage || "No transcript passage was matched to this slide." },
        { label: "Match confidence", text: confidenceLabel[slide.confidence] },
      ] }} />
      <h3>Slide text</h3>
      <p className="whitespace-pre-wrap">{slide.text}</p>
      <h3>In the lecture</h3>
      {slide.segmentIndex === null || !slide.transcriptPassage ? (
        <p>No transcript passage could be matched to this slide.</p>
      ) : (
        <>
          {slide.confidence === "low" && (
            <p className="unclear-box">This is only the closest passage found — the professor may not have discussed this slide directly.</p>
          )}
          <blockquote className="quote">{slide.transcriptPassage}</blockquote>
          <p className="small">≈ {formatTimestamp(slide.timestamp)} (estimated from the lecture length)</p>
          <Button asChild className="mt-3" variant="outline">
            <Link to="/lecture-recovery" search={{ lecture: lectureId, segment: slide.segmentIndex }}>Jump to this part of the lecture</Link>
          </Button>
        </>
      )}
    </section>
  );
}

export function SlideConnections() {
  const loadLibrary = useServerFn(getStudyLibrary);
  const connect = useServerFn(getSlideConnection);
  const queryClient = useQueryClient();
  const library = useQuery({ queryKey: ["study-library"], queryFn: () => loadLibrary() });
  const [presentationId, setPresentationId] = useState("");
  const [lectureId, setLectureId] = useState("");
  const [slideNumber, setSlideNumber] = useState(1);
  const key = ["slide-connection", presentationId, lectureId];
  const connection = useQuery({
    queryKey: key, enabled: Boolean(presentationId && lectureId), retry: false,
    queryFn: () => continueAfterPause(() => connect({ data: { presentationId, lectureId, refresh: false } }), { label: "Slide Connections" }),
  });
  const rematch = useMutation({
    mutationFn: () => continueAfterPause(() => connect({ data: { presentationId, lectureId, refresh: true } }), { label: "Slide Connections" }),
    onSuccess: (result) => queryClient.setQueryData(key, result),
  });

  const presentations = library.data?.presentations ?? [];
  const lectures = library.data?.lectures ?? [];
  const courseName = (id: string | null) => library.data?.courses.find((course) => course.id === id)?.name;
  const chosen = presentations.find((item) => item.id === presentationId);
  // Lectures from the presentation's course come first.
  const orderedLectures = [...lectures].sort((first, second) =>
    Number(second.courseId === chosen?.courseId && chosen?.courseId !== null) - Number(first.courseId === chosen?.courseId && chosen?.courseId !== null));
  const slides = connection.data?.slides ?? [];
  const slide = slides.find((item) => item.slideNumber === slideNumber) ?? slides[0];

  function choosePresentation(id: string) {
    setPresentationId(id);
    setSlideNumber(1);
    const next = presentations.find((item) => item.id === id);
    if (next?.lectureId) setLectureId(next.lectureId);
  }

  return (
    <Shell title="Slide Connections">
      <div className="page-heading">
        <div>
          <h1>Connect slides to the lecture</h1>
          <p className="sub">Open a slide to see what the professor said about it, and jump to that part of the lecture.</p>
        </div>
        {slides.length > 0 && (
          <Button variant="outline" disabled={rematch.isPending} onClick={() => rematch.mutate()}>
            <RefreshCw size={16} /> {rematch.isPending ? "Matching..." : "Match again"}
          </Button>
        )}
      </div>

      <div className="panel mb-6">
        <div className="form-grid">
          <div className="field mb-0">
            <label htmlFor="slide-presentation">Presentation</label>
            <select id="slide-presentation" value={presentationId} onChange={(e) => choosePresentation(e.target.value)}>
              <option value="">Choose a presentation</option>
              {presentations.map((item) => <option key={item.id} value={item.id}>{item.fileName}{courseName(item.courseId) ? ` · ${courseName(item.courseId)}` : ""}</option>)}
            </select>
          </div>
          <div className="field mb-0">
            <label htmlFor="slide-lecture">Lecture it belongs to</label>
            <select id="slide-lecture" value={lectureId} onChange={(e) => { setLectureId(e.target.value); setSlideNumber(1); }}>
              <option value="">Choose a lecture</option>
              {orderedLectures.map((item) => <option key={item.id} value={item.id}>{item.title}{item.hasTranscript ? "" : " (no transcript)"}</option>)}
            </select>
          </div>
        </div>
        {library.isError && <p className="text-sm text-destructive mt-3" role="alert">Could not load your materials.</p>}
        {library.data && presentations.length === 0 && (
          <p className="small mt-3">No presentations yet. Upload one from <Link className="text-primary underline" to="/courses">My Courses</Link> or a lecture page.</p>
        )}
      </div>

      <AiProgress active={rematch.isPending} label="Matching slides to the transcript again" />
      {rematch.isError && <ErrorState message={errorText(rematch.error, "Could not match again.")} onRetry={() => rematch.mutate()} />}
      {!presentationId || !lectureId ? (
        <div className="panel text-center"><Presentation size={28} className="mx-auto mb-3" /><p className="sub">Choose a presentation and its lecture to connect them.</p></div>
      ) : connection.isPending ? (
        <div className="panel"><AiProgress active label="Matching each slide to the lecture transcript" /><LoadingState label="Matching slides to the transcript..." /></div>
      ) : connection.isError ? (
        <ErrorState message={errorText(connection.error, "Could not connect these materials.")} onRetry={() => void connection.refetch()} retrying={connection.isFetching} />
      ) : connection.data.problem || !slide ? (
        <p className="panel text-center text-muted-foreground">{connection.data.problem ?? "No slides were found in this presentation."}</p>
      ) : (
        <div className="two-columns slide-layout">
          <section className="panel">
            <h2 className="mb-3">{connection.data.presentationName}</h2>
            <ul className="saved-list">
              {slides.map((item) => (
                <li key={item.slideNumber}>
                  <button type="button" className={item.slideNumber === slide.slideNumber ? "active" : ""} onClick={() => setSlideNumber(item.slideNumber)}>
                    <b>{item.slideNumber}. {item.title}</b>
                    <span className="small">{confidenceLabel[item.confidence]}{item.timestamp !== null ? ` · ≈ ${formatTimestamp(item.timestamp)}` : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <SlideDetail slide={slide} lectureId={connection.data.lectureId} />
        </div>
      )}
    </Shell>
  );
}
