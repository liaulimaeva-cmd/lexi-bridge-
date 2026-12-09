import { useEffect, useState } from "react";
import { AlertCircle, Check, Hourglass, Loader2 } from "lucide-react";
import { pipelineSteps, type PipelineProgress } from "@/lib/exam-pipeline";

/** Step-by-step progress while a mock exam is built from many materials. Counts are real, never estimated. */
export function ExamBuildProgress({ progress }: { progress: PipelineProgress | null }) {
  const [seconds, setSeconds] = useState(0);
  const active = progress !== null;
  useEffect(() => {
    if (!active) {
      setSeconds(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!progress) return null;
  const current = pipelineSteps.findIndex((step) => step.stage === progress.stage);
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

  function detail(stage: string): string {
    if (stage === "reading" && progress && progress.sourceCount > 0) return plural(progress.sourceCount, "source");
    if (stage === "analysing" && progress && current >= 2) {
      const parts: string[] = [];
      if (progress.sourcesToAnalyse > 0) {
        parts.push(`${progress.sourcesDone} of ${plural(progress.sourcesToAnalyse, "source")} analysed (part ${Math.min(progress.partsDone + 1, progress.partsTotal)} of ${progress.partsTotal})`);
      }
      if (progress.reusedSources > 0) parts.push(`${plural(progress.reusedSources, "source")} reused from earlier`);
      if (parts.length === 0) return "Short enough to use in full";
      return parts.join(" · ");
    }
    return "";
  }

  // Recomputed on every tick of the elapsed-seconds timer above.
  const waitSeconds = progress.waitingUntil ? Math.max(0, Math.ceil((progress.waitingUntil - Date.now()) / 1000)) : null;
  const percent = progress.stage === "analysing" && progress.partsTotal > 0 ? Math.round((progress.partsDone / progress.partsTotal) * 100) : null;

  return (
    <div className="exam-build" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold">Creating your mock exam</p>
        <span className="small tabular-nums" aria-hidden>{seconds}s</span>
      </div>
      <ol className="exam-build-steps">
        {pipelineSteps.map((step, index) => {
          const state = index < current ? "done" : index === current ? "active" : "waiting";
          const note = detail(step.stage);
          return (
            <li key={step.stage} className={`exam-build-step ${state}`}>
              <span className="exam-build-mark" aria-hidden>
                {state === "done" ? <Check size={13} /> : state === "active" ? <Loader2 size={13} className="ai-spin" /> : index + 1}
              </span>
              <span className="min-w-0">
                <span className="block">{step.label}</span>
                {note && <span className="small block">{note}</span>}
                {state === "active" && step.stage === "analysing" && progress.currentTitle && (
                  <span className="small block break-words">Now: {progress.currentTitle}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {percent !== null && (
        <div className="exam-build-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Materials analysed">
          <span style={{ width: `${percent}%` }} />
        </div>
      )}
      {waitSeconds !== null && (
        <p className="exam-build-wait" data-testid="exam-wait">
          <Hourglass size={14} className="shrink-0" aria-hidden />
          <span className="min-w-0">
            Gemini asked for a short pause. Continuing automatically in <span className="tabular-nums">{waitSeconds}s</span> — nothing is lost and there is no need to click again.
          </span>
        </p>
      )}
      <p className="small mt-2">
        {progress.paced
          ? "Keep this page open. Parts are now sent one at a time to stay within your key's per-minute limit, so this takes a little longer."
          : "Keep this page open. If Gemini is busy, Lexi Bridge retries automatically."}
      </p>
      {progress.problems.length > 0 && (
        <ul className="exam-build-problems">
          {progress.problems.map((problem) => (
            <li key={`${problem.title}-${problem.reason}`}>
              <AlertCircle size={14} className="shrink-0" aria-hidden />
              <span className="min-w-0 break-words"><strong>{problem.title}</strong> was left out. {problem.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
