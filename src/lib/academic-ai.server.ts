import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { decryptApiKey } from "@/lib/api-key-crypto";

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
  const { data: keyRecord, error: keyError } = await supabase
    .from("user_api_keys")
    .select("encrypted_api_key")
    .eq("user_id", userId)
    .eq("provider", "gemini")
    .maybeSingle();
  if (keyError || !keyRecord?.encrypted_api_key) {
    throw new Error("Gemini API key not found. Please connect Gemini in Settings.");
  }
  const apiKey = decryptApiKey(keyRecord.encrypted_api_key);
  const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent";

  async function request(text: string): Promise<unknown> {
    let lastStatus = 0;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text }, ...files.map((file) => ({ inline_data: { mime_type: file.mimeType, data: file.data } }))] }],
            generationConfig: { responseMimeType: "application/json", temperature },
          }),
        });
      } catch {
        if (attempt < 2) continue;
        throw new Error("Gemini is temporarily unavailable. Please try again.");
      }
      lastStatus = response.status;
      if (response.ok) {
        const result: unknown = await response.json();
        const textResult = generatedText(result);
        if (!textResult) throw new Error("Gemini returned an empty response.");
        return parseJson(textResult);
      }
      if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) break;
    }
    console.error("Academic Gemini request failed with status", lastStatus);
    throw new Error("Gemini could not complete this analysis. Please try again.");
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
