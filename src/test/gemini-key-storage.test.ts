import { beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { decryptApiKey, encryptApiKey } from "@/lib/api-key-crypto";
import { checkGeminiKey, isDuplicateKey, loadGeminiKeys, readKeyRows, removeLegacyCopy, toKeyViews } from "@/lib/gemini-keys.server";

type Record_ = Record<string, unknown>;

/** A small in-memory stand-in for the two key tables, scoped by the filters the code sends. */
function fakeDatabase(tables: Record<string, Record_[]>) {
  let counter = 0;
  function query(table: string) {
    const filters: ((row: Record_) => boolean)[] = [];
    let action: "select" | "update" | "delete" = "select";
    let patch: Record_ = {};
    const rows = () => (tables[table] ??= []);
    const run = () => {
      const matched = rows().filter((row) => filters.every((test) => test(row)));
      if (action === "update") matched.forEach((row) => Object.assign(row, patch));
      if (action === "delete") tables[table] = rows().filter((row) => !matched.includes(row));
      return { data: matched.map((row) => ({ ...row })), error: null };
    };
    const builder = {
      select: () => builder,
      order: () => builder,
      eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return builder; },
      update: (values: Record_) => { action = "update"; patch = values; return builder; },
      delete: () => { action = "delete"; return builder; },
      insert: (values: Record_) => {
        counter += 1;
        rows().push({ id: `row-${counter}`, key_hint: "", project_label: "", detected_project: "", is_primary: false, enabled: true, status: "ok", unavailable_until: null, last_success_at: null, last_error: "", last_error_at: null, position: 0, created_at: "2026-12-09T00:00:00Z", ...values });
        return Promise.resolve({ error: null });
      },
      maybeSingle: () => Promise.resolve({ data: run().data[0] ?? null, error: null }),
      then: (resolve: (value: { data: Record_[]; error: null }) => unknown) => Promise.resolve(run()).then(resolve),
    };
    return builder;
  }
  return { tables, client: { from: query } as unknown as SupabaseClient<Database> };
}

const SECRET_A = "AIzaSyA-first-key-for-testing-0001";
const SECRET_B = "AIzaSyB-second-key-for-testing-0002";

beforeAll(() => {
  process.env["API_KEY_ENCRYPTION_SECRET"] = "ab".repeat(32);
});

describe("stored Gemini keys", () => {
  it("brings in the one key an existing student saved earlier, unchanged, as Primary", async () => {
    const saved = encryptApiKey(SECRET_A);
    const db = fakeDatabase({ gemini_api_keys: [], user_api_keys: [{ id: "old", user_id: "u1", provider: "gemini", encrypted_api_key: saved }] });
    const pool = await loadGeminiKeys(db.client, "u1");
    expect(pool.keys).toHaveLength(1);
    expect(pool.keys[0]).toMatchObject({ label: "Primary", isPrimary: true, secret: SECRET_A, status: "ok" });
    expect(pool.failover).toBe(true);
    // The same encrypted value is reused, and the original record is still there.
    expect(db.tables["gemini_api_keys"]?.[0]?.["encrypted_api_key"]).toBe(saved);
    expect(db.tables["user_api_keys"]).toHaveLength(1);
    // Loading again does not create a second copy.
    await loadGeminiKeys(db.client, "u1");
    expect(db.tables["gemini_api_keys"]).toHaveLength(1);
  });

  it("only ever reads the signed-in student's keys", async () => {
    const db = fakeDatabase({
      gemini_api_keys: [
        { id: "mine", user_id: "u1", label: "Primary", encrypted_api_key: encryptApiKey(SECRET_A), key_hint: "0001", project_label: "", detected_project: "", is_primary: true, enabled: true, status: "ok", unavailable_until: null, last_success_at: null, last_error: "", last_error_at: null, position: 0, created_at: "2026-12-01T00:00:00Z" },
        { id: "theirs", user_id: "u2", label: "Primary", encrypted_api_key: encryptApiKey(SECRET_B), key_hint: "0002", project_label: "", detected_project: "", is_primary: true, enabled: true, status: "ok", unavailable_until: null, last_success_at: null, last_error: "", last_error_at: null, position: 0, created_at: "2026-12-01T00:00:00Z" },
      ],
      user_api_keys: [],
    });
    const pool = await loadGeminiKeys(db.client, "u1");
    expect(pool.keys.map((key) => key.id)).toEqual(["mine"]);
    // A status update for someone else's key changes nothing.
    await pool.save("theirs", { status: "invalid" });
    expect(db.tables["gemini_api_keys"]?.find((row) => row["id"] === "theirs")?.["status"]).toBe("ok");
  });

  it("asks the student to connect Gemini when no key exists", async () => {
    const db = fakeDatabase({ gemini_api_keys: [], user_api_keys: [] });
    await expect(loadGeminiKeys(db.client, "u1")).rejects.toThrow("Gemini API key not found. Please connect Gemini in Settings.");
  });

  it("shows Settings a masked key and never the key or its encrypted form", async () => {
    const db = fakeDatabase({ gemini_api_keys: [], user_api_keys: [{ id: "old", user_id: "u1", provider: "gemini", encrypted_api_key: encryptApiKey(SECRET_A) }] });
    const rows = await readKeyRows(db.client, "u1");
    const views = toKeyViews(rows, true, Date.now());
    expect(views[0]?.maskedKey).toBe("••••••••0001");
    expect(views[0]?.status).toBe("active");
    const sent = JSON.stringify(views);
    expect(sent).not.toContain(SECRET_A);
    expect(sent).not.toContain(rows[0]?.encrypted_api_key ?? "never");
    expect(Object.keys(views[0] ?? {})).not.toContain("encrypted_api_key");
  });

  it("keeps every key encrypted at rest with the existing format", () => {
    const stored = encryptApiKey(SECRET_B);
    expect(stored).not.toContain(SECRET_B);
    expect(stored.split(".")).toHaveLength(3);
    expect(decryptApiKey(stored)).toBe(SECRET_B);
  });

  it("recognises a key that is already connected", async () => {
    const db = fakeDatabase({ gemini_api_keys: [], user_api_keys: [{ id: "old", user_id: "u1", provider: "gemini", encrypted_api_key: encryptApiKey(SECRET_A) }] });
    const rows = await readKeyRows(db.client, "u1");
    expect(isDuplicateKey(rows, SECRET_A)).toBe(true);
    expect(isDuplicateKey(rows, SECRET_B)).toBe(false);
    expect(isDuplicateKey(rows, SECRET_A, rows[0]?.id)).toBe(false);
  });

  it("removing a key also removes its earlier saved copy, so it cannot come back", async () => {
    const saved = encryptApiKey(SECRET_A);
    const db = fakeDatabase({ gemini_api_keys: [], user_api_keys: [{ id: "old", user_id: "u1", provider: "gemini", encrypted_api_key: saved }, { id: "dg", user_id: "u1", provider: "deepgram", encrypted_api_key: "x" }] });
    await readKeyRows(db.client, "u1");
    db.tables["gemini_api_keys"] = [];
    await removeLegacyCopy(db.client, "u1", saved);
    expect(db.tables["user_api_keys"]?.map((row) => row["provider"])).toEqual(["deepgram"]);
    expect(await readKeyRows(db.client, "u1")).toEqual([]);
  });

  it("tells a rejected key, a project problem and an unreachable service apart when testing a key", async () => {
    const answer = (status: number, body = "") => (async () => new Response(body, { status })) as unknown as typeof fetch;
    expect(await checkGeminiKey(SECRET_A, answer(200, "{}"))).toBe("ok");
    expect(await checkGeminiKey(SECRET_A, answer(400, "API key not valid"))).toBe("invalid");
    expect(await checkGeminiKey(SECRET_A, answer(403, "Generative Language API is disabled in project 1234567"))).toBe("permission");
    expect(await checkGeminiKey(SECRET_A, answer(503))).toBe("unreachable");
    expect(await checkGeminiKey(SECRET_A, (async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toBe("unreachable");
  });
});
