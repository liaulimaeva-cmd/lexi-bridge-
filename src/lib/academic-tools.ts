import { z } from "zod";

export const dictionarySourceSchema = z.object({
  lectureId: z.string(),
  lectureTitle: z.string(),
  courseId: z.string().nullable().default(null),
  context: z.string().default(""),
  timestamp: z.number().int().nonnegative().nullable().default(null),
});
export type DictionarySource = z.infer<typeof dictionarySourceSchema>;

export const dictionaryEntryInputSchema = z.object({
  id: z.string().uuid().optional(),
  term: z.string().trim().min(1).max(255),
  originalLanguage: z.enum(["English", "Korean"]),
  translation: z.string().trim().max(1000).default(""),
  simpleExplanation: z.string().trim().max(3000).default(""),
  academicDefinition: z.string().trim().max(3000).default(""),
  exampleUsage: z.string().trim().max(3000).default(""),
  context: z.string().trim().max(5000).default(""),
  relatedTerms: z.array(z.string().trim().min(1).max(255)).max(20).default([]),
  lectureId: z.string().uuid().nullable().default(null),
  timestamp: z.number().int().nonnegative().nullable().default(null),
});
export type DictionaryEntryInput = z.input<typeof dictionaryEntryInputSchema>;

export function normalizeDictionaryTerm(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

export function parseDictionarySources(value: unknown): DictionarySource[] {
  const parsed = z.array(dictionarySourceSchema).safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function mergeDictionarySources(...groups: DictionarySource[][]): DictionarySource[] {
  const merged = new Map<string, DictionarySource>();
  for (const source of groups.flat()) {
    const key = `${source.lectureId}:${source.timestamp ?? "none"}`;
    if (!merged.has(key)) merged.set(key, source);
  }
  return [...merged.values()];
}

export function filterVocabularyItems<T extends {
  lectureId: string;
  language: string;
  term: string;
  translation: string;
  definition: string;
}>(items: T[], lectureId: string, language: string, search = ""): T[] {
  const query = search.trim().toLocaleLowerCase();
  return items.filter((item) =>
    (lectureId === "all" || item.lectureId === lectureId) &&
    item.language.toLocaleLowerCase() === language.toLocaleLowerCase() &&
    (!query || `${item.term} ${item.translation} ${item.definition}`.toLocaleLowerCase().includes(query)),
  );
}

export type PresentationCourseItem = { id: string; course_id: string | null; lecture_id: string | null };
export function groupPresentationsByCourse<T extends PresentationCourseItem>(
  presentations: T[],
  lectures: { id: string; course_id: string | null }[],
) {
  const lectureCourses = new Map(lectures.map((lecture) => [lecture.id, lecture.course_id]));
  const groups = new Map<string, T[]>();
  for (const presentation of presentations) {
    const courseId = presentation.course_id ??
      (presentation.lecture_id ? lectureCourses.get(presentation.lecture_id) ?? null : null);
    const key = courseId ?? "uncategorized";
    groups.set(key, [...(groups.get(key) ?? []), presentation]);
  }
  return groups;
}

export type UnderstandingStatus = "strong" | "developing" | "weak" | "untested";
export function understandingStatus(attempts: number, correct: number): UnderstandingStatus {
  if (attempts <= 0) return "untested";
  const score = correct / attempts;
  if (score >= 0.8) return "strong";
  if (score >= 0.5) return "developing";
  return "weak";
}

export const understandingTopicSchema = z.object({
  name: z.string(),
  status: z.enum(["strong", "developing", "weak", "untested"]),
  score: z.number().nullable(),
  attempts: z.number().int().nonnegative(),
  correct: z.number().int().nonnegative(),
  explanation: z.string(),
  recommendation: z.string(),
  lectureIds: z.array(z.string()),
  relatedTerms: z.array(z.string()),
});
export const understandingAnalysisSchema = z.object({
  aiGenerated: z.boolean().default(false),
  overview: z.string(),
  topics: z.array(understandingTopicSchema),
});
export type UnderstandingAnalysis = z.infer<typeof understandingAnalysisSchema>;
export type UnderstandingTopic = z.infer<typeof understandingTopicSchema>;

export const conceptRelationTypes = ["cause_effect", "theory_application", "definition_example", "part_of", "contrast", "related"] as const;
export type ConceptRelationType = (typeof conceptRelationTypes)[number];

export const conceptMapSchema = z.object({
  title: z.string().min(1),
  concepts: z.array(z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    definition: z.string().min(1),
    explanation: z.string().min(1),
    topic: z.string().min(1),
    // Added later; maps saved before then simply have no examples.
    examples: z.array(z.string().min(1).max(400)).max(3).optional().catch(undefined),
    sources: z.array(z.object({
      kind: z.enum(["lecture", "presentation"]),
      id: z.string(),
      title: z.string(),
    })).min(1),
  })),
  relationships: z.array(z.object({
    from: z.string(), to: z.string(), label: z.string().min(1),
    type: z.enum(conceptRelationTypes).optional().catch(undefined),
  })),
});
export type ConceptMap = z.infer<typeof conceptMapSchema>;

export function sanitizeConceptMap(map: ConceptMap, sourceIds: Set<string>): ConceptMap {
  const concepts = map.concepts
    .map((concept) => ({ ...concept, sources: concept.sources.filter((source) => sourceIds.has(source.id)) }))
    .filter((concept) => concept.sources.length > 0);
  const conceptIds = new Set(concepts.map((concept) => concept.id));
  return {
    ...map,
    concepts,
    relationships: map.relationships.filter((relationship) =>
      conceptIds.has(relationship.from) && conceptIds.has(relationship.to) && relationship.from !== relationship.to,
    ),
  };
}

export const recoveryResultSchema = z.object({
  simplerExplanation: z.string().min(1),
  translation: z.string().min(1),
  difficultTerms: z.array(z.object({ term: z.string().min(1), explanation: z.string().min(1) })),
  summary: z.string().min(1),
  example: z.string().default(""),
});
export type RecoveryResult = z.infer<typeof recoveryResultSchema>;

export const professorLanguageSchema = z.object({
  expressions: z.array(z.object({
    phrase: z.string().min(1),
    meaning: z.string().min(1),
    translation: z.string().min(1),
    example: z.string().min(1),
    context: z.string().min(1),
  })),
});
export type ProfessorLanguageResult = z.infer<typeof professorLanguageSchema>;

export const assignmentResultSchema = z.object({
  title: z.string().min(1),
  simpleSummary: z.string().min(1),
  tasks: z.array(z.string().min(1)).min(1),
  requirements: z.array(z.object({ requirement: z.string().min(1), evidence: z.string().min(1) })),
  deadlines: z.array(z.string()),
  wordLimits: z.array(z.string()),
  submissionFormats: z.array(z.string()),
  terminology: z.array(z.object({ term: z.string().min(1), meaning: z.string().min(1) })),
  workPlan: z.array(z.string().min(1)).min(1),
  unclearInstructions: z.array(z.string()),
  confirmedRequirements: z.array(z.string()),
});
export type AssignmentResult = z.infer<typeof assignmentResultSchema>;

export const assignmentFileSchema = z.object({
  name: z.string().max(255),
  mimeType: z.enum([
    "image/jpeg", "image/png", "image/webp", "application/pdf", "text/plain",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ]),
  data: z.string().min(1).max(14_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
});
export type AssignmentFile = z.infer<typeof assignmentFileSchema>;

export type TranscriptSegment = {
  index: number;
  text: string;
  timestamp: number | null;
  timestampApproximate: boolean;
};

export function splitTranscriptSegments(transcript: string, duration: number): TranscriptSegment[] {
  const source = transcript.trim();
  if (!source) return [];
  const sentences = source.match(/[^.!?]+[.!?]+["']?\s*|[^.!?]+$/g) ?? [source];
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > 500) {
      chunks.push(current.trim());
      current = "";
    }
    current += sentence;
  }
  if (current.trim()) chunks.push(current.trim());

  let cursor = 0;
  return chunks.map((text, index) => {
    const start = Math.max(0, source.indexOf(text, cursor));
    cursor = start + text.length;
    return {
      index,
      text,
      timestamp: duration > 0 ? Math.round((start / source.length) * duration) : null,
      timestampApproximate: true,
    };
  });
}

export function formatTimestamp(seconds: number | null): string {
  if (seconds === null) return "Timestamp unavailable";
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export const slideMatchSchema = z.object({
  slideNumber: z.number().int().positive(),
  title: z.string(),
  text: z.string(),
  topics: z.array(z.string()).default([]),
  segmentIndex: z.number().int().nonnegative().nullable(),
  transcriptPassage: z.string(),
  timestamp: z.number().int().nonnegative().nullable(),
  timestampApproximate: z.boolean(),
  confidence: z.enum(["high", "medium", "low"]),
  score: z.number(),
});
export type SlideMatch = z.infer<typeof slideMatchSchema>;

/** Most frequent meaningful words on a slide, used as its key topics. */
export function slideTopics(text: string): string[] {
  const counts = new Map<string, number>();
  for (const token of text.toLocaleLowerCase().match(/[\p{L}][\p{L}'-]{3,}/gu) ?? []) {
    if (academicTokens(token).size === 0) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([token]) => token);
}

/** Small stable fingerprint so cached AI results are reused until their inputs change. */
export function sourceSignature(value: string): string {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) >>> 0;
  }
  return `${value.length}-${hash.toString(36)}`;
}

export function lectureLanguageName(value: string): "English" | "Korean" {
  return value.toLocaleLowerCase().includes("korean") ? "Korean" : "English";
}

export function normalizeForSearch(value: string): string {
  return value.toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

function academicTokens(value: string): Set<string> {
  const stop = new Set(["the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "have", "has", "into", "your", "their", "slide", "page"]);
  return new Set(value.toLocaleLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]{2,}/gu)?.filter((token) => !stop.has(token)) ?? []);
}

export function splitPresentationSlides(text: string): { title: string; text: string }[] {
  const source = text.replace(/\r/g, "").trim();
  if (!source) return [];
  const marked = source.split(/(?=^(?:slide|page)\s+\d+\b)/gim).map((part) => part.trim()).filter(Boolean);
  const parts = marked.length > 1 ? marked : source.split(/\n\s*---+\s*\n/).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 1 && (parts[0]?.length ?? 0) > 1100) {
    const paragraphs = (parts[0] ?? "").split(/\n\s*\n/);
    parts.length = 0;
    let current = "";
    for (const paragraph of paragraphs) {
      if (current && current.length + paragraph.length > 900) {
        parts.push(current.trim());
        current = "";
      }
      current += `${paragraph}\n\n`;
    }
    if (current.trim()) parts.push(current.trim());
  }
  return parts.map((part, index) => ({
    title: part.split("\n").find((line) => line.trim())?.replace(/^(?:slide|page)\s+\d+[:.]?\s*/i, "").trim().slice(0, 120) || `Slide ${index + 1}`,
    text: part.slice(0, 5000),
  }));
}

export function matchSlidesToTranscript(
  presentationText: string,
  transcript: string,
  duration: number,
): SlideMatch[] {
  const segments = splitTranscriptSegments(transcript, duration);
  return splitPresentationSlides(presentationText).map((slide, index) => {
    const slideTokens = academicTokens(slide.text);
    let best: { segment: TranscriptSegment; score: number } | undefined;
    for (const segment of segments) {
      const segmentTokens = academicTokens(segment.text);
      const overlap = [...slideTokens].filter((token) => segmentTokens.has(token)).length;
      const score = slideTokens.size ? overlap / Math.sqrt(slideTokens.size * Math.max(segmentTokens.size, 1)) : 0;
      if (!best || score > best.score) best = { segment, score };
    }
    const score = best?.score ?? 0;
    return {
      slideNumber: index + 1,
      title: slide.title,
      text: slide.text,
      topics: slideTopics(slide.text),
      segmentIndex: best?.segment.index ?? null,
      transcriptPassage: best?.segment.text ?? "",
      timestamp: best?.segment.timestamp ?? null,
      timestampApproximate: true,
      confidence: score >= 0.45 ? "high" : score >= 0.18 ? "medium" : "low",
      score: Math.round(score * 100) / 100,
    };
  });
}

/** Keep a requirement as confirmed only when its quoted evidence really appears in the instructions. */
export function confirmAssignmentRequirements(decoded: AssignmentResult, instructions: string): AssignmentResult {
  const haystack = normalizeForSearch(instructions);
  const confirmed = decoded.requirements.filter((item) => haystack.includes(normalizeForSearch(item.evidence)));
  const unconfirmed = decoded.requirements.filter((item) => !haystack.includes(normalizeForSearch(item.evidence)));
  return {
    ...decoded,
    requirements: confirmed,
    unclearInstructions: [
      ...decoded.unclearInstructions,
      ...unconfirmed.map((item) => `Not confirmed word-for-word in the instructions: ${item.requirement}`),
    ],
  };
}

/** Only expressions that literally occur in the lecture text are kept. */
export function expressionsInText<T extends { phrase: string }>(expressions: T[], text: string): T[] {
  const haystack = normalizeForSearch(text);
  return expressions.filter((item) => haystack.includes(normalizeForSearch(item.phrase)));
}
