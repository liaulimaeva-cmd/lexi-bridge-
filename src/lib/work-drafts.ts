import { z } from "zod";

/**
 * Unfinished student work (a mock exam in progress, an unsaved live lecture) is kept on the
 * student's own device so it survives a reload, a closed tab or leaving the screen.
 * Browser-safe and pure: storage is injected so the rules can be tested.
 */

export type DraftStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const examDraftKey = (userId: string) => `lexi:exam-draft:${userId}`;
export const lectureDraftKey = (userId: string) => `lexi:lecture-draft:${userId}`;

function deviceStore(): DraftStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Returns false when the device refused the save (storage full or blocked). */
export function writeDraft(key: string, value: unknown, store: DraftStore | null = deviceStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** A draft that cannot be read or no longer matches the expected shape is ignored, never half-restored. */
export function readDraft<T>(key: string, schema: z.ZodType<T>, store: DraftStore | null = deviceStore()): T | null {
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function clearDraft(key: string, store: DraftStore | null = deviceStore()): void {
  try {
    store?.removeItem(key);
  } catch {
    /* nothing to clear */
  }
}

/** A new id for one piece of work; saving twice with the same id never creates two records. */
export function newWorkId(): string {
  try {
    return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "";
  } catch {
    return "";
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isWorkId = (value: string | undefined | null): value is string => typeof value === "string" && UUID.test(value);

const draftQuestion = z.looseObject({
  type: z.string(),
  question: z.string(),
  correctAnswer: z.string(),
  explanation: z.string(),
});

export const examDraftSchema = z.object({
  version: z.literal(1),
  id: z.string(),
  savedAt: z.number(),
  questions: z.array(draftQuestion).min(1).max(60),
  answers: z.array(z.string()),
  overrides: z.array(z.boolean()),
  currentQuestion: z.number().int().min(0),
  deadline: z.number().nullable(),
  submitted: z.boolean(),
  timeExpired: z.boolean(),
  config: z.object({
    lectureIds: z.array(z.string()),
    presentationIds: z.array(z.string()),
    courseId: z.string().nullable(),
    topic: z.string(),
    difficulty: z.enum(["easy", "medium", "hard"]),
    language: z.string(),
  }),
  notes: z.object({
    visual: z.string(),
    question: z.string(),
    coverage: z.string(),
    sources: z.array(z.string()),
  }),
  questionContinuation: z.unknown().nullable(),
  visualContinuation: z.unknown().nullable(),
});
export type ExamDraft = z.infer<typeof examDraftSchema>;

/** Answers always line up with the questions, even if questions were added after the last answer. */
export function alignExamDraft(draft: ExamDraft): ExamDraft {
  const count = draft.questions.length;
  return {
    ...draft,
    answers: Array.from({ length: count }, (_, index) => draft.answers[index] ?? ""),
    overrides: Array.from({ length: count }, (_, index) => draft.overrides[index] === true),
    currentQuestion: Math.min(draft.currentQuestion, count - 1),
  };
}

/**
 * "Continue generating" needs the original request. Example images are too large to keep on the
 * device, so a continuation that depends on them is not kept rather than resumed without them.
 */
export function storableContinuation<T extends { request: { exampleImages?: unknown[] } }>(continuation: T | null): T | null {
  if (!continuation) return null;
  return (continuation.request.exampleImages?.length ?? 0) > 0 ? null : continuation;
}

export const lectureDraftSchema = z.object({
  version: z.literal(1),
  id: z.string(),
  savedAt: z.number(),
  title: z.string(),
  topic: z.string(),
  courseId: z.string(),
  language: z.string(),
  mode: z.enum(["terms", "transcript"]),
  transcript: z.string().min(1),
  terms: z.array(z.object({ term: z.string(), translation: z.string(), definition: z.string(), context: z.string() })),
  pendingTerms: z.string(),
  elapsed: z.number().min(0),
  state: z.enum(["recording", "paused", "stopped"]),
});
export type LectureDraft = z.infer<typeof lectureDraftSchema>;

/** Only connection problems are worth repeating; a rejected save would be rejected again. */
export function isTransientSaveError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /failed to fetch|networkerror|network request failed|load failed|network error|timed? ?out|connection/i.test(message);
}

/** Repeats a save after a short wait when the connection dropped. The save itself must be safe to repeat. */
export async function retrySave<T>(
  run: () => Promise<T>,
  options: { delays?: number[]; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const delays = options.delays ?? [1500, 4000];
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const wait = delays[attempt];
      if (wait === undefined || !isTransientSaveError(error)) throw error;
      await sleep(wait);
    }
  }
}
