// Browser-safe runner for preparing exam materials: reads the selection, analyses only the
// parts that are not already saved, a few at a time, and reports progress. A file that
// cannot be processed is named and skipped; only a key or quota problem stops the run.
import { aiFailureKindFromMessage } from "@/lib/ai-errors";
import type { MaterialKind } from "@/lib/exam-materials";

export type PreparedSource = {
  key: string;
  kind: MaterialKind;
  id: string;
  title: string;
  tokens: number;
  batchCount: number;
  pendingBatches: number[];
  problem: string | null;
};
export type PreparedMaterials = { mode: "direct" | "staged"; totalTokens: number; sources: PreparedSource[] };
export type SourceProblem = { title: string; reason: string };
export type PipelineStage = "reading" | "extracting" | "analysing" | "writing" | "finishing";
export type PipelineProgress = {
  stage: PipelineStage;
  sourceCount: number;
  /** Sources whose saved analysis is reused in full. */
  reusedSources: number;
  sourcesDone: number;
  sourcesToAnalyse: number;
  partsDone: number;
  partsTotal: number;
  currentTitle: string;
  problems: SourceProblem[];
};

export const pipelineSteps: { stage: PipelineStage; label: string }[] = [
  { stage: "reading", label: "Reading selected materials" },
  { stage: "extracting", label: "Extracting lecture content" },
  { stage: "analysing", label: "Analysing topics and concepts" },
  { stage: "writing", label: "Combining course materials and creating exam questions" },
  { stage: "finishing", label: "Preparing the final exam" },
];

/** A wrong key or exhausted quota on every connected key fails every remaining request, so the run stops at once. */
export function stopsWholeRun(message: string): boolean {
  const kind = aiFailureKindFromMessage(message);
  return kind === "invalid_key" || kind === "quota" || kind === "permission" || kind === "keys_exhausted";
}

type RunOptions = {
  prepare: () => Promise<PreparedMaterials>;
  analyse: (source: PreparedSource, batchIndex: number) => Promise<unknown>;
  onProgress?: (progress: PipelineProgress) => void;
  concurrency?: number;
};

export async function runMaterialPipeline({ prepare, analyse, onProgress, concurrency = 2 }: RunOptions): Promise<{
  prepared: PreparedMaterials;
  problems: SourceProblem[];
}> {
  const progress: PipelineProgress = {
    stage: "reading",
    sourceCount: 0,
    reusedSources: 0,
    sourcesDone: 0,
    sourcesToAnalyse: 0,
    partsDone: 0,
    partsTotal: 0,
    currentTitle: "",
    problems: [],
  };
  const report = () => onProgress?.({ ...progress, problems: [...progress.problems] });
  report();

  const prepared = await prepare();
  progress.stage = "extracting";
  progress.sourceCount = prepared.sources.length;
  progress.problems = prepared.sources.flatMap((source) => (source.problem ? [{ title: source.title, reason: source.problem }] : []));
  report();

  if (prepared.mode === "direct") {
    progress.stage = "writing";
    report();
    return { prepared, problems: progress.problems };
  }

  const usable = prepared.sources.filter((source) => !source.problem);
  const work = usable.filter((source) => source.pendingBatches.length > 0);
  progress.stage = "analysing";
  progress.reusedSources = usable.length - work.length;
  progress.sourcesToAnalyse = work.length;
  progress.partsTotal = work.reduce((total, source) => total + source.pendingBatches.length, 0);
  report();

  const tasks = work.flatMap((source) => source.pendingBatches.map((batchIndex) => ({ source, batchIndex })));
  const failed = new Set<string>();
  const remaining = new Map(work.map((source) => [source.key, source.pendingBatches.length]));
  let next = 0;
  let fatal: Error | null = null;

  async function worker() {
    while (next < tasks.length && !fatal) {
      const task = tasks[next];
      next += 1;
      if (!task) break;
      const { source, batchIndex } = task;
      if (!failed.has(source.key)) {
        progress.currentTitle = source.title;
        report();
        try {
          await analyse(source, batchIndex);
        } catch (error) {
          const reason = error instanceof Error && error.message ? error.message : "It could not be analysed.";
          if (stopsWholeRun(reason)) {
            fatal = error instanceof Error ? error : new Error(reason);
            return;
          }
          failed.add(source.key);
          progress.problems.push({ title: source.title, reason });
        }
      }
      progress.partsDone += 1;
      const left = (remaining.get(source.key) ?? 1) - 1;
      remaining.set(source.key, left);
      if (left === 0) progress.sourcesDone += 1;
      report();
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, tasks.length)) }, () => worker()));
  if (fatal) throw fatal;

  if (usable.length > 0 && failed.size === usable.length) {
    throw new Error(progress.problems.find((problem) => failed.size > 0 && problem.reason)?.reason ?? "The selected materials could not be analysed.");
  }

  progress.stage = "writing";
  progress.currentTitle = "";
  report();
  return { prepared, problems: progress.problems };
}
