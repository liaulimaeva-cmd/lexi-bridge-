import { describe, expect, it } from "vitest";
import { friendlyAuthError, validateAccount } from "@/lib/auth-helpers";

const valid = {
  fullName: "Bold Erdene",
  email: "bold@university.edu",
  password: "12345678",
  nativeLanguage: "Mongolian",
};

describe("registration rules", () => {
  it("accepts full name, email, password and native language", () => {
    expect(validateAccount("signup", valid)).toBeNull();
  });
  it("requires a full name", () => {
    expect(validateAccount("signup", { ...valid, fullName: "  " })).toMatch(/full name/);
  });
  it("rejects a password shorter than 8 characters", () => {
    expect(validateAccount("signup", { ...valid, password: "1234567" })).toMatch(/8 characters/);
    expect(validateAccount("reset", { ...valid, password: "1234567" })).toMatch(/8 characters/);
  });
  it("only accepts native languages the database permits", () => {
    expect(validateAccount("signup", { ...valid, nativeLanguage: "French" })).toMatch(
      /native language/,
    );
  });
  it("rejects a malformed email at login", () => {
    expect(validateAccount("login", { ...valid, email: "bold@" })).toMatch(/valid email/);
  });
});

describe("login error messages", () => {
  it("explains wrong credentials without revealing which part is wrong", () => {
    expect(friendlyAuthError({ code: "invalid_credentials" })).toBe(
      "The email or password is incorrect.",
    );
  });
  it("tells unconfirmed students to confirm their email", () => {
    expect(friendlyAuthError({ message: "Email not confirmed" })).toMatch(/confirm your email/);
  });
});
