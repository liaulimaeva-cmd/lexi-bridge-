import { describe, expect, it } from "vitest";
import { lectureLanguages, nativeLanguageOptions, studySupport } from "@/lib/languages";
import { getLectureNotes } from "@/lib/lecture-notes";
import { vocabulary } from "@/lib/sample-data";
describe("language rules", () => {
  it("offers the seven requested native languages including Mongolian", () => {
    expect(nativeLanguageOptions.map((o) => o.label)).toEqual([
      "English",
      "Korean (한국어)",
      "Mongolian (Монгол хэл)",
      "Russian (Русский)",
      "Chinese (中文)",
      "Vietnamese (Tiếng Việt)",
      "Japanese (日本語)",
    ]);
  });
  it("keeps lecture languages to English and Korean", () => {
    expect(lectureLanguages).toEqual(["English", "Korean"]);
  });
  it("shows Mongolian terminology support", () => {
    const w = vocabulary[0];
    if (!w) throw new Error();
    expect(studySupport(w, "Mongolian").translation).toBe("Алдагдсан боломжийн өртөг");
  });
  it("keeps Korean lecture notes in Korean", () => {
    expect(getLectureNotes("business").language).toBe("Korean");
  });
});
