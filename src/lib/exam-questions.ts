import { z } from "zod";
import { resolveSourceRefs } from "@/lib/exam-materials";
import { generatedVisual, validatedVisual, type EducationalVisual } from "@/lib/visual-engine";

export const examQuestionTypes = [
  "multiple_choice",
  "fill_blank",
  "complete_sentence",
  "correct_mistake",
  "matching",
  "translation",
  "short_answer",
] as const;
export type ExamQuestionType = (typeof examQuestionTypes)[number];

export type NormalizedExamQuestion = {
  type: ExamQuestionType;
  question: string;
  options: string[];
  correctAnswer: string;
  acceptedAnswers: string[];
  explanation: string;
  visual?: EducationalVisual;
  pairs?: { left: string; right: string }[];
  matchingOptions?: string[];
  /** Where the question comes from, e.g. "Week 3.pptx — slide 4"; only set when the sources are known. */
  sourceRefs?: string[];
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function textList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => text(item)).filter(Boolean)
    : [];
}

/** Gemini sometimes returns a bare array or nests the list one level down. */
export function extractQuestionList(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  const object = record(value);
  if (!object) return null;
  if (Array.isArray(object["questions"])) return object["questions"];
  for (const key of ["exam", "data", "result"]) {
    const nested = record(object[key]);
    if (nested && Array.isArray(nested["questions"])) return nested["questions"];
  }
  return null;
}

/**
 * Keeps only complete, answerable questions. A question that arrived with a
 * visual which fails validation is dropped, because its wording depends on it.
 * A photograph is only accepted with allowImages, after the server checked it.
 */
export function normalizeExamQuestions(
  raw: unknown[],
  allowedTypes: readonly string[],
  options: { requireVisual?: boolean; keepVisuals?: boolean; allowImages?: boolean; sourceTitles?: Record<string, string> } = {},
): NormalizedExamQuestion[] {
  const seen = new Set<string>();
  const result: NormalizedExamQuestion[] = [];

  for (const item of raw) {
    const source = record(item);
    if (!source) continue;

    const type = text(source["type"]) as ExamQuestionType;
    if (!examQuestionTypes.includes(type) || !allowedTypes.includes(type)) continue;

    const question = text(source["question"]);
    const explanation = text(source["explanation"]);
    let correctAnswer = text(source["correctAnswer"]);
    if (!question || !explanation) continue;

    const key = question.toLocaleLowerCase();
    if (seen.has(key)) continue;

    const rawVisual = source["visual"];
    const hasVisualAttempt = rawVisual !== undefined && rawVisual !== null;
    // Photographs are accepted only after the server has licence- and relevance-checked them.
    const visual = options.keepVisuals === false ? undefined : options.allowImages ? validatedVisual(rawVisual) : generatedVisual(rawVisual);
    if (options.requireVisual && !visual) continue;
    if (options.keepVisuals !== false && hasVisualAttempt && !visual) continue;

    let choiceOptions: string[] = [];
    let pairs: { left: string; right: string }[] | undefined;
    let matchingOptions: string[] | undefined;

    if (type === "multiple_choice") {
      choiceOptions = textList(source["options"]);
      if (
        choiceOptions.length !== 4 ||
        new Set(choiceOptions.map((option) => option.toLocaleLowerCase())).size !== 4 ||
        !choiceOptions.includes(correctAnswer)
      ) {
        continue;
      }
    } else if (type === "matching") {
      const rawPairs = Array.isArray(source["pairs"]) ? source["pairs"] : [];
      pairs = rawPairs.flatMap((pair) => {
        const entry = record(pair);
        const left = text(entry?.["left"]);
        const right = text(entry?.["right"]);
        return left && right ? [{ left, right }] : [];
      });
      if (
        pairs.length < 2 ||
        pairs.length > 5 ||
        pairs.length !== rawPairs.length ||
        new Set(pairs.map((pair) => pair.left)).size !== pairs.length ||
        new Set(pairs.map((pair) => pair.right)).size !== pairs.length
      ) {
        continue;
      }
      const rights = pairs.map((pair) => pair.right);
      const supplied = textList(source["matchingOptions"]);
      const suppliedIsComplete =
        supplied.length === rights.length && rights.every((right) => supplied.includes(right));
      matchingOptions = suppliedIsComplete ? supplied : [...rights].reverse();
      // The answer key is always rebuilt from the pairs so it cannot disagree with them.
      correctAnswer = JSON.stringify(Object.fromEntries(pairs.map((pair) => [pair.left, pair.right])));
    } else if (!correctAnswer) {
      continue;
    }

    if (!correctAnswer) continue;
    seen.add(key);
    // References are kept only when they name a real source of this exam.
    const sourceRefs = options.sourceTitles ? resolveSourceRefs(textList(source["sources"]), options.sourceTitles) : [];

    result.push({
      type,
      question,
      options: choiceOptions,
      correctAnswer,
      acceptedAnswers: textList(source["acceptedAnswers"])
        .filter((answer) => answer.toLocaleLowerCase() !== correctAnswer.toLocaleLowerCase())
        .slice(0, 15),
      explanation,
      ...(visual ? { visual } : {}),
      ...(pairs ? { pairs } : {}),
      ...(matchingOptions ? { matchingOptions } : {}),
      ...(sourceRefs.length ? { sourceRefs } : {}),
    });
  }

  return result;
}

/** Swap validated visual questions into the exam without exceeding the requested count. */
export function mergeVisualQuestions(
  textQuestions: NormalizedExamQuestion[],
  visualQuestions: NormalizedExamQuestion[],
  questionCount: number,
): NormalizedExamQuestion[] {
  const visuals = visualQuestions.slice(0, questionCount);
  const existing = new Set(visuals.map((question) => question.question.toLocaleLowerCase()));
  const kept = textQuestions
    .filter((question) => !existing.has(question.question.toLocaleLowerCase()))
    .slice(0, Math.max(0, questionCount - visuals.length));
  if (visuals.length === 0) return kept;
  // Spread the visual questions through the exam instead of grouping them at the end.
  const merged = [...kept];
  const step = Math.max(1, Math.floor((kept.length + visuals.length) / visuals.length));
  visuals.forEach((question, index) => {
    merged.splice(Math.min(merged.length, index * step + Math.min(1, kept.length)), 0, question);
  });
  return merged;
}

/** Adds visual questions that arrived after a pause; the questions already written keep their text and answers. */
export function addVisualQuestions(
  questions: NormalizedExamQuestion[],
  extra: NormalizedExamQuestion[],
  questionCount: number,
): NormalizedExamQuestion[] {
  if (extra.length === 0) return questions;
  const visuals = questions.filter((question) => question.visual);
  const seen = new Set(visuals.map((question) => question.question.toLocaleLowerCase()));
  const fresh = extra.filter((question) => question.visual && !seen.has(question.question.toLocaleLowerCase()));
  return mergeVisualQuestions(questions.filter((question) => !question.visual), [...visuals, ...fresh], questionCount);
}

const blueprintSchema = z.object({
  vocabulary: z.array(z.record(z.string(), z.unknown())).max(100),
  grammar: z.array(z.record(z.string(), z.unknown())).max(100),
  learningPriorities: z.array(z.string().max(2000)).max(60),
}).refine((value) => JSON.stringify(value).length <= 200_000, "The study blueprint is too large.");

/** What the screen sends back to ask only for missing visual questions: the first run's study blueprint and the questions to avoid. */
export const visualResumeSchema = z.object({
  blueprint: blueprintSchema,
  lectureLanguage: z.string().max(40),
  count: z.number().int().min(1).max(4),
  avoid: z.array(z.string().max(1000)).max(40),
  pendingQuestionsJson: z.string().max(200_000).optional(),
});
/** What the screen sends back to ask only for the questions an exam is still short of. */
export const questionTopUpSchema = z.object({
  blueprint: blueprintSchema,
  lectureLanguage: z.string().max(40),
  count: z.number().int().min(1).max(20),
  avoid: z.array(z.string().max(1000)).max(40),
});
export type QuestionTopUp = z.infer<typeof questionTopUpSchema>;

const questionWords = (value: string) =>
  new Set(value.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean));

/** The same question, or one reworded so slightly that it tests nothing new. */
export function isNearDuplicateQuestion(a: string, b: string): boolean {
  const left = questionWords(a);
  const right = questionWords(b);
  if (left.size === 0 || right.size === 0) return false;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  if (shared === left.size && shared === right.size) return true;
  if (Math.min(left.size, right.size) < 5) return false;
  return shared / (left.size + right.size - shared) >= 0.8;
}

/** Keeps the first of each group of near-identical questions, and none that repeat `existing`. */
export function withoutNearDuplicates<Q extends { question: string }>(questions: Q[], existing: readonly string[] = []): Q[] {
  const kept: Q[] = [];
  for (const item of questions) {
    if (existing.some((text) => isNearDuplicateQuestion(text, item.question))) continue;
    if (kept.some((other) => isNearDuplicateQuestion(other.question, item.question))) continue;
    kept.push(item);
  }
  return kept;
}

/** Adds only genuinely new questions to the end, never more than `room`; existing indexes and answers stay intact. */
export function appendNewQuestions<Q extends { question: string }>(current: Q[], extra: Q[], room: number): Q[] {
  const fresh = withoutNearDuplicates(extra, current.map((item) => item.question)).slice(0, Math.max(0, room));
  return [...current, ...fresh];
}
export type VisualResume = z.infer<typeof visualResumeSchema>;

/** Later completion appends only new visuals: existing question indexes and answers stay intact. */
export function appendMissingVisualQuestions<Q extends { question: string; visual?: unknown }>(current: Q[], extra: Q[]): Q[] {
  const seen = new Set(current.map((item) => item.question.toLocaleLowerCase()));
  const fresh = extra.filter((item) => {
    const key = item.question.toLocaleLowerCase();
    if (!item.visual || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return [...current, ...fresh];
}

export function visualQuestionTarget(questionCount: number): number {
  return Math.max(1, Math.min(4, Math.round(questionCount / 4)));
}

/** Swaps one question's visual and nothing else: wording, options, answer and explanation stay identical. */
export function replaceQuestionVisual<T extends { visual?: EducationalVisual }>(questions: T[], index: number, visual: EducationalVisual): T[] {
  return questions.map((question, position) => (position === index ? { ...question, visual } : question));
}
