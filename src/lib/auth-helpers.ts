import { isNativeLanguage } from "./languages";

export type AccountMode = "login" | "signup" | "forgot" | "reset";
export const MIN_PASSWORD_LENGTH = 8;

export type AccountValues = {
  fullName: string;
  email: string;
  password: string;
  nativeLanguage: string;
};

/** Returns the first problem with the form, or null when it can be submitted. */
export function validateAccount(mode: AccountMode, values: AccountValues): string | null {
  if (mode === "signup" && values.fullName.trim().length === 0) {
    return "Please enter your full name.";
  }
  if (mode !== "reset" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    return "Please enter a valid email address.";
  }
  if (mode === "login" && values.password.length === 0) {
    return "Please enter your password.";
  }
  if ((mode === "signup" || mode === "reset") && values.password.length < MIN_PASSWORD_LENGTH) {
    return `Your password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (mode === "signup" && !isNativeLanguage(values.nativeLanguage)) {
    return "Please choose your native language.";
  }
  return null;
}

/** Turns an authentication error into a message a student can act on. */
export function friendlyAuthError(error: { code?: string | undefined; message?: string }): string {
  const message = error.message ?? "";
  switch (error.code) {
    case "invalid_credentials":
      return "The email or password is incorrect.";
    case "email_not_confirmed":
      return "Please confirm your email address first. Check your inbox for the confirmation link.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Try logging in instead.";
    case "weak_password":
      return "That password is too weak. Please choose a stronger one.";
    case "same_password":
      return "Your new password must be different from your current one.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts. Please wait a few minutes and try again.";
    case "email_address_invalid":
      return "That email address is not accepted. Please use a different one.";
    case "signup_disabled":
      return "New registrations are currently closed.";
    case "session_not_found":
    case "refresh_token_not_found":
      return "Your session has expired. Please log in again.";
  }
  if (/invalid login credentials/i.test(message)) return "The email or password is incorrect.";
  if (/email not confirmed/i.test(message)) {
    return "Please confirm your email address first. Check your inbox for the confirmation link.";
  }
  if (/already registered/i.test(message)) {
    return "An account with this email already exists. Try logging in instead.";
  }
  if (/failed to fetch|network/i.test(message)) {
    return "We could not reach the server. Check your connection and try again.";
  }
  return message || "Something went wrong. Please try again.";
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}

export function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}
