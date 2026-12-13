import { geminiFetchWithKeys } from "@/lib/gemini-client.server";
import { loadGeminiKeys } from "@/lib/gemini-keys.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

export type GeminiInlineFile = { mimeType: string; data: string };

type GeminiRequest = {
  supabase: SupabaseClient<Database>;
  userId: string;
  prompt: string;
  files?: GeminiInlineFile[];
  temperature?: number;
};

function generatedText(result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const candidates = (result as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates)) return "";
  const first = candidates[0] as { content?: { parts?: unknown } } | undefined;
  if (!first?.content || !Array.isArray(first.content.parts)) return "";
  return first.content.parts.map((part) => {
    if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
      return (part as { text: string }).text;
    }
    return "";
  }).join("");
}

function parseJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(cleaned);
}

export async function askAcademicGemini<T>({
  supabase,
  userId,
  prompt,
  schema,
  files = [],
  temperature = 0.2,
}: GeminiRequest & { schema: z.ZodType<T> }): Promise<T> {
  const geminiKeys = await loadGeminiKeys(supabase, userId);
  const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent";

  async function request(text: string): Promise<unknown> {
    const response = await geminiFetchWithKeys(geminiKeys, url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text }, ...files.map((file) => ({ inline_data: { mime_type: file.mimeType, data: file.data } }))] }],
        generationConfig: { responseMimeType: "application/json", temperature },
      }),
    });
    const result: unknown = await response.json();
    const textResult = generatedText(result);
    if (!textResult) throw new Error("Gemini returned an empty response. Please try again.");
    return parseJson(textResult);
  }

  let generated: unknown;
  try {
    generated = await request(prompt);
  } catch (error) {
    if (error instanceof SyntaxError) {
      generated = await request(`${prompt}\n\nYour previous response was not valid JSON. Return one valid JSON object only.`);
    } else {
      throw error;
    }
  }

  let parsed = schema.safeParse(generated);
  if (parsed.success) return parsed.data;

  const repaired = await request(`You are a strict JSON repair assistant. Repair the generated result so it satisfies the schema requirements in the original task. Preserve supported facts, remove malformed items, and return JSON only.\n\nORIGINAL TASK:\n${prompt.slice(0, 30000)}\n\nGENERATED RESULT:\n${JSON.stringify(generated).slice(0, 30000)}\n\nVALIDATION ISSUES:\n${JSON.stringify(parsed.error.issues.slice(0, 10))}`);
  parsed = schema.safeParse(repaired);
  if (!parsed.success) throw new Error("Gemini returned an incomplete analysis. Please try again.");
  return parsed.data;
}

export function base64ToBytes(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const { OfficeParser } = await import("officeparser");
  const ast = await OfficeParser.parseOffice(bytes, { fileType: "docx" });
  const result = await ast.to("text");
  return String(result.value ?? "").trim();
}

/** A plain-text tutoring reply (Ask Lexi). Uses the same key pool, retries and fallback as every other request. */
export async function askAcademicGeminiChat({
  supabase, userId, system, turns, temperature = 0.4, maxOutputTokens = 1400,
}: {
  supabase: SupabaseClient<Database>;
  userId: string;
  system: string;
  turns: { role: "user" | "model"; text: string }[];
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<{ text: string; usage: { inputTokens: number | null; outputTokens: number | null } }> {
  const geminiKeys = await loadGeminiKeys(supabase, userId);
  const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent";
  const response = await geminiFetchWithKeys(geminiKeys, url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: turns.map((turn) => ({ role: turn.role, parts: [{ text: turn.text }] })),
      generationConfig: { temperature, maxOutputTokens },
    }),
  });
  const result: unknown = await response.json();
  const text = generatedText(result).trim();
  if (!text) throw new Error("Lexi could not write an answer this time. Please try again.");
  const usage = (result as { usageMetadata?: { promptTokenCount?: unknown; candidatesTokenCount?: unknown } } | null)?.usageMetadata;
  const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  return { text, usage: { inputTokens: count(usage?.promptTokenCount), outputTokens: count(usage?.candidatesTokenCount) } };
}
