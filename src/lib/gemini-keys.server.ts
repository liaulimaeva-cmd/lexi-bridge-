// Server side of the student's Gemini keys: owner-scoped reads and writes of the
// encrypted keys, the one-time import of a key saved before multiple keys existed,
// and the key pool every Gemini request uses. Secrets never leave this module in a response.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { classifyGeminiFailure } from "@/lib/ai-errors";
import { decryptApiKey } from "@/lib/api-key-crypto";
import { GEMINI_KEY_MISSING, type GeminiKeyPool, type PoolKey } from "@/lib/gemini-client.server";
import { displayStatus, isResting, maskKey, sharedQuotaWith, type GeminiKeyState, type GeminiKeyStatus } from "@/lib/gemini-keys";

type Client = SupabaseClient<Database>;
type Row = Database["public"]["Tables"]["gemini_api_keys"]["Row"];

const statuses: GeminiKeyStatus[] = ["ok", "quota_exhausted", "rate_limited", "invalid", "permission"];

export function hintOf(secret: string): string {
  return secret.length >= 12 ? secret.slice(-4) : "";
}

function toState(row: Row): GeminiKeyState & { lastSuccessAt: string | null } {
  return {
    id: row.id,
    label: row.label,
    projectLabel: row.project_label,
    detectedProject: row.detected_project,
    isPrimary: row.is_primary,
    enabled: row.enabled,
    status: statuses.find((status) => status === row.status) ?? "ok",
    unavailableUntil: row.unavailable_until,
    position: row.position,
    createdAt: row.created_at,
    lastSuccessAt: row.last_success_at,
  };
}

function tryDecrypt(value: string): string | null {
  try {
    return decryptApiKey(value);
  } catch {
    return null;
  }
}

/** The student's key rows. A key saved before multiple keys existed is brought in once as "Primary". */
export async function readKeyRows(supabase: Client, userId: string): Promise<Row[]> {
  const read = () => supabase.from("gemini_api_keys").select("*").eq("user_id", userId).order("position").order("created_at");
  let { data, error } = await read();
  if (error) {
    console.error("Could not read Gemini keys:", error.message);
    throw new Error("Could not load your Gemini keys. Please try again.");
  }
  if (!data || data.length === 0) {
    const { data: legacy } = await supabase
      .from("user_api_keys")
      .select("encrypted_api_key, created_at")
      .eq("user_id", userId)
      .eq("provider", "gemini")
      .maybeSingle();
    if (!legacy?.encrypted_api_key) return [];
    const secret = tryDecrypt(legacy.encrypted_api_key);
    const { error: insertError } = await supabase.from("gemini_api_keys").insert({
      user_id: userId,
      label: "Primary",
      encrypted_api_key: legacy.encrypted_api_key,
      key_hint: secret ? hintOf(secret) : "",
      is_primary: true,
    });
    if (insertError) console.error("Could not bring in the saved Gemini key:", insertError.message);
    ({ data, error } = await read());
    if (error || !data) return [];
  }
  // Copied keys have no masked ending yet: fill it in once.
  for (const row of data) {
    if (row.key_hint) continue;
    const secret = tryDecrypt(row.encrypted_api_key);
    const hint = secret ? hintOf(secret) : "";
    if (!hint) continue;
    row.key_hint = hint;
    await supabase.from("gemini_api_keys").update({ key_hint: hint }).eq("id", row.id).eq("user_id", userId);
  }
  return data;
}

export async function readFailover(supabase: Client, userId: string): Promise<boolean> {
  const { data } = await supabase.from("gemini_key_settings").select("auto_failover").eq("user_id", userId).maybeSingle();
  return data?.auto_failover ?? true;
}

/** The pool a Gemini request uses. Throws the "connect Gemini" message when the student has no key. */
export async function loadGeminiKeys(supabase: Client, userId: string, missingMessage = GEMINI_KEY_MISSING): Promise<GeminiKeyPool> {
  const [rows, failover] = await Promise.all([readKeyRows(supabase, userId), readFailover(supabase, userId)]);
  const keys: PoolKey[] = rows.flatMap((row) => {
    const secret = tryDecrypt(row.encrypted_api_key);
    // A stored value that can no longer be read is skipped; it is never sent anywhere.
    return secret ? [{ ...toState(row), secret }] : [];
  });
  if (keys.length === 0) throw new Error(missingMessage);
  return {
    keys,
    failover,
    save: async (id, patch) => {
      const { error } = await supabase.from("gemini_api_keys").update(patch).eq("id", id).eq("user_id", userId);
      if (error) throw new Error(error.message);
    },
  };
}

export type GeminiKeyView = {
  id: string;
  label: string;
  maskedKey: string;
  projectLabel: string;
  detectedProject: string;
  isPrimary: boolean;
  enabled: boolean;
  status: ReturnType<typeof displayStatus>;
  /** When the app will try a resting key again; this is the app's own schedule, not Google's reset time. */
  retryAt: string | null;
  lastSuccessAt: string | null;
  lastError: string;
  lastErrorAt: string | null;
  sharesQuotaWith: string[];
};

/** What Settings may see: never the key or its encrypted form. */
export function toKeyViews(rows: Row[], failover: boolean, now: number): GeminiKeyView[] {
  const states = rows.map(toState);
  return rows.map((row, index) => {
    const state = states[index] ?? toState(row);
    return {
      id: row.id,
      label: row.label,
      maskedKey: maskKey(row.key_hint),
      projectLabel: row.project_label,
      detectedProject: row.detected_project,
      isPrimary: row.is_primary,
      enabled: row.enabled,
      status: displayStatus(state, states, failover, now),
      retryAt: isResting(state, now) ? row.unavailable_until : null,
      lastSuccessAt: row.last_success_at,
      lastError: row.last_error,
      lastErrorAt: row.last_error_at,
      sharesQuotaWith: sharedQuotaWith(state, states),
    };
  });
}

export type KeyCheck = "ok" | "invalid" | "permission" | "unreachable";

/** Asks Google whether a key is accepted, without using any generation quota. */
export async function checkGeminiKey(secret: string, fetchImpl: typeof fetch = fetch): Promise<KeyCheck> {
  try {
    const response = await fetchImpl("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
      method: "GET",
      headers: { "x-goog-api-key": secret },
    });
    if (response.ok) return "ok";
    const kind = classifyGeminiFailure(response.status, await response.text().catch(() => ""));
    if (kind === "invalid_key" || response.status === 400) return "invalid";
    if (kind === "permission") return "permission";
    return "unreachable";
  } catch {
    return "unreachable";
  }
}

export const keyCheckMessages: Record<KeyCheck, string> = {
  ok: "Google accepted this key.",
  invalid: "Google rejected this key. Check that you copied the whole key from Google AI Studio.",
  permission: "Google accepted the key, but its project is not allowed to use the Gemini API. Check the project in Google AI Studio.",
  unreachable: "The key could not be checked right now. Please try again in a moment.",
};

/** True when another of the student's keys is the same key (compared after decrypting, on the server only). */
export function isDuplicateKey(rows: Row[], secret: string, exceptId?: string): boolean {
  return rows.some((row) => row.id !== exceptId && tryDecrypt(row.encrypted_api_key) === secret);
}

/** Removing or replacing a key also removes the copy saved before multiple keys existed, when it is the same key. */
export async function removeLegacyCopy(supabase: Client, userId: string, oldEncrypted: string): Promise<void> {
  const { data } = await supabase.from("user_api_keys").select("id, encrypted_api_key").eq("user_id", userId).eq("provider", "gemini").maybeSingle();
  if (!data) return;
  const legacy = tryDecrypt(data.encrypted_api_key);
  const old = tryDecrypt(oldEncrypted);
  if (legacy === null || legacy === old) {
    const { error } = await supabase.from("user_api_keys").delete().eq("id", data.id).eq("user_id", userId);
    if (error) console.error("Could not remove the earlier Gemini key record:", error.message);
  }
}
