import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { askAcademicGemini } from "@/lib/academic-ai.server";
import type { AiFailureKind } from "@/lib/ai-errors";
import { GeminiRequestError } from "@/lib/gemini-client.server";
import { imageRequestSchema, imageVisualSchema, isAllowedImageUrl, isFreeLicense, type ImageRequest, type ImageVisual } from "@/lib/visual-engine";

/**
 * Licensed image retrieval for the Visual Content Engine.
 * Searches Wikimedia Commons first and Openverse second (both free, no key),
 * keeps only free licences, and asks Gemini to look at each candidate before it
 * is accepted. Nothing is returned when no candidate clearly fits.
 */

type Candidate = {
  url: string; pageUrl: string; title: string; description: string; author: string;
  license: string; licenseUrl: string; attributionRequired: boolean; mimeType: string;
  provider: "Wikimedia Commons" | "Openverse";
};
type Context = { supabase: SupabaseClient<Database>; userId: string; sleep?: (ms: number) => Promise<void> };

const agent = { "User-Agent": "LexiBridge/1.0 (academic study app; licensed image lookup)", Accept: "application/json" };
const plain = (value: unknown): string =>
  typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim() : "";
const field = (meta: Record<string, unknown>, key: string): string => plain((meta[key] as { value?: unknown } | undefined)?.value);

async function getJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { headers: agent, signal: controller.signal });
    if (!response.ok) throw new Error(`Image search answered ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timer); }
}

export function parseCommonsResults(json: unknown): Candidate[] {
  const pages = (json as { query?: { pages?: Record<string, unknown> } } | null)?.query?.pages;
  if (!pages || typeof pages !== "object") return [];
  return Object.values(pages)
    .map((page) => page as { title?: string; index?: number; imageinfo?: { thumburl?: string; url?: string; descriptionurl?: string; mime?: string; extmetadata?: Record<string, unknown> }[] })
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap((page) => {
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata ?? {};
      const url = info?.thumburl ?? info?.url ?? "";
      const license = field(meta, "LicenseShortName");
      const mimeType = info?.mime ?? "";
      if (!info?.descriptionurl || !isAllowedImageUrl(url) || !isFreeLicense(license) || !["image/jpeg", "image/png"].includes(mimeType)) return [];
      return [{
        url, pageUrl: info.descriptionurl, mimeType,
        title: (field(meta, "ObjectName") || plain(page.title).replace(/^File:/, "").replace(/\.[a-z]+$/i, "")).slice(0, 160),
        description: field(meta, "ImageDescription").slice(0, 400),
        author: field(meta, "Artist").slice(0, 200),
        license: license.slice(0, 80), licenseUrl: field(meta, "LicenseUrl").slice(0, 300),
        attributionRequired: field(meta, "AttributionRequired").toLowerCase() !== "false" && !/^(cc0|public domain|pd)/i.test(license),
        provider: "Wikimedia Commons" as const,
      }];
    });
}

export function parseOpenverseResults(json: unknown): Candidate[] {
  const results = (json as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((item) => {
    const row = item as Record<string, unknown>;
    const url = plain(row["url"]);
    const license = `${plain(row["license"])}${row["license_version"] ? ` ${plain(row["license_version"])}` : ""}`.trim();
    const pageUrl = plain(row["foreign_landing_url"]);
    const type = /\.png(\?|$)/i.test(url) ? "image/png" : "image/jpeg";
    if (!isAllowedImageUrl(url) || !pageUrl.startsWith("https://") || !isFreeLicense(license)) return [];
    const short = plain(row["license"]).toLowerCase();
    return [{
      url, pageUrl, mimeType: type, title: plain(row["title"]).slice(0, 160), description: "",
      author: plain(row["creator"]).slice(0, 200),
      license: (short === "cc0" || short === "pdm" ? license : `CC ${license}`).toUpperCase().slice(0, 80),
      licenseUrl: plain(row["license_url"]).slice(0, 300),
      attributionRequired: short !== "cc0" && short !== "pdm",
      provider: "Openverse" as const,
    }];
  });
}

async function searchCommons(query: string): Promise<Candidate[]> {
  const params = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrsearch: `${query} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "8",
    prop: "imageinfo", iiprop: "url|mime|extmetadata", iiurlwidth: "800",
  });
  return parseCommonsResults(await getJson(`https://commons.wikimedia.org/w/api.php?${params.toString()}`));
}
async function searchOpenverse(query: string): Promise<Candidate[]> {
  const params = new URLSearchParams({ q: query, license: "cc0,pdm,by,by-sa", page_size: "8", mature: "false" });
  return parseOpenverseResults(await getJson(`https://api.openverse.org/v1/images/?${params.toString()}`));
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(binary);
}

const verdictSchema = z.object({ relevant: z.boolean(), revealsAnswer: z.boolean().default(false) });

/** Gemini looks at the actual picture; a candidate is used only when it clearly shows what the question needs. */
async function confirmsQuestion(context: Context, candidate: Candidate, request: ImageRequest, question: string): Promise<boolean> {
  const response = await fetch(candidate.url, { headers: { "User-Agent": agent["User-Agent"] } });
  if (!response.ok) return false;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 3_000_000) return false;
  const verdict = await askAcademicGemini({
    supabase: context.supabase, userId: context.userId, schema: verdictSchema, temperature: 0,
    files: [{ mimeType: candidate.mimeType, data: toBase64(bytes) }],
    prompt: `You check whether a photograph may illustrate a university exam question. Be strict.
QUESTION: ${question}
THE IMAGE MUST SHOW: ${request.mustShow}
IMAGE LIBRARY TITLE: ${candidate.title}
IMAGE LIBRARY DESCRIPTION: ${candidate.description}
Set "relevant" to true only if the attached image clearly and unambiguously shows this, is of usable quality, and a student could use it to answer the question. If you are unsure, answer false.
Set "revealsAnswer" to true if visible text or labels inside the image give away the answer.
Return JSON only: {"relevant":true,"revealsAnswer":false}`,
  });
  return verdict.relevant && !verdict.revealsAnswer;
}

/** Returns a licence-checked, relevance-checked image, or null. Never returns a loosely related image. */
export async function resolveImageRequest(context: Context, raw: unknown, question: string): Promise<ImageVisual | null> {
  const pace = newPace();
  const image = await findImage(context, raw, question, pace);
  // Nothing was decided about the photo: the caller pauses and asks again rather than reporting "no match".
  if (!image && pace.stopped) throw pace.stopped;
  return image;
}

export const PHOTO_CHECK_GAP_MS = 1_500;
const realSleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
type Pace = { checks: number; stopped: GeminiRequestError | null };
const newPace = (): Pace => ({ checks: 0, stopped: null });

function stopsPhotoChecks(kind: AiFailureKind): boolean {
  return isShortPhotoLimit(kind) || kind === "quota" || kind === "keys_exhausted" || kind === "invalid_key" || kind === "permission";
}
function isShortPhotoLimit(kind: AiFailureKind): boolean {
  return kind === "rate_limited" || kind === "overloaded";
}

async function findImage(context: Context, raw: unknown, question: string, pace: Pace): Promise<ImageVisual | null> {
  const request = imageRequestSchema.safeParse(raw);
  if (!request.success) return null;
  let candidates: Candidate[] = [];
  try { candidates = await searchCommons(request.data.query); } catch (error) { console.error("Wikimedia Commons search failed:", error instanceof Error ? error.message : "unknown"); }
  if (candidates.length === 0) {
    try { candidates = await searchOpenverse(request.data.query); } catch (error) { console.error("Openverse search failed:", error instanceof Error ? error.message : "unknown"); }
  }
  for (const candidate of candidates.slice(0, 3)) {
    let accepted = false;
    // Photo checks are extra Gemini requests: they are spaced out instead of sent back to back.
    if (pace.checks > 0) await (context.sleep ?? realSleep)(PHOTO_CHECK_GAP_MS);
    pace.checks += 1;
    try { accepted = await confirmsQuestion(context, candidate, request.data, question); } catch (error) {
      console.error("Image relevance check failed:", error instanceof Error ? error.message : "unknown");
      // A limit, a used-up quota or a rejected key fails every further check too: stop asking instead of dropping photos one by one.
      if (error instanceof GeminiRequestError && stopsPhotoChecks(error.kind)) {
        pace.stopped = error;
        return null;
      }
    }
    if (!accepted) continue;
    const image = imageVisualSchema.safeParse({
      kind: "image", title: request.data.title || "Photograph for this question",
      url: candidate.url, pageUrl: candidate.pageUrl, author: candidate.author, license: candidate.license,
      licenseUrl: candidate.licenseUrl, attributionRequired: candidate.attributionRequired, provider: candidate.provider,
      alt: request.data.title || "Photograph for this question", caption: "",
    });
    if (image.success) return image.data;
  }
  return null;
}

/**
 * Prepares raw AI questions before validation: an image request becomes a checked
 * image or an invalid visual (so the question is dropped), and an image the model
 * tried to supply by itself is always discarded.
 */
export async function resolveQuestionImages(context: Context, questions: unknown[], limit = 2): Promise<PhotoOutcome> {
  let used = 0;
  let deferred = 0;
  const pendingQuestions: Record<string, unknown>[] = [];
  const pace = newPace();
  for (const item of questions) {
    if (!item || typeof item !== "object") continue;
    const question = item as Record<string, unknown>;
    const kind = (question["visual"] as { kind?: unknown } | null | undefined)?.kind;
    if (kind === "image") { question["visual"] = { kind: "rejected" }; continue; }
    if (kind !== "image_request") continue;
    const text = typeof question["question"] === "string" ? question["question"] : "";
    // After a limit no further check is sent; those questions are counted so the caller can ask for them again after a pause.
    const image = used < limit && !pace.stopped ? await findImage(context, question["visual"], text, pace) : null;
    if (!image && pace.stopped && isShortPhotoLimit(pace.stopped.kind)) {
      deferred += 1;
      pendingQuestions.push(structuredClone(question));
    }
    used += 1;
    question["visual"] = image ?? { kind: "rejected" };
  }
  return { deferred, waitMs: pace.stopped?.retryAfterMs ?? null, pendingQuestions, failureMessage: pace.stopped?.message ?? null };
}

/** `deferred` photo questions were not decided because Gemini asked for a pause. */
export type PhotoOutcome = { deferred: number; waitMs: number | null; pendingQuestions: Record<string, unknown>[]; failureMessage: string | null };
