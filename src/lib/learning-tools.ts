import { z } from "zod";

export const presentationLimit = 20 * 1024 * 1024;
export function presentationError(file: { name: string; size: number }): string | null {
  if (!/\.(pdf|ppt|pptx)$/i.test(file.name)) return "Only PDF, PPT and PPTX files are supported.";
  if (file.size <= 0) return "This file is empty.";
  if (file.size > presentationLimit) return "File exceeds 20 MB.";
  return null;
}
export function isDuplicatePresentation(file: { name: string; size: number }, existing: { file_name: string; file_size: number | null }[]) {
  return existing.some((item) => item.file_name.toLowerCase() === file.name.toLowerCase() && item.file_size === file.size);
}

export const exampleImageSchema = z.object({
  name: z.string().max(255),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  data: z.string().min(1).max(7_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
});
export type ExampleImage = z.infer<typeof exampleImageSchema>;
export const customLearningSchema = z.object({
  additionalInstructions: z.string().max(4000).default(""),
  exampleImages: z.array(exampleImageSchema).max(3).default([]),
  includeVisuals: z.boolean().default(false),
});

export const educationalVisualSchema = z.object({
  kind: z.enum(["bar", "line", "table", "process"]),
  title: z.string().min(1).max(160),
  labels: z.array(z.string().min(1).max(100)).min(2).max(8),
  values: z.array(z.number().finite().min(0).max(1e12)).max(8).default([]),
  xLabel: z.string().max(100).default(""),
  yLabel: z.string().max(100).default(""),
  caption: z.string().max(500).default(""),
}).refine((v) => v.kind === "process" || v.values.length === v.labels.length, "Chart and table data must match labels");
export type EducationalVisual = z.infer<typeof educationalVisualSchema>;
export function validatedVisual(value: unknown): EducationalVisual | undefined {
  const parsed = educationalVisualSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export const visualGenerationInstructions = `EDUCATIONAL VISUALS:
For appropriate questions, generate a meaningful visual as JSON in the question's "visual" field:
{"kind":"bar|line|table|process","title":"...","labels":["...","..."],"values":[10,20],"xLabel":"...","yLabel":"...","caption":"..."}.
Use bar/line charts for numerical comparisons, tables for classification/comparison, and process diagrams for steps or relationships.
Charts and tables require one finite nonnegative value per label. Process diagrams use an empty values array. Use 2–8 short labels.
Generate original, answerable interpretation, identification or comparison tasks. Put all necessary data in the visual, and make the correct answer consistent with it.
Values from sources must be accurate. When generating a new application example, clearly label invented numbers as hypothetical exercise data, never lecturer facts.
Caption describes context but must not reveal the answer. For process labeling tasks, replace the tested step with "?"; do not reveal its name elsewhere in the visual.
Never return HTML, SVG markup, external image URLs, or images unrelated to the question. At least one question must use a visual when visuals are requested.`;

export function examDeadline(timed: boolean, minutes: number, now: number): number | null {
  if (!timed) return null;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) throw new Error("Choose a duration between 1 and 240 minutes.");
  return now + minutes * 60_000;
}
export function remainingExamSeconds(deadline: number | null, now: number): number | null {
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}
export function examExpired(deadline: number | null, now: number): boolean {
  return deadline !== null && now >= deadline;
}

export const studyNoteSchema = z.object({
  title: z.string().trim().min(1), introduction: z.string().trim().min(1),
  sections: z.array(z.object({ heading: z.string().trim().min(1), content: z.string().trim().min(1) })).min(1),
  keyTakeaways: z.array(z.string().trim().min(1)).min(1),
});
export const lectureNotesSchema = z.object({ standard: studyNoteSchema, simple: studyNoteSchema });