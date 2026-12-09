// Browser-safe rules for turning many lectures and presentations into exam material:
// token estimates and budgets, slide-aware sections, batches, grounded analyses,
// the merged course knowledge base and fair question distribution. No keys or network here.
import { FALLBACK_GEMINI_MODEL, PRIMARY_GEMINI_MODEL } from "@/lib/ai-errors";

/** Bump when the analysis prompt or shape changes, so cached analyses are rebuilt. */
export const MATERIAL_ANALYSIS_VERSION = 1;

/**
 * Input windows assumed for the models a request can reach (primary and fallback).
 * They are deliberately conservative; every working budget below is a small part of them.
 */
export const MODEL_INPUT_TOKEN_LIMITS: Record<string, number> = {
  [PRIMARY_GEMINI_MODEL]: 1_000_000,
  [FALLBACK_GEMINI_MODEL]: 1_000_000,
};

/** One request never carries more than this, so it also fits the 90-second request window. */
export const SAFE_REQUEST_TOKENS = 40_000;
/** Instructions, question-type rules and visual rules that surround the material in a prompt. */
export const PROMPT_OVERHEAD_TOKENS = 9_000;
/** Selections up to this size are sent as their original text, exactly as before. */
export const DIRECT_MATERIAL_TOKENS = 16_000;
/** Size of the merged course knowledge base inside the exam prompt. */
export const KNOWLEDGE_TOKENS = 22_000;
/** Size of one analysis batch: small enough to answer quickly and in full detail. */
export const BATCH_TOKENS = 6_000;

export type MaterialKind = "lecture" | "presentation";
export type MaterialSection = { ref: string; text: string; tokens: number };
export type MaterialBatch = { index: number; sections: MaterialSection[]; refs: string[]; tokens: number };
export type MaterialPlan = { signature: string; tokens: number; batches: MaterialBatch[]; problem: string | null };

const CJK = /[\u1100-\u11ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;

/** Estimate without a network call: CJK and Hangul cost about a token per character, other text about 3.5 characters per token. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const dense = text.match(CJK)?.length ?? 0;
  return Math.ceil(dense * 1.1 + (text.length - dense) / 3.5);
}

/** Largest material size one request may carry for a model, after the prompt around it. */
export function materialBudgetFor(model: string): number {
  const window = MODEL_INPUT_TOKEN_LIMITS[model] ?? Math.min(...Object.values(MODEL_INPUT_TOKEN_LIMITS));
  return Math.max(0, Math.min(SAFE_REQUEST_TOKENS, Math.floor(window * 0.5)) - PROMPT_OVERHEAD_TOKENS);
}

/** Stable fingerprint of a text (cyrb53); changes whenever the text changes. */
export function textFingerprint(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const SLIDE_MARKER = /^[\s\-=#*_[(]*(?:slide|page|슬라이드|페이지|слайд|страница)\s*[#:.]?\s*(\d{1,4})\b(.*)$/i;
const RULE_LINE = /^\s*(?:-{3,}|={3,}|\*{3,}|_{3,})\s*$/;
const HEADING = /^#{1,2}\s+\S/;
const CONTINUES = /^(?:[-•*·▪◦‣]|\d+[.)]|e\.g\.|for example|for instance|example:|예[:)]|예를 들어|например)/i;

function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type RawSection = { slide: number | null; text: string };

function markerSections(text: string): RawSection[] {
  const sections: RawSection[] = [];
  let current: RawSection = { slide: null, text: "" };
  const push = () => {
    if (current.text.trim()) sections.push({ slide: current.slide, text: current.text.trim() });
  };
  for (const part of text.split("\f")) {
    push();
    current = { slide: null, text: "" };
    for (const line of part.split("\n")) {
      const marker = line.length <= 70 ? SLIDE_MARKER.exec(line) : null;
      if (marker) {
        push();
        const rest = (marker[2] ?? "").replace(/^[\s:.\-–—)\]]+/, "").trim();
        current = { slide: Number(marker[1]), text: rest ? `${rest}\n` : "" };
      } else if (RULE_LINE.test(line)) {
        push();
        current = { slide: null, text: "" };
      } else if (HEADING.test(line)) {
        push();
        current = { slide: null, text: `${line}\n` };
      } else {
        current.text += `${line}\n`;
      }
    }
  }
  push();
  return sections;
}

/** Blocks are the units that are never cut: paragraphs, or lines when the text has no blank lines. */
function blocksOf(text: string): string[] {
  const paragraphs = text.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  if (paragraphs.length > 1 || text.length < 1800) return paragraphs;
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

function sentencesOf(text: string): string[] {
  const parts = text.match(/[^.!?。！？\n]+(?:[.!?。！？]+["')\]]*|\n|$)\s*/g) ?? [text];
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Pack units into groups under a token limit; a group never ends on a lead-in ("Definition:") or before a continuation. */
function pack(units: string[], limit: number, joiner: string): string[] {
  const groups: string[] = [];
  let current: string[] = [];
  let size = 0;
  units.forEach((unit, index) => {
    const tokens = estimateTokens(unit);
    const previous = current[current.length - 1] ?? "";
    const glued = /[:：]$/.test(previous) || CONTINUES.test(unit);
    if (current.length > 0 && size + tokens > limit && !(glued && size + tokens <= limit * 1.35)) {
      groups.push(current.join(joiner));
      current = [];
      size = 0;
    }
    current.push(unit);
    size += tokens;
    if (index === units.length - 1) groups.push(current.join(joiner));
  });
  return groups;
}

function splitOversized(text: string, limit: number): string[] {
  if (estimateTokens(text) <= limit) return [text];
  const units = blocksOf(text).flatMap((block) => {
    if (estimateTokens(block) <= limit) return [block];
    return sentencesOf(block).flatMap((sentence) => {
      if (estimateTokens(sentence) <= limit) return [sentence];
      // A single run-on with no sentence end: cut between words, never inside one.
      return pack(sentence.split(/(?<=\s)/), limit, "");
    });
  });
  return pack(units, limit, "\n");
}

/**
 * Split a material into sections that keep their slide reference. Slide or page markers,
 * page breaks, rules and headings start a section; otherwise paragraphs are grouped.
 * Lines repeated on most slides (headers, footers) and exact duplicate sections are removed.
 */
export function splitIntoSections(raw: string, sectionTokens = 450): MaterialSection[] {
  const text = tidy(raw ?? "");
  if (!text) return [];
  const marked = markerSections(text);
  let sections: { ref: string; text: string }[];
  if (marked.length >= 2) {
    sections = marked.map((section, index) => ({
      ref: section.slide !== null ? `slide ${section.slide}` : `section ${index + 1}`,
      text: section.text,
    }));
  } else {
    sections = pack(blocksOf(text), sectionTokens, "\n\n").map((group, index) => ({ ref: `section ${index + 1}`, text: group }));
  }

  // Headers and footers: the same short line on many sections is kept once.
  let repeated = new Set<string>();
  if (sections.length >= 4) {
    const counts = new Map<string, number>();
    for (const section of sections) {
      for (const line of new Set(section.text.split("\n").map((value) => value.trim()))) {
        if (line.length >= 3 && line.length <= 80) counts.set(line, (counts.get(line) ?? 0) + 1);
      }
    }
    const threshold = Math.max(4, Math.ceil(sections.length * 0.4));
    repeated = new Set([...counts].filter(([, count]) => count >= threshold).map(([line]) => line));
    if (repeated.size > 0) {
      const seen = new Set<string>();
      sections = sections.map((section) => ({
        ref: section.ref,
        text: section.text
          .split("\n")
          .filter((value) => {
            const line = value.trim();
            if (!repeated.has(line)) return true;
            if (seen.has(line)) return false;
            seen.add(line);
            return true;
          })
          .join("\n")
          .trim(),
      }));
    }
  }

  const seenText = new Set<string>();
  const result: MaterialSection[] = [];
  for (const section of sections) {
    const body = section.text.trim();
    // Two slides with the same content are one section, whatever header they carry.
    const key = body.split("\n").filter((line) => !repeated.has(line.trim())).join(" ").toLocaleLowerCase().replace(/\s+/g, " ").trim();
    if (!body || (key.length >= 40 && seenText.has(key))) continue;
    seenText.add(key);
    for (const piece of splitOversized(body, BATCH_TOKENS)) {
      result.push({ ref: section.ref, text: piece, tokens: estimateTokens(piece) });
    }
  }
  return result;
}

/** Consecutive sections are packed into batches under the token budget; a section is never divided here. */
export function buildBatches(sections: MaterialSection[], budget = BATCH_TOKENS): MaterialBatch[] {
  const batches: MaterialBatch[] = [];
  let current: MaterialSection[] = [];
  let size = 0;
  const flush = () => {
    if (current.length === 0) return;
    batches.push({ index: batches.length, sections: current, refs: [...new Set(current.map((section) => section.ref))], tokens: size });
    current = [];
    size = 0;
  };
  for (const section of sections) {
    if (current.length > 0 && size + section.tokens > budget) flush();
    current.push(section);
    size += section.tokens;
  }
  flush();
  return batches;
}

export function renderBatch(batch: MaterialBatch): string {
  return batch.sections.map((section) => `[${section.ref}]\n${section.text}`).join("\n\n");
}

/** Plan one material: its batches, its size and a clear reason when it cannot be used. */
export function planMaterial(text: string | null | undefined, kind: MaterialKind): MaterialPlan {
  const raw = (text ?? "").trim();
  const name = kind === "lecture" ? "This lecture has no transcript" : "No text could be read from this file";
  if (!raw) return { signature: "", tokens: 0, batches: [], problem: `${name}.` };
  const letters = raw.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  if (letters < 60) return { signature: "", tokens: 0, batches: [], problem: "It contains too little text to create questions from." };
  if (letters / raw.replace(/\s/g, "").length < 0.35) {
    return { signature: "", tokens: 0, batches: [], problem: "Its text could not be read correctly (the file may be scanned or contain only images)." };
  }
  const batches = buildBatches(splitIntoSections(raw));
  const tokens = batches.reduce((total, batch) => total + batch.tokens, 0);
  return {
    signature: `v${MATERIAL_ANALYSIS_VERSION}-${BATCH_TOKENS}-${raw.length}-${textFingerprint(raw)}`,
    tokens,
    batches,
    problem: batches.length === 0 ? "It contains too little text to create questions from." : null,
  };
}

/* ---------- Batch analysis ---------- */

export type AnalysedConcept = {
  name: string;
  definition: string;
  details: string;
  formulas: string[];
  examples: string[];
  refs: string[];
  importance: number;
};
export type AnalysedGrammar = { pattern: string; meaning: string; formation: string; usage: string; sourceEvidence: string };
export type BatchAnalysis = {
  language: string;
  topics: string[];
  concepts: AnalysedConcept[];
  facts: { statement: string; ref: string }[];
  relationships: { from: string; to: string; label: string }[];
  grammar: AnalysedGrammar[];
  examTopics: string[];
};

export const batchAnalysisInstructions = `Return JSON only:
{"language":"English|Korean|Russian|Chinese|Japanese|Mongolian|Vietnamese","topics":["main topic"],"concepts":[{"name":"term exactly as written in the material","definition":"what it means, from the material","details":"conditions, mechanism, steps, table values or distinctions that matter","formulas":["formula exactly as written"],"examples":["example given in the material"],"refs":["slide 3"],"importance":3,"evidence":"short phrase copied from the material"}],"facts":[{"statement":"important fact, number, date or rule","ref":"slide 3"}],"relationships":[{"from":"concept","to":"concept","label":"causes | is part of | contrasts with | is an example of | is applied in"}],"grammar":[{"pattern":"...","meaning":"...","formation":"...","usage":"...","evidence":"..."}],"examTopics":["specific thing a lecturer could examine"]}
Rules: use only what this material states; never add outside knowledge. Keep every definition, formula, table value and example that matters, in the material's own language. "refs" must be the bracketed labels shown above the text they come from. importance is 3 for central ideas, 2 for supporting ideas, 1 for minor details. Fill "grammar" only for language courses; otherwise return []. Skip administration, greetings, page furniture and decorative text.`;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
function asText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function asList(value: unknown, max: number, count: number): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => asText(item, max)).filter(Boolean))].slice(0, count);
}
function flat(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
}
function words(value: string): string[] {
  return flat(value).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2);
}

/** A concept is kept only when its name, or most of its quoted evidence, is really in the material. */
export function isSupportedByText(name: string, evidence: string, materialText: string): boolean {
  const haystack = flat(materialText);
  if (name && haystack.includes(flat(name))) return true;
  const evidenceWords = words(evidence);
  if (evidenceWords.length < 3) return false;
  const present = evidenceWords.filter((word) => haystack.includes(word)).length;
  return present / evidenceWords.length >= 0.6;
}

/**
 * Validate one analysis. With a batch, references outside the batch are dropped and
 * concepts the text does not support are removed. Returns null when nothing usable remains.
 */
export function normalizeBatchAnalysis(raw: unknown, batch?: MaterialBatch): BatchAnalysis | null {
  const source = asRecord(raw);
  if (!source) return null;
  const materialText = batch ? renderBatch(batch) : null;
  const allowedRefs = batch ? new Map(batch.refs.map((ref) => [flat(ref), ref])) : null;
  const cleanRefs = (value: unknown): string[] => {
    const refs = asList(value, 40, 6);
    if (!allowedRefs) return refs;
    return [...new Set(refs.flatMap((ref) => allowedRefs.get(flat(ref).replace(/^\[|\]$/g, "")) ?? []))];
  };

  const concepts: AnalysedConcept[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(source["concepts"]) ? source["concepts"] : []) {
    const entry = asRecord(item);
    const name = asText(entry?.["name"], 120);
    const definition = asText(entry?.["definition"], 500);
    if (!entry || !name || !definition) continue;
    const key = conceptKey(name);
    if (!key || seen.has(key)) continue;
    if (materialText !== null && !isSupportedByText(name, asText(entry["evidence"], 300), materialText)) continue;
    seen.add(key);
    const importance = Number(entry["importance"]);
    concepts.push({
      name,
      definition,
      details: asText(entry["details"], 600),
      formulas: asList(entry["formulas"], 200, 5),
      examples: asList(entry["examples"], 300, 3),
      refs: cleanRefs(entry["refs"]),
      importance: Number.isFinite(importance) ? Math.min(3, Math.max(1, Math.round(importance))) : 2,
    });
    if (concepts.length >= 40) break;
  }

  const facts = (Array.isArray(source["facts"]) ? source["facts"] : []).flatMap((item) => {
    const entry = asRecord(item);
    const statement = asText(entry?.["statement"], 300);
    return statement ? [{ statement, ref: cleanRefs([entry?.["ref"]])[0] ?? "" }] : [];
  }).slice(0, 25);

  const relationships = (Array.isArray(source["relationships"]) ? source["relationships"] : []).flatMap((item) => {
    const entry = asRecord(item);
    const from = asText(entry?.["from"], 120);
    const to = asText(entry?.["to"], 120);
    return from && to && conceptKey(from) !== conceptKey(to) ? [{ from, to, label: asText(entry?.["label"], 60) || "is related to" }] : [];
  }).slice(0, 25);

  const grammar = (Array.isArray(source["grammar"]) ? source["grammar"] : []).flatMap((item) => {
    const entry = asRecord(item);
    const pattern = asText(entry?.["pattern"], 120);
    const meaning = asText(entry?.["meaning"], 300);
    const sourceEvidence = asText(entry?.["evidence"] ?? entry?.["sourceEvidence"], 300);
    if (!pattern || !meaning) return [];
    if (materialText !== null && !isSupportedByText(pattern, sourceEvidence, materialText)) return [];
    return [{ pattern, meaning, formation: asText(entry?.["formation"], 300), usage: asText(entry?.["usage"], 300), sourceEvidence }];
  }).slice(0, 20);

  if (concepts.length === 0 && facts.length === 0 && grammar.length === 0) return null;
  return {
    language: asText(source["language"], 20),
    topics: asList(source["topics"], 120, 12),
    concepts,
    facts,
    relationships,
    grammar,
    examTopics: asList(source["examTopics"], 200, 12),
  };
}

/* ---------- Unified course knowledge base ---------- */

export type AnalysedSource = { key: string; kind: MaterialKind; title: string; batches: BatchAnalysis[] };
export type ConceptVariant = { definition: string; details: string; label: string; refs: string[] };
export type KnowledgeConcept = {
  key: string;
  name: string;
  importance: number;
  variants: ConceptVariant[];
  formulas: string[];
  examples: string[];
  sources: { label: string; refs: string[] }[];
};
export type KnowledgeSource = {
  label: string;
  key: string;
  kind: MaterialKind;
  title: string;
  topics: string[];
  facts: { statement: string; ref: string }[];
  weight: number;
};
export type KnowledgeBase = {
  sources: KnowledgeSource[];
  concepts: KnowledgeConcept[];
  connections: string[];
  grammar: AnalysedGrammar[];
  examTopics: string[];
  language: string;
};

export function conceptKey(name: string): string {
  return name.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function similarity(a: string, b: string): number {
  const left = new Set(words(a));
  const right = new Set(words(b));
  if (left.size === 0 || right.size === 0) return flat(a) === flat(b) ? 1 : 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
}

function union(target: string[], extra: string[], max: number): string[] {
  const keys = new Set(target.map(flat));
  for (const value of extra) {
    if (target.length >= max) break;
    if (!keys.has(flat(value))) {
      keys.add(flat(value));
      target.push(value);
    }
  }
  return target;
}

const refText = (refs: string[]) => (refs.length ? ` (${refs.slice(0, 4).join(", ")})` : "");

/**
 * Merge every analysed batch into one course knowledge base. The same concept from
 * several materials becomes one entry that remembers each source and slide; explanations
 * that really differ are kept side by side instead of being overwritten.
 */
export function buildKnowledgeBase(analysed: AnalysedSource[]): KnowledgeBase {
  const sources: KnowledgeSource[] = [];
  const concepts = new Map<string, KnowledgeConcept>();
  const links: { from: string; to: string; label: string; source: string }[] = [];
  const grammar: AnalysedGrammar[] = [];
  const grammarKeys = new Set<string>();
  const topicLists: string[][] = [];
  const votes = new Map<string, number>();

  analysed.forEach((item, position) => {
    const label = `S${position + 1}`;
    const source: KnowledgeSource = { label, key: item.key, kind: item.kind, title: item.title, topics: [], facts: [], weight: 0 };
    const examTopics: string[] = [];
    for (const batch of item.batches) {
      if (batch.language) votes.set(batch.language, (votes.get(batch.language) ?? 0) + 1);
      union(source.topics, batch.topics, 12);
      union(examTopics, batch.examTopics, 12);
      for (const fact of batch.facts) {
        if (!source.facts.some((existing) => similarity(existing.statement, fact.statement) >= 0.8)) source.facts.push(fact);
      }
      for (const entry of batch.grammar) {
        const key = conceptKey(entry.pattern);
        if (key && !grammarKeys.has(key)) {
          grammarKeys.add(key);
          grammar.push(entry);
        }
      }
      for (const link of batch.relationships) links.push({ ...link, source: label });
      for (const concept of batch.concepts) {
        const key = conceptKey(concept.name);
        const variant: ConceptVariant = { definition: concept.definition, details: concept.details, label, refs: [...concept.refs] };
        const existing = concepts.get(key);
        if (!existing) {
          concepts.set(key, {
            key,
            name: concept.name,
            importance: concept.importance,
            variants: [variant],
            formulas: [...concept.formulas],
            examples: [...concept.examples],
            sources: [{ label, refs: [...concept.refs] }],
          });
          continue;
        }
        existing.importance = Math.max(existing.importance, concept.importance);
        union(existing.formulas, concept.formulas, 6);
        union(existing.examples, concept.examples, 4);
        const sameSource = existing.sources.find((entry) => entry.label === label);
        if (sameSource) union(sameSource.refs, concept.refs, 8);
        else existing.sources.push({ label, refs: [...concept.refs] });
        const match = existing.variants.find((entry) => similarity(entry.definition, concept.definition) >= 0.6);
        if (match) {
          if (match.label === label) union(match.refs, concept.refs, 8);
          if (concept.details && !match.details) match.details = concept.details;
        } else if (existing.variants.length < 3) {
          existing.variants.push(variant);
        }
      }
    }
    topicLists.push(examTopics);
    sources.push(source);
  });

  const list = [...concepts.values()];
  for (const concept of list) {
    if (concept.sources.length > 1) concept.importance += 1;
    const home = sources.find((source) => source.label === concept.sources[0]?.label);
    if (home) home.weight += concept.importance;
  }
  for (const source of sources) source.weight += source.facts.length * 0.5;

  const connections: string[] = [];
  for (const concept of list.filter((entry) => entry.sources.length > 1).sort((a, b) => b.importance - a.importance)) {
    const places = concept.sources.map((entry) => `${entry.label}${refText(entry.refs)}`).join(" and ");
    connections.push(`"${concept.name}" is taught in ${places}${concept.variants.length > 1 ? "; the explanations differ and both are given above" : ""}.`);
  }
  const seenLinks = new Set<string>();
  for (const link of links) {
    const from = concepts.get(conceptKey(link.from));
    const to = concepts.get(conceptKey(link.to));
    if (!from || !to) continue;
    const fromLabels = from.sources.map((entry) => entry.label);
    const toLabels = to.sources.map((entry) => entry.label);
    const crosses = toLabels.some((label) => !fromLabels.includes(label)) || fromLabels.some((label) => !toLabels.includes(label));
    const key = `${from.key}>${to.key}`;
    if (!crosses || seenLinks.has(key)) continue;
    seenLinks.add(key);
    connections.push(`"${from.name}" (${fromLabels.join(", ")}) ${link.label} "${to.name}" (${toLabels.join(", ")}), stated in ${link.source}.`);
  }

  // Exam topics are interleaved so no material's topics crowd out another's.
  const examTopics: string[] = [];
  for (let round = 0; round < 12 && examTopics.length < 60; round += 1) {
    for (const topics of topicLists) {
      const topic = topics[round];
      if (topic) union(examTopics, [topic], 60);
    }
  }

  const language = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  return { sources, concepts: list, connections: connections.slice(0, 40), grammar: grammar.slice(0, 100), examTopics, language };
}

function shares(sources: KnowledgeSource[], total: number): number[] {
  const weight = sources.reduce((sum, source) => sum + source.weight, 0);
  // Half is shared equally and half follows academic weight, so a short lecture is never squeezed out.
  return sources.map((source) => total * (0.5 / sources.length + (weight > 0 ? (0.5 * source.weight) / weight : 0.5 / sources.length)));
}

function conceptLine(concept: KnowledgeConcept, labelOf: string): string {
  const first = concept.variants[0];
  if (!first) return "";
  const here = concept.sources.find((entry) => entry.label === labelOf) ?? concept.sources[0];
  let line = `- ${concept.name}${refText(here?.refs ?? [])}: ${first.definition}`;
  if (first.details) line += ` ${first.details}`;
  if (concept.formulas.length) line += ` Formulas: ${concept.formulas.join("; ")}.`;
  if (concept.examples.length) line += ` Examples: ${concept.examples.join("; ")}.`;
  for (const other of concept.variants.slice(1)) {
    line += ` ${other.label}${refText(other.refs)} explains it differently: ${other.definition}${other.details ? ` ${other.details}` : ""}`;
  }
  return line;
}

export type RenderedKnowledge = { text: string; includedConcepts: number; omittedConcepts: number };

/**
 * Write the knowledge base for the exam prompt inside a token budget. Every source gets
 * its own share; inside a source the most important concepts come first, and what does
 * not fit is counted so the student can be told, never dropped unnoticed.
 */
export function renderKnowledge(base: KnowledgeBase, budget = KNOWLEDGE_TOKENS): RenderedKnowledge {
  const connectionBudget = base.connections.length ? budget * 0.12 : 0;
  const perSource = shares(base.sources, budget - connectionBudget);
  const chosen = base.sources.map(() => [] as string[]);
  const waiting = base.sources.map((source) =>
    base.concepts.filter((concept) => concept.sources[0]?.label === source.label).sort((a, b) => b.importance - a.importance),
  );
  const used = base.sources.map((source) => estimateTokens(`${source.title} ${source.topics.join("; ")}`) + 20);
  let included = 0;

  const fill = (limitOf: (index: number) => number) => {
    let progressed = true;
    while (progressed) {
      progressed = false;
      base.sources.forEach((source, index) => {
        const next = waiting[index]?.[0];
        if (!next) return;
        const line = conceptLine(next, source.label);
        const cost = estimateTokens(line) + 1;
        if ((used[index] ?? 0) + cost > limitOf(index)) return;
        waiting[index]?.shift();
        chosen[index]?.push(line);
        used[index] = (used[index] ?? 0) + cost;
        included += 1;
        progressed = true;
      });
    }
  };
  fill((index) => perSource[index] ?? 0);
  // Budget a short source did not need goes to the others, one concept at a time.
  const spare = () => budget - connectionBudget - used.reduce((sum, value) => sum + value, 0);
  fill((index) => (used[index] ?? 0) + Math.max(0, spare()));

  const parts = base.sources.map((source, index) => {
    const lines = [`SOURCE ${source.label}: "${source.title}" (${source.kind})`];
    if (source.topics.length) lines.push(`Topics: ${source.topics.join("; ")}`);
    lines.push(...(chosen[index] ?? []));
    let room = Math.max(0, (perSource[index] ?? 0) - (used[index] ?? 0)) + Math.max(0, spare()) / base.sources.length;
    for (const fact of source.facts) {
      const line = `- Fact${fact.ref ? ` (${fact.ref})` : ""}: ${fact.statement}`;
      const cost = estimateTokens(line) + 1;
      if (cost > room) break;
      room -= cost;
      lines.push(line);
    }
    return lines.join("\n");
  });

  if (base.connections.length) {
    const lines = ["CONNECTIONS BETWEEN SOURCES:"];
    let room = connectionBudget;
    for (const connection of base.connections) {
      const cost = estimateTokens(connection) + 2;
      if (cost > room) break;
      room -= cost;
      lines.push(`- ${connection}`);
    }
    if (lines.length > 1) parts.push(lines.join("\n"));
  }

  return {
    text: parts.join("\n\n"),
    includedConcepts: included,
    omittedConcepts: waiting.reduce((sum, list) => sum + list.length, 0),
  };
}

/** Share the questions between sources: at least one each when there are enough questions, the rest by academic weight. */
export function allocateQuestions(base: KnowledgeBase, count: number): { label: string; title: string; count: number }[] {
  const sources = base.sources;
  if (sources.length === 0 || count <= 0) return [];
  const result = sources.map((source) => ({ label: source.label, title: source.title, count: 0 }));
  const order = sources.map((source, index) => ({ index, weight: source.weight })).sort((a, b) => b.weight - a.weight);
  let left = count;
  if (count >= sources.length) {
    for (const entry of result) entry.count = 1;
    left -= sources.length;
  }
  const exact = shares(sources, left);
  const floors = exact.map((value) => Math.floor(value));
  if (count < sources.length) floors.fill(0);
  floors.forEach((value, index) => {
    const entry = result[index];
    if (entry) entry.count += value;
  });
  left -= floors.reduce((sum, value) => sum + value, 0);
  const byRemainder = count < sources.length
    ? order
    : order.slice().sort((a, b) => ((exact[b.index] ?? 0) % 1) - ((exact[a.index] ?? 0) % 1));
  for (let step = 0; step < left; step += 1) {
    const entry = result[byRemainder[step % byRemainder.length]?.index ?? 0];
    if (entry) entry.count += 1;
  }
  return result;
}

/** The targets the existing exam prompts expect, taken from every source in turn. */
export function blueprintFromKnowledge(base: KnowledgeBase) {
  const queues = base.sources.map((source) =>
    base.concepts.filter((concept) => concept.sources[0]?.label === source.label).sort((a, b) => b.importance - a.importance),
  );
  const vocabulary: { item: string; meaning: string; notes: string; sourceEvidence: string }[] = [];
  for (let round = 0; vocabulary.length < 100; round += 1) {
    let any = false;
    for (const queue of queues) {
      const concept = queue[round];
      if (!concept || vocabulary.length >= 100) continue;
      any = true;
      const first = concept.variants[0];
      vocabulary.push({
        item: concept.name,
        meaning: first?.definition ?? "",
        notes: [first?.details ?? "", ...concept.formulas].filter(Boolean).join(" ").slice(0, 400),
        sourceEvidence: concept.sources.map((entry) => `${entry.label}${refText(entry.refs)}`).join(", "),
      });
    }
    if (!any) break;
  }
  return { vocabulary, grammar: base.grammar, learningPriorities: base.examTopics };
}

/** Turn "S3 slide 4" from a generated question into "Week 3.pptx — slide 4"; unknown sources are dropped. */
export function resolveSourceRefs(refs: string[], titles: Record<string, string>): string[] {
  const result: string[] = [];
  for (const ref of refs) {
    const match = /^\s*\[?(S\d+)\]?[\s,:;()\-–—]*(.*?)\)?\s*$/i.exec(ref);
    const title = match ? titles[(match[1] ?? "").toUpperCase()] : undefined;
    if (!match || !title) continue;
    const place = (match[2] ?? "").trim();
    const value = place ? `${title} — ${place}` : title;
    if (!result.includes(value)) result.push(value);
    if (result.length >= 4) break;
  }
  return result;
}
