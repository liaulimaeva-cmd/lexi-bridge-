import { describe, expect, it } from "vitest";
import {
  equilibrium, evaluateCurve, flowRanks, generatedVisual, isAllowedImageUrl, isFreeLicense, sampleCurve, trendLine, validatedVisual, visualMethod,
} from "@/lib/visual-engine";
import { normalizeExamQuestions, replaceQuestionVisual } from "@/lib/exam-questions";
import { parseCommonsResults, parseOpenverseResults } from "@/lib/visual-images.server";

const photo = {
  kind: "image", title: "Photograph", url: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Cell.jpg/800px-Cell.jpg",
  pageUrl: "https://commons.wikimedia.org/wiki/File:Cell.jpg", author: "A. Researcher", license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0", provider: "Wikimedia Commons", alt: "Photograph",
};
const choice = { type: "multiple_choice", question: "What is shown?", options: ["A", "B", "C", "D"], correctAnswer: "B", explanation: "Because." };

describe("programmatic diagrams", () => {
  it("computes the supply and demand equilibrium from the two lines", () => {
    expect(equilibrium({ intercept: 100, slope: -2 }, { intercept: 10, slope: 1 })).toEqual({ quantity: 30, price: 40 });
  });
  it("rejects a market diagram whose curves never cross at a positive price", () => {
    const base = { kind: "supply_demand", title: "Market" };
    expect(generatedVisual({ ...base, demand: { intercept: 100, slope: -2 }, supply: { intercept: 10, slope: 1 } })).toBeDefined();
    expect(generatedVisual({ ...base, demand: { intercept: 5, slope: -2 }, supply: { intercept: 10, slope: 1 } })).toBeUndefined();
    expect(generatedVisual({ ...base, demand: { intercept: 100, slope: 2 }, supply: { intercept: 10, slope: 1 } })).toBeUndefined();
  });
  it("draws functions from their formula, never from points the model made up", () => {
    expect(evaluateCurve({ label: "", form: "polynomial", a: 1, b: 2, c: 3, d: 0 }, 2)).toBe(17);
    expect(sampleCurve({ label: "", form: "logarithmic", a: 1, b: 0, c: 0, d: 0 }, -5, 5).every((point) => point.x > 0)).toBe(true);
    expect(generatedVisual({ kind: "function", title: "Log", curves: [{ form: "logarithmic", a: 1 }], xMin: -10, xMax: -1 })).toBeUndefined();
    expect(generatedVisual({ kind: "function", title: "Line", curves: [{ form: "polynomial", b: 1 }], xMin: 5, xMax: 1 })).toBeUndefined();
  });
  it("fits a trend line through scatter points", () => {
    expect(trendLine([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }])).toEqual({ slope: 2, intercept: 1 });
  });
  it("rejects flowcharts with arrows to steps that do not exist and ranks steps in order", () => {
    const nodes = [{ id: "a", label: "Start" }, { id: "b", label: "Check" }, { id: "c", label: "End" }];
    expect(generatedVisual({ kind: "flowchart", title: "Flow", nodes, edges: [{ from: "a", to: "x" }] })).toBeUndefined();
    expect(generatedVisual({ kind: "flowchart", title: "Flow", nodes, edges: [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "a" }] })).toBeDefined();
    const ranks = flowRanks(nodes, [{ from: "a", to: "b" }, { from: "b", to: "c" }]);
    expect([ranks.get("a"), ranks.get("b"), ranks.get("c")]).toEqual([0, 1, 2]);
  });
  it("needs exactly one top item in a hierarchy and one cell per column in a comparison", () => {
    expect(generatedVisual({ kind: "hierarchy", title: "Org", nodes: [{ id: "a", label: "CEO" }, { id: "b", label: "CFO", parent: "a" }] })).toBeDefined();
    expect(generatedVisual({ kind: "hierarchy", title: "Org", nodes: [{ id: "a", label: "CEO" }, { id: "b", label: "CFO" }] })).toBeUndefined();
    expect(generatedVisual({ kind: "hierarchy", title: "Org", nodes: [{ id: "a", label: "A" }, { id: "b", label: "B", parent: "c" }, { id: "c", label: "C", parent: "b" }] })).toBeUndefined();
    expect(generatedVisual({ kind: "comparison", title: "Compare", columns: ["X", "Y"], rows: [{ label: "Cost", cells: ["low"] }] })).toBeUndefined();
  });
  it("never accepts markup or an unknown kind", () => {
    expect(generatedVisual({ kind: "svg", title: "x", markup: "<svg onload=alert(1)>" })).toBeUndefined();
    expect(generatedVisual("<svg></svg>")).toBeUndefined();
  });
});

describe("licensed photographs", () => {
  it("accepts only free licences", () => {
    expect(["CC BY-SA 4.0", "CC0", "Public domain", "CC BY 2.0", "by-sa 3.0"].every(isFreeLicense)).toBe(true);
    expect(["CC BY-NC 4.0", "CC BY-ND 2.0", "Fair use", "All rights reserved", ""].some(isFreeLicense)).toBe(false);
  });
  it("accepts only https images from the allowed libraries", () => {
    expect(isAllowedImageUrl(photo.url)).toBe(true);
    expect(isAllowedImageUrl("http://upload.wikimedia.org/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("https://images.example.com/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("https://upload.wikimedia.org.evil.com/a.jpg")).toBe(false);
  });
  it("a photograph can never come straight from the model", () => {
    expect(generatedVisual(photo)).toBeUndefined();
    expect(normalizeExamQuestions([{ ...choice, visual: photo }], ["multiple_choice"], { requireVisual: true })).toHaveLength(0);
    const checked = normalizeExamQuestions([{ ...choice, visual: photo }], ["multiple_choice"], { requireVisual: true, allowImages: true });
    expect(checked[0]?.visual && visualMethod(checked[0].visual)).toBe("licensed_image");
  });
  it("keeps source, author and licence with a stored photograph", () => {
    expect(validatedVisual(JSON.parse(JSON.stringify(photo)))).toMatchObject({
      pageUrl: photo.pageUrl, author: "A. Researcher", license: "CC BY-SA 4.0", provider: "Wikimedia Commons", attributionRequired: true,
    });
  });
  it("reads Wikimedia Commons results and drops files without a free licence", () => {
    const info = (license: string) => ({ thumburl: photo.url, descriptionurl: photo.pageUrl, mime: "image/jpeg", extmetadata: { LicenseShortName: { value: license }, Artist: { value: "<a href='x'>A. Researcher</a>" }, ImageDescription: { value: "<p>Onion cell</p>" } } });
    const results = parseCommonsResults({ query: { pages: { "1": { title: "File:Cell.jpg", index: 2, imageinfo: [info("CC BY-SA 4.0")] }, "2": { title: "File:Other.jpg", index: 1, imageinfo: [info("Fair use")] } } } });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ author: "A. Researcher", description: "Onion cell", license: "CC BY-SA 4.0", provider: "Wikimedia Commons" });
    expect(parseCommonsResults({})).toEqual([]);
  });
  it("reads Openverse results only from allowed hosts", () => {
    const results = parseOpenverseResults({ results: [
      { url: "https://live.staticflickr.com/1/a.jpg", foreign_landing_url: "https://www.flickr.com/photos/x/1", title: "Leaf", creator: "Jo", license: "by", license_version: "2.0", license_url: "https://creativecommons.org/licenses/by/2.0/" },
      { url: "https://random.example.org/b.jpg", foreign_landing_url: "https://random.example.org/b", title: "B", license: "by" },
      { url: "https://live.staticflickr.com/1/c.jpg", foreign_landing_url: "https://www.flickr.com/photos/x/2", title: "C", license: "by-nc", license_version: "2.0" },
    ] });
    expect(results.map((item) => item.title)).toEqual(["Leaf"]);
    expect(results[0]?.license).toBe("CC BY 2.0");
  });
});

describe("regenerating one visual", () => {
  it("changes only the chosen question's visual", () => {
    type Item = { question: string; options: string[]; correctAnswer: string; explanation: string; visual?: NonNullable<ReturnType<typeof validatedVisual>> };
    const first: Item = { question: "Q1", options: ["A", "B"], correctAnswer: "A", explanation: "E1" };
    const second: Item = { question: "Q2", options: ["C", "D"], correctAnswer: "D", explanation: "E2" };
    const visual = validatedVisual({ kind: "pie", title: "Shares", labels: ["A", "B"], values: [1, 2] });
    if (!visual) throw new Error("expected a valid visual");
    const next = replaceQuestionVisual([first, second], 1, visual);
    expect(next[0]).toBe(first);
    expect(next[1]).toEqual({ ...second, visual });
    expect(second).not.toHaveProperty("visual");
  });
});
