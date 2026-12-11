import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@/lib/academic-ai.server", () => ({ askAcademicGemini: mocks.ask }));

import { GeminiRequestError } from "@/lib/gemini-client.server";
import { PHOTO_CHECK_GAP_MS, resolveImageRequest, resolveQuestionImages } from "@/lib/visual-images.server";

const commons = (titles: string[]) => ({
  query: {
    pages: Object.fromEntries(titles.map((title, index) => [String(index), {
      index,
      title: `File:${title}.jpg`,
      imageinfo: [{
        url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${title}.jpg`,
        thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${title}.jpg/960px-${title}.jpg`,
        descriptionurl: `https://commons.wikimedia.org/wiki/File:${title}.jpg`,
        mime: "image/jpeg",
        extmetadata: {
          LicenseShortName: { value: "CC BY-SA 4.0" }, LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" },
          Artist: { value: "A. Photographer" }, ImageDescription: { value: title }, AttributionRequired: { value: "true" },
        },
      }],
    }])),
  },
});

const sleeps: number[] = [];
const context = { supabase: {} as never, userId: "user-1", sleep: async (ms: number) => { sleeps.push(ms); } };
const request = { kind: "image_request", query: "plant cell microscope", mustShow: "a plant cell", title: "Plant cell" };
const photoQuestion = (n: number) => ({ question: `Which structure is shown? ${n}`, visual: { ...request } });

beforeEach(() => {
  sleeps.length = 0;
  mocks.ask.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes("commons.wikimedia.org/w/api.php")) return new Response(JSON.stringify(commons(["One", "Two", "Three"])), { status: 200 });
    return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
  }));
});

describe("photo checks under a Gemini limit", () => {
  it("spaces the checks out instead of sending them back to back", async () => {
    mocks.ask.mockResolvedValueOnce({ relevant: false, revealsAnswer: false }).mockResolvedValueOnce({ relevant: false, revealsAnswer: false }).mockResolvedValueOnce({ relevant: true, revealsAnswer: false });
    const image = await resolveImageRequest(context, request, "Which structure is shown?");
    expect(image?.kind).toBe("image");
    expect(mocks.ask).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([PHOTO_CHECK_GAP_MS, PHOTO_CHECK_GAP_MS]);
  });

  it("stops checking after a limit and reports the undecided photo questions with Google's wait", async () => {
    mocks.ask.mockRejectedValue(new GeminiRequestError("rate_limited", 17_000));
    const questions = [photoQuestion(1), photoQuestion(2)];
    const outcome = await resolveQuestionImages(context, questions);
    // One check met the limit; no further photo was sent for either question.
    expect(mocks.ask).toHaveBeenCalledTimes(1);
    expect(outcome).toMatchObject({ deferred: 2, waitMs: 17_000 });
    expect(outcome.pendingQuestions.map((item) => item["question"])).toEqual(["Which structure is shown? 1", "Which structure is shown? 2"]);
    expect(outcome.pendingQuestions.map((item) => item["visual"])).toEqual([request, request]);
    // No photo was accepted without a check.
    expect(questions.map((question) => question.visual.kind)).toEqual(["rejected", "rejected"]);
  });

  it("does not defer anything when the quota is used up, and stops spending requests", async () => {
    mocks.ask.mockRejectedValue(new GeminiRequestError("quota"));
    const outcome = await resolveQuestionImages(context, [photoQuestion(1), photoQuestion(2)]);
    expect(mocks.ask).toHaveBeenCalledTimes(1);
    expect(outcome.deferred).toBe(0);
  });

  it("keeps checking the next photo after an ordinary failed check", async () => {
    mocks.ask.mockRejectedValueOnce(new Error("Gemini returned an empty response.")).mockResolvedValueOnce({ relevant: true, revealsAnswer: false });
    const outcome = await resolveQuestionImages(context, [photoQuestion(1)]);
    expect(mocks.ask).toHaveBeenCalledTimes(2);
    expect(outcome.deferred).toBe(0);
  });

  it("makes 'Regenerate visual' pause rather than report 'no matching photograph' when the check was limited", async () => {
    mocks.ask.mockRejectedValue(new GeminiRequestError("rate_limited", 9_000));
    await expect(resolveImageRequest(context, request, "Which structure is shown?")).rejects.toBeInstanceOf(GeminiRequestError);
  });
});
