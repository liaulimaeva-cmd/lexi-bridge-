import { describe, expect, it } from "vitest";
import { SETUP_FLAG, isSetupDone, nextStepAfterSignIn, readAuthCallback } from "@/lib/onboarding";

describe("AI setup step", () => {
  it("is shown to a new student and not again once finished or skipped", () => {
    expect(nextStepAfterSignIn({ id: "new-student", user_metadata: {} })).toBe("/welcome");
    expect(isSetupDone({ id: "old-student", user_metadata: { [SETUP_FLAG]: true } })).toBe(true);
    expect(nextStepAfterSignIn({ id: "old-student", user_metadata: { [SETUP_FLAG]: true } })).toBe("/dashboard");
  });
});

describe("Confirmation link result", () => {
  it("recognises a used or expired link", () => {
    const hash = "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";
    expect(readAuthCallback(hash, "")).toEqual({ kind: "error", reason: "expired" });
  });
  it("recognises a successful confirmation and an ordinary visit", () => {
    expect(readAuthCallback("#access_token=a&refresh_token=b&type=signup", "")).toEqual({ kind: "tokens" });
    expect(readAuthCallback("", "?token_hash=abc&type=signup")).toEqual({ kind: "token_hash", tokenHash: "abc", type: "signup" });
    expect(readAuthCallback("", "")).toEqual({ kind: "none" });
  });
});
