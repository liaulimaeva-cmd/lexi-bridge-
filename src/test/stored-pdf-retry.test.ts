import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiRetryAfterMs } from "@/lib/ai-errors";
import { GeminiRequestError } from "@/lib/gemini-client.server";

const mocks = vi.hoisted(() => ({ gemini: vi.fn(), remove: vi.fn(), download: vi.fn(), insert: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
  return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/auth.functions", () => ({ supabaseAuthClientMiddleware: {} }));
vi.mock("@/lib/gemini-keys.server", () => ({ loadGeminiKeys: async () => ({}) }));
vi.mock("@/lib/gemini-client.server", async (original) => ({ ...await original<object>(), geminiFetchWithKeys: mocks.gemini }));
vi.mock("officeparser", () => ({ OfficeParser: { parseOffice: async () => ({ to: async () => ({ value: "" }) }) } }));
vi.mock("@mdgate/ppt", () => ({ toMarkdown: vi.fn() }));

import { uploadPresentation, processLecturePresentation } from "@/lib/lectures.functions";

type Invocation = (input: { data: Record<string, unknown>; context: { userId: string; supabase: unknown } }) => Promise<unknown>;
const storedPath = "owner/lecture/scanned.pdf";
const data = { storagePath: storedPath, fileName: "scanned.pdf", extension: "pdf", mimeType: "application/pdf", courseId: null, lectureId: "lecture" };
function context() {
  const query = { select: () => query, eq: () => query, update: () => query, insert: mocks.insert,
    maybeSingle: async () => ({ data: { id: "lecture", presentation_path: null }, error: null }),
    single: async () => ({ data: { id: "presentation" }, error: null }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
  };
  mocks.insert.mockReturnValue(query);
  return { userId: "owner", supabase: { from: () => query, storage: { from: () => ({ download: mocks.download, remove: mocks.remove }) } } };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.download.mockResolvedValue({ data: { size: 10, arrayBuffer: async () => new Uint8Array([1, 2]).buffer }, error: null });
  mocks.remove.mockResolvedValue({ error: null });
});

describe("stored scanned PDF processing", () => {
  it.each([["course upload", uploadPresentation], ["lecture upload", processLecturePresentation]])("preserves the same stored file and Google delay on a temporary limit: %s", async (_, fn) => {
    const caller = fn as unknown as Invocation;
    mocks.gemini.mockRejectedValueOnce(new GeminiRequestError("rate_limited", 12500));
    const ctx = context();
    let failure: unknown;
    try { await caller({ data, context: ctx }); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(Error);
    expect(aiRetryAfterMs(failure)).toBe(12500);
    expect(mocks.remove).not.toHaveBeenCalled();
    mocks.gemini.mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Completed scanned lecture text" }] } }] })));
    await expect(caller({ data, context: ctx })).resolves.toMatchObject({ success: true });
    expect(mocks.download.mock.calls).toEqual([[storedPath], [storedPath]]);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});