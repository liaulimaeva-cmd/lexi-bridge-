
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAuthClientMiddleware } from "@/lib/auth.functions";
import {
  encryptApiKey,
  decryptApiKey,
} from "@/lib/api-key-crypto";

export const validateDeepgramKey = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { apiKey: string }) => {
    if (
      typeof data.apiKey !== "string" ||
      !data.apiKey.trim() ||
      data.apiKey.length > 512
    ) {
      throw new Error("Please provide a valid Deepgram API key.");
    }

    return { apiKey: data.apiKey.trim() };
  })
  .handler(async ({ data, context }) => {
    const response = await fetch(
      "https://api.deepgram.com/v1/auth/token",
      {
        method: "GET",
        headers: {
          Authorization: `Token ${data.apiKey}`,
        },
      },
    );

    if (!response.ok) {
      return {
        success: false,
        message: "Deepgram API key is invalid or could not be verified.",
      };
    }

    const encryptedApiKey = encryptApiKey(data.apiKey);

    const { error } = await context.supabase
      .from("user_api_keys")
      .upsert(
        {
          user_id: context.userId,
          provider: "deepgram",
          encrypted_api_key: encryptedApiKey,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id,provider",
        },
      );

    if (error) {
      console.error("Failed to save Deepgram API key:", error.message);

      return {
        success: false,
        message: "The key was verified, but could not be saved. Please try again.",
      };
    }

    return {
      success: true,
      message: "Deepgram API key verified and saved successfully.",
    };
  });

export const getDeepgramConnectionStatus = createServerFn({
  method: "GET",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("user_api_keys")
      .select("id")
      .eq("user_id", context.userId)
      .eq("provider", "deepgram")
      .maybeSingle();

    if (error) {
      console.error(
        "Failed to check Deepgram connection:",
        error.message,
      );
      throw new Error("Could not check Deepgram connection status.");
    }

    return {
      connected: Boolean(data),
    };
  });

export const getDeepgramTemporaryToken = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("user_api_keys")
      .select("encrypted_api_key")
      .eq("user_id", context.userId)
      .eq("provider", "deepgram")
      .maybeSingle();

    if (error || !data) {
      return {
        success: false,
        message: "Deepgram API key was not found. Please connect it in Settings.",
      };
    }

    let apiKey: string;

    try {
      apiKey = decryptApiKey(data.encrypted_api_key);
    } catch {
      return {
        success: false,
        message: "Could not decrypt the saved Deepgram API key.",
      };
    }

    const response = await fetch(
      "https://api.deepgram.com/v1/auth/grant",
      {
        method: "POST",
        headers: {
          Authorization: `Token ${apiKey}`,
        },
      },
    );

    if (!response.ok) {
      return {
        success: false,
        message: "Could not create a temporary Deepgram token.",
      };
    }

    const result = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };

    if (!result.access_token) {
      return {
        success: false,
        message: "Deepgram did not return a temporary token.",
      };
    }

    return {
      success: true,
      token: result.access_token,
      expiresIn: result.expires_in ?? 30,
    };
  });
