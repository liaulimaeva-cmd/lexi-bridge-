
import { continueAfterPause } from "@/lib/ai-pause";
import { AiProgress, ErrorState } from "./states";
import { aiFailureKindFromMessage } from "@/lib/ai-errors";
import { useEffect, useState } from "react";
import { Sparkles, BookOpen, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "./shell";
import { useLexiPage } from "./ask-lexi";
import {
  getMyLectures,
  getLectureById,
  getMyPresentations,
} from "@/lib/lectures.functions";
import {
  generateLectureNotes,
  generatePresentationNotes,
} from "@/lib/gemini.functions";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

type NoteSection = {
  heading: string;
  content: string;
};

type NoteContent = {
  title: string;
  introduction: string;
  sections: NoteSection[];
  keyTakeaways: string[];
};

type GeneratedNotes = {
  standard: NoteContent;
  simple: NoteContent;
};

export function Notes() {
  const [mode, setMode] = useState<"standard" | "simple">("standard");
  const [sourceType, setSourceType] = useState<"lecture" | "presentation">(
  "lecture",
);

  const [lectures, setLectures] = useState<
    Awaited<ReturnType<typeof getMyLectures>>
  >([]);

const [presentations, setPresentations] = useState<
  Awaited<ReturnType<typeof getMyPresentations>>
>([]);

const [selectedPresentationId, setSelectedPresentationId] = useState("");

const [selectedPresentation, setSelectedPresentation] = useState<
  Awaited<ReturnType<typeof getMyPresentations>>[number] | null
>(null);


  const [selectedLectureId, setSelectedLectureId] = useState("");

  const [selectedLecture, setSelectedLecture] = useState<
    Awaited<ReturnType<typeof getLectureById>> | null
  >(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingLecture, setIsLoadingLecture] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadLectures() {
      try {
        const result = await getMyLectures();
        const presentationResult = await getMyPresentations();

        if (!cancelled) {
          setLectures(result);
          setPresentations(presentationResult);

const firstPresentation = presentationResult[0];

if (firstPresentation) {
  setSelectedPresentationId(firstPresentation.id);
}

          const firstLecture = result[0];
          if (firstLecture) {
            setSelectedLectureId(firstLecture.id);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load your lectures.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadLectures();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedLectureId) {
      setSelectedLecture(null);
      return;
    }

    let cancelled = false;

    async function loadLecture() {
      setIsLoadingLecture(true);
      setSelectedLecture(null);
      setError("");

      try {
        const result = await getLectureById({
          data: { id: selectedLectureId },
        });

        if (!cancelled) {
          setSelectedLecture(result);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load this lecture.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingLecture(false);
        }
      }
    }

    void loadLecture();

    return () => {
      cancelled = true;
    };
  }, [selectedLectureId]);
useEffect(() => {
  if (!selectedPresentationId) {
    setSelectedPresentation(null);
    return;
  }

  const presentation = presentations.find(
    (item) => item.id === selectedPresentationId,
  );

  setSelectedPresentation(presentation ?? null);
}, [selectedPresentationId, presentations]);
  const savedNotes = (
  sourceType === "lecture"
    ? selectedLecture?.ai_notes
    : selectedPresentation?.ai_notes
) as unknown as GeneratedNotes | null;

const rawNote = savedNotes?.[mode];

const note =
  rawNote &&
  typeof rawNote.introduction === "string" &&
  Array.isArray(rawNote.sections) &&
  Array.isArray(rawNote.keyTakeaways)
    ? rawNote
    : null;

const activeTitle =
  sourceType === "lecture"
    ? selectedLecture?.title
    : selectedPresentation?.file_name;

const activeLanguage =
  sourceType === "lecture"
    ? selectedLecture?.lecture_language
    : undefined;

const isKorean = activeLanguage === "Korean";

useLexiPage(activeTitle ? {
  ...(sourceType === "lecture" ? { lecture: activeTitle } : { topic: `Presentation: ${activeTitle}` }),
} : null);

  
async function handleGenerateNotes() {
  if (sourceType === "lecture" && !selectedLecture) return;
  if (sourceType === "presentation" && !selectedPresentation) return;

  if (sourceType === "lecture" && !selectedLecture?.transcript?.trim()) {
    setError("This lecture does not have a transcript.");
    return;
  }

  setIsGenerating(true);
  setError("");

  try {
    if (sourceType === "lecture" && selectedLecture) {
      const result = await continueAfterPause(() => generateLectureNotes({
        data: {
          lectureId: selectedLecture.id,
          transcript: selectedLecture.transcript,
          lectureLanguage: selectedLecture.lecture_language,
        },
      }), { label: "Your notes" });

      setSelectedLecture((previous) =>
        previous
          ? {
              ...previous,
              ai_notes: result,
            }
          : previous,
      );
    } else if (sourceType === "presentation" && selectedPresentation) {
      const result = await continueAfterPause(() => generatePresentationNotes({
        data: {
          presentationId: selectedPresentation.id,
        },
      }), { label: "Your notes" });

      setSelectedPresentation((previous) =>
        previous
          ? {
              ...previous,
              ai_notes: result,
            }
          : previous,
      );
    }
  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : "Could not generate notes. Please try again.",
    );
  } finally {
    setIsGenerating(false);
  }
}




  return (
    <Shell title="AI Notes">
      <style>{`
  @media print {
    @page {
      size: A4;
      margin: 18mm;
    }

    body * {
      visibility: hidden !important;
    }

    .print-notes-area,
    .print-notes-area * {
      visibility: visible !important;
    }

    .print-notes-area {
      position: absolute !important;
      left: 0 !important;
      top: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      border: none !important;
      box-shadow: none !important;
      background: white !important;
      color: black !important;
    }

    .print-notes-area h2,
    .print-notes-area h3,
    .print-notes-area p,
    .print-notes-area li {
      color: black !important;
    }

    .print-notes-area h2,
    .print-notes-area h3 {
      break-after: avoid;
    }

    .print-notes-area p,
    .print-notes-area li {
      break-inside: avoid;
    }
  }
`}</style>
      <div className="page-heading">
        <div>
          <h1>AI Notes</h1>
          <p className="sub">
            The big ideas, without the noise.
          </p>
        </div>

        <span className="badge">
          <Sparkles size={12} className="mr-1" />
          Gemini AI
        </span>
      </div>

      {(lectures.length > 0 || presentations.length > 0) && (
  <>
    <div className="tabs mb-4">
      <Button
        variant={sourceType === "lecture" ? "default" : "outline"}
        onClick={() => setSourceType("lecture")}
      >
        Lectures
      </Button>

      <Button
        variant={sourceType === "presentation" ? "default" : "outline"}
        onClick={() => setSourceType("presentation")}
      >
        Presentations
      </Button>
    </div>

    <div className="toolbar">
      <div className="field mb-0 flex-1 max-w-md">
        <select
          aria-label={
            sourceType === "lecture"
              ? "Choose lecture for notes"
              : "Choose presentation for notes"
          }
          value={
            sourceType === "lecture"
              ? selectedLectureId
              : selectedPresentationId
          }
          onChange={(e) =>
            sourceType === "lecture"
              ? setSelectedLectureId(e.target.value)
              : setSelectedPresentationId(e.target.value)
          }
        >
          {sourceType === "lecture"
            ? lectures.map((lecture) => (
                <option key={lecture.id} value={lecture.id}>
                  {lecture.title}
                </option>
              ))
            : presentations.map((presentation) => (
                <option key={presentation.id} value={presentation.id}>
                  {presentation.file_name}
                </option>
              ))}
        </select>
      </div>
    </div>
  </>
)}

      
{isLoading || isLoadingLecture ? (
  <p className="empty-note mt-5">
    Loading your materials...
  </p>
) : lectures.length === 0 && presentations.length === 0 ? (
  <section className="panel notes-body mt-5">
    <div className="text-center py-8">
      <BookOpen size={32} className="mx-auto mb-3" />
      <h2>No saved materials yet</h2>
      <p className="empty-note mt-3">
        Record a lecture or upload a presentation first. Your AI-generated notes will appear here.
      </p>
    </div>
  </section>
) : (sourceType === "lecture" ? selectedLecture : selectedPresentation) ? (
  <>
    <div className="toolbar">

            <div className="tabs">
              <Button
                variant={mode === "standard" ? "default" : "outline"}
                onClick={() => setMode("standard")}
              >
                Standard Notes
              </Button>

              <Button
                variant={mode === "simple" ? "default" : "outline"}
                onClick={() => setMode("simple")}
              >
                Simple Notes
              </Button>
            </div>

            <Button
              onClick={handleGenerateNotes}
disabled={
  isGenerating ||
  (sourceType === "lecture" && !selectedLecture?.transcript?.trim()) ||
  (sourceType === "presentation" && !selectedPresentation)
}
            >
              <Sparkles size={15} className="mr-2" />
              {isGenerating
                ? "Generating..."
                : savedNotes
                  ? "Regenerate Notes"
                  : "Generate Notes"}
            </Button>
            {note && (
  <Button
    variant="outline"
    onClick={() => window.print()}
  >
    <Download size={15} className="mr-2" />
    Export PDF
  </Button>
)}
          </div>

          {!isGenerating && error && (
            <div className="mt-4">
              <ErrorState
                message={error}
                onRetry={aiFailureKindFromMessage(error) ? () => void handleGenerateNotes() : undefined}
              />
            </div>
          )}
          <div className="mt-4">
            <AiProgress active={isGenerating} label="Writing your Standard and Simple notes" />
          </div>

          {isGenerating ? (
            <section className="panel notes-body mt-5">
              <div className="text-center py-8">
                <Sparkles size={28} className="mx-auto mb-3" />
                <h2>Creating your notes...</h2>
                <p className="empty-note mt-3">
                  {sourceType === "lecture"
  ? "Gemini is analyzing your lecture transcript."
  : "Gemini is analyzing your presentation."}
                </p>
              </div>
            </section>
          ) : note ? (
            <section
              className="panel notes-body mt-5 print-notes-area"
              lang={isKorean ? "ko" : "en"}
            >
              <div className="panel-title">
                <div className="flex items-center gap-3">
                  <span className="icon-box">
                    <BookOpen />
                  </span>

                  <div>
                    <h2>{note.title}</h2>
                    <p className="small mt-2">
                      {mode === "standard" ? "Standard Notes" : "Simple Notes"}
                      {" · "}
{sourceType === "lecture"
  ? selectedLecture?.lecture_language
  : "Presentation"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-t pt-4 space-y-6">
  <section>
    <h3>
      {isKorean
        ? mode === "standard"
          ? "개요"
          : "쉽게 이해하기"
        : mode === "standard"
          ? "Introduction"
          : "Introduction in simple words"}
    </h3>

    <div className="notes-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
      >
        {note.introduction}
      </ReactMarkdown>
    </div>
  </section>

  {note.sections.map((section, index) => (
    <section key={`${index}-${section.heading}`}>
      <h3>{section.heading}</h3>

      <div className="notes-markdown">
        <ReactMarkdown
          remarkPlugins={[remarkMath]}
          rehypePlugins={[rehypeKatex]}
        >
          {section.content}
        </ReactMarkdown>
      </div>
    </section>
  ))}

  <section>
    <h3>
      {isKorean ? "핵심 내용" : "Key takeaways"}
    </h3>

    <ul>
      {note.keyTakeaways.map((point, index) => (
        <li key={`${index}-${point}`}>{point}</li>
      ))}
    </ul>
  </section>
</div>
            </section>
          ) : (
            <section className="panel notes-body mt-5">
              <div className="text-center py-8">
                <Sparkles size={32} className="mx-auto mb-3" />
                <h2>Your notes are not ready yet</h2>
                <p className="empty-note mt-3">
                  Generate AI notes from this lecture transcript
                  using Gemini.
                </p>
              </div>
            </section>
          )}
        </>
      ) : (
  <section className="panel notes-body mt-5">
    <div className="text-center py-8">
      <BookOpen size={32} className="mx-auto mb-3" />
      <h2>
        {sourceType === "lecture"
          ? "No saved lectures yet"
          : "No presentations yet"}
      </h2>
      <p className="empty-note mt-3">
        {sourceType === "lecture"
          ? "Record and save a lecture to generate AI notes."
          : "Upload a presentation to generate AI notes."}
      </p>
      {error && (
        <p className="empty-note mt-3" role="alert">
          {error}
        </p>
      )}
    </div>
  </section>
)}
    </Shell>
  );
}
