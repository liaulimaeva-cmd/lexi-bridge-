import { describe, expect, it } from "vitest";
import type { ConceptMap } from "@/lib/academic-tools";
import { conceptMapSchema } from "@/lib/academic-tools";
import { connectedIds, fitView, layoutConceptMap, lectureCount, nodeSize, orderTopics, relationType, searchConcepts, zoomAt } from "@/lib/concept-layout";

type Source = ConceptMap["concepts"][number]["sources"][number];
const lecture = (id: string): Source => ({ kind: "lecture", id, title: `Lecture ${id}` });
const concept = (id: string, topic: string, sources: Source[] = [lecture("1")]) => ({ id, name: `Concept ${id}`, definition: `About ${id}.`, explanation: "More.", topic, sources });

function bigMap(count: number): ConceptMap {
  const topics = ["Markets", "Costs", "Policy", "Growth"];
  return { title: "Economics", relationships: [], concepts: Array.from({ length: count }, (_, index) => concept(`c${index}`, topics[index % topics.length] ?? "Markets")) };
}

describe("concept map layout", () => {
  it.each([1, 5, 12, 24])("places %i concepts without any two nodes overlapping", (count) => {
    const { nodes } = layoutConceptMap(bigMap(count));
    for (let a = 0; a < nodes.length; a += 1) {
      for (let b = a + 1; b < nodes.length; b += 1) {
        const first = nodes[a], second = nodes[b];
        if (!first || !second) continue;
        const gapX = Math.abs(first.x - second.x) - (nodeSize[first.kind].width + nodeSize[second.kind].width) / 2;
        const gapY = Math.abs(first.y - second.y) - (nodeSize[first.kind].height + nodeSize[second.kind].height) / 2;
        expect(gapX > 0 || gapY > 0, `${first.id} overlaps ${second.id}`).toBe(true);
      }
    }
  });
  it("puts themes that share links next to each other", () => {
    const map: ConceptMap = {
      title: "T", concepts: [concept("a", "A"), concept("a2", "A"), concept("b", "B"), concept("c", "C")],
      relationships: [{ from: "a", to: "c", label: "leads to" }],
    };
    expect(orderTopics(map)).toEqual(["A", "C", "B"]);
  });
  it("counts the lectures a concept appears in, ignoring presentations and repeats", () => {
    expect(lectureCount(concept("a", "A", [lecture("1"), lecture("2"), lecture("2"), { kind: "presentation" as const, id: "p", title: "Slides" }]))).toBe(2);
  });
  it("uses the stored relationship type and otherwise reads it from the stored label, never guessing more", () => {
    expect(relationType({ label: "anything", type: "contrast" })).toBe("contrast");
    expect(relationType({ label: "leads to" })).toBe("cause_effect");
    expect(relationType({ label: "is an example of" })).toBe("definition_example");
    expect(relationType({ label: "is used to measure" })).toBe("theory_application");
    expect(relationType({ label: "sits beside" })).toBe("related");
  });
  it("opens maps saved before relationship types and examples existed", () => {
    const saved = { title: "Old", concepts: [concept("a", "A")], relationships: [{ from: "a", to: "a", label: "x", type: "made-up" }] };
    const parsed = conceptMapSchema.parse(saved);
    expect(parsed.concepts[0]?.examples).toBeUndefined();
    expect(parsed.relationships[0]?.type).toBeUndefined();
  });
  it("finds connected concepts and searches names before definitions", () => {
    const map: ConceptMap = {
      title: "T", concepts: [concept("a", "A"), concept("b", "A"), { ...concept("c", "A"), name: "Elasticity", definition: "Concept b related." }],
      relationships: [{ from: "a", to: "b", label: "x" }, { from: "c", to: "a", label: "y" }],
    };
    expect([...connectedIds(map, "a")].sort()).toEqual(["b", "c"]);
    expect(searchConcepts(map, "concept b").map((item) => item.id)).toEqual(["b", "c"]);
    expect(searchConcepts(map, "  ")).toEqual([]);
  });
});

describe("map navigation", () => {
  it("fits the whole map inside the screen", () => {
    const bounds = { minX: -500, maxX: 500, minY: -300, maxY: 300 };
    const view = fitView(bounds, 800, 600);
    expect(bounds.minX * view.k + view.x).toBeGreaterThanOrEqual(0);
    expect(bounds.maxX * view.k + view.x).toBeLessThanOrEqual(800);
    expect(bounds.minY * view.k + view.y).toBeGreaterThanOrEqual(0);
    expect(bounds.maxY * view.k + view.y).toBeLessThanOrEqual(600);
  });
  it("zooms around the cursor and stays within limits", () => {
    const view = { x: 10, y: 20, k: 1 };
    const zoomed = zoomAt(view, 200, 100, 2);
    expect((200 - zoomed.x) / zoomed.k).toBeCloseTo((200 - view.x) / view.k);
    expect((100 - zoomed.y) / zoomed.k).toBeCloseTo((100 - view.y) / view.k);
    expect(zoomAt(view, 0, 0, 99).k).toBe(2.4);
    expect(zoomAt(view, 0, 0, 0.001).k).toBe(0.3);
  });
});
