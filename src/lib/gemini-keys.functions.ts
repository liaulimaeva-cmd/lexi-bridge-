import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { encryptApiKey, decryptApiKey } from "@/lib/api-key-crypto";
import { supabaseAuthClientMiddleware } from "@/lib/auth.functions";
import { MAX_GEMINI_KEYS } from "@/lib/gemini-keys";
import {
  checkGeminiKey,
  hintOf,
  isDuplicateKey,
  keyCheckMessages,
  readFailover,
  readKeyRows,
  removeLegacyCopy,
  toKeyViews,
} from "@/lib/gemini-keys.server";

const auth = [supabaseAuthClientMiddleware, requireSupabaseAuth] as const;
const label = z.string().trim().min(1, "Give the key a name.").max(60);
const projectLabel = z.string().trim().max(80).default("");
const secret = z.string().trim().min(20, "Please paste the whole Gemini API key.").max(512).regex(/^\S+$/, "A key cannot contain spaces.");
const id = z.string().uuid();

type Result = { success: boolean; message: string };

/** Every key of the signed-in student, masked, with status. The key itself is never returned. */
export const listGeminiKeys = createServerFn({ method: "GET" })
  .middleware([...auth])
  .handler(async ({ context }) => {
    const [rows, failover] = await Promise.all([readKeyRows(context.supabase, context.userId), readFailover(context.supabase, context.userId)]);
    return { keys: toKeyViews(rows, failover, Date.now()), failover, maxKeys: MAX_GEMINI_KEYS };
  });

export const addGeminiKey = createServerFn({ method: "POST" })
  .middleware([...auth])
  .inputValidator((data) => z.object({ label, apiKey: secret, projectLabel }).parse(data))
  .handler(async ({ data, context }): Promise<Result> => {
    const rows = await readKeyRows(context.supabase, context.userId);
    if (rows.length >= MAX_GEMINI_KEYS) return { success: false, message: `You can connect up to ${MAX_GEMINI_KEYS} Gemini keys. Remove one to add another.` };
    if (isDuplicateKey(rows, data.apiKey)) return { success: false, message: "This key is already connected." };
    const check = await checkGeminiKey(data.apiKey);
    if (check !== "ok") return { success: false, message: keyCheckMessages[check] };
    const { error } = await context.supabase.from("gemini_api_keys").insert({
      user_id: context.userId,
      label: data.label,
      encrypted_api_key: encryptApiKey(data.apiKey),
      key_hint: hintOf(data.apiKey),
      project_label: data.projectLabel,
      is_primary: !rows.some((row) => row.is_primary),
      position: rows.reduce((max, row) => Math.max(max, row.position), -1) + 1,
    });
    if (error) {
      console.error("Could not save Gemini key:", error.message);
      return { success: false, message: "The key was verified, but could not be saved. Please try again." };
    }
    return { success: true, message: `"${data.label}" was verified and connected.` };
  });

export const updateGeminiKey = createServerFn({ method: "POST" })
  .middleware([...auth])
  .inputValidator((data) => z.object({ id, label: label.optional(), projectLabel: z.string().trim().max(80).optional(), enabled: z.boolean().optional() }).parse(data))
  .handler(async ({ data, context }): Promise<Result> => {
    const patch = {
      ...(data.label !== undefined ? { label: data.label } : {}),
      ...(data.projectLabel !== undefined ? { project_label: data.projectLabel } : {}),
      ...(data.enabled !== undefined ? { enabled: data.enabled } : {}),
    };
    const { data: updated, error } = await context.supabase.from("gemini_api_keys").update(patch).eq("id", data.id).eq("user_id", context.userId).select("id");
    if (error || !updated || updated.length === 0) return { success: false, message: "This key could not be updated." };
    return { success: true, message: "Saved." };
  });

/** Swap the secret of one key; its name, project label and place in the order stay. */
export const replaceGeminiKey = createServerFn({ method: "POST" })
  .middleware([...auth])
  .inputValidator((data) => z.object({ id, apiKey: secret }).parse(data))
  .handler(async ({ data, context }): Promise<Result> => {
    const rows = await readKeyRows(context.supabase, context.userId);
    const current = rows.find((row) => row.id === data.id);
    if (!current) return { success: false, message: "This key could not be found." };
    if (isDuplicateKey(rows, data.apiKey, data.id)) return { success: false, message: "This key is already connected under another name." };
    const check = await checkGeminiKey(data.apiKey);
    if (check !== "ok") return { success: false, message: keyCheckMessages[check] };
    const { error } = await context.supabase
      .from("gemini_api_keys")
      .update({
        encrypted_api_key: encryptApiKey(data.apiKey),
        key_hint: hintOf(data.apiKey),
        status: "ok",
        unavailable_until: null,
        last_error: "",
        last_error_at: null,
        detected_project: "",
      })
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) return { success: false, message: "The new key was verified, but could not be saved. Please try again." };
    await removeLegacyCopy(context.supabase, context.userId, current.encrypted_api_key);
    return { success: true, message: `"${current.label}" now uses the new key.` };
  });

export const removeGeminiKey = createServerFn({ method: "POST" })
  .middleware([...auth])
  .inputValidator((data) => z.object({ id }).parse(data))
  .handler(async ({ data, context }): Promise<Result> => {
    const rows = await readKeyRows(context.supabase, context.userId);
    const current = rows.find((row) => row.id === data.id);
    if (!current) return { success: false, message: "This key could not be found." };
    const { error } = await context.supabase.from("gemini_api_keys").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) return { success: false, message: "The key could not be removed. Please try again." };
    await removeLegacyCopy(context.supabase, context.userId, current.encrypted_api_key);
    const next = rows.find((row) => row.id !== data.id);
    if (current.is_primary && next) {
      await context.supabase.from("gemini_api_keys").update({ is_primary: true }).eq("id", next.id).eq("user_id", context.userId);
    }
    return { success: true, message: `"${current.label}" was removed.` };
  });

export const setPrimaryGeminiKey = createServerFn({ method: "POST" })
  .middleware([...auth])
  .inputValidator((data) => z.object({ id }).parse(data))
  .handler(async ({ data, context }): Promise<Result> => {
    const rows = await readKeyRows(context.supabase, context.userId);
    const target = rows.find((row) => row.id === data.id);
    if (!target) return { success: false, message: "This key could not be found." };
    await context.supabase.from("gemini_api_keys").update({ is_primary: false }).eq("user_id", context.userId).eq("is_primary", true);
    const { error } = await context.supabase.from("gemini_api_keys").update({ is_primary: true }).eq("id", data.id).eq("user_id", context.userId);
    if (error) return { success: false, message: "The primary key could not be changed. Please try again." };
    return { success: true, message: `"${target.label}" is now your primary key.` };
  });

/** Checks one saved key with Google. A key Google accepts goes back into use straight away. */
export const testGeminiKey = createServerFn({ method: "POST" })
  .middleware([...auth])
  .inputValidator((data) => z.object({ id }).parse(data))
  .handler(async ({ data, context }): Promise<Result> => {
    const rows = await readKeyRows(context.supabase, context.userId);
    const target = rows.find((row) => row.id === data.id);
    if (!target) return { success: false, message: "This key could not be found." };
    let stored: string;
    try {
      stored = decryptApiKey(target.encrypted_api_key);
    } catch {
      return { success: false, message: "This saved key can no longer be read. Please replace it." };
    }
    const check = await checkGeminiKey(stored);
    if (check === "unreachable") return { success: false, message: keyCheckMessages.unreachable };
    const now = new Date().toISOString();
    const patch =
      check === "ok"
        ? { status: "ok", unavailable_until: null }
        : { status: check, unavailable_until: null, last_error: keyCheckMessages[check], last_error_at: now };
    await context.supabase.from("gemini_api_keys").update(patch).eq("id", data.id).eq("user_id", context.userId);
    return {
      success: check === "ok",
      message:
        check === "ok"
          ? "Google accepted this key. Whether it has quota left only shows when it is next used."
          : keyCheckMessages[check],
    };
  });

export const setGeminiFailover = createServerFn({ method: "POST" })
  .middleware([...auth])
  .inputValidator((data) => z.object({ enabled: z.boolean() }).parse(data))
  .handler(async ({ data, context }): Promise<Result> => {
    const { error } = await context.supabase
      .from("gemini_key_settings")
      .upsert({ user_id: context.userId, auto_failover: data.enabled }, { onConflict: "user_id" });
    if (error) return { success: false, message: "This setting could not be saved. Please try again." };
    return { success: true, message: data.enabled ? "Automatic switching is on." : "Automatic switching is off." };
  });
