import { continueAfterPause } from "@/lib/ai-pause";
import { useState } from "react";
import { ImagePlus, Loader2, RefreshCw } from "lucide-react";
import { regenerateQuestionVisual } from "@/lib/academic.functions";
import type { EducationalVisual as Visual } from "@/lib/visual-engine";
import { EducationalVisual } from "./educational-visual";

type QuestionForVisual = {
  question: string; options?: string[]; correctAnswer: string; explanation: string; visual?: Visual;
};

/**
 * Shows a question's visual with a control to regenerate only that visual.
 * The question, options, answer and explanation are sent for context and are
 * never replaced; only a validated visual comes back.
 */
export function QuestionVisual({ question, subject = "", onVisual }: {
  question: QuestionForVisual; subject?: string; onVisual: (visual: Visual) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function regenerate() {
    setBusy(true); setMessage(""); setFailed(false);
    try {
      const result = await continueAfterPause(() => regenerateQuestionVisual({
        data: {
          question: question.question, options: question.options ?? [], correctAnswer: question.correctAnswer,
          explanation: question.explanation, subject: subject.slice(0, 200),
          ...(question.visual ? { currentVisual: question.visual } : {}),
        },
      }), { label: "The visual" });
      if (result.visual) {
        onVisual(result.visual);
        setMessage("Visual updated. The question, your answer and the timer were not changed.");
      } else {
        setMessage(result.message);
      }
    } catch (error) {
      setFailed(true);
      const detail = error instanceof Error && error.message && error.message.length < 220 ? ` ${error.message}` : "";
      setMessage(`The visual could not be ${question.visual ? "regenerated" : "created"}, so the question was left exactly as it was.${detail}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="question-visual">
      <EducationalVisual visual={question.visual} />
      <div className="question-visual-row">
        <button type="button" className="visual-action" onClick={() => void regenerate()} disabled={busy}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : question.visual ? <RefreshCw size={14} /> : <ImagePlus size={14} />}
          {busy ? "Working on the visual…" : question.visual ? "Regenerate visual" : "Add a visual"}
        </button>
        {message && <p className={`small ${failed ? "text-destructive" : ""}`} role={failed ? "alert" : "status"}>{message}</p>}
      </div>
    </div>
  );
}
