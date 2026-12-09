import type { ConceptMap, ConceptRelationType } from "@/lib/academic-tools";

/** Pure layout and relationship rules for the Concept Map (browser-safe, unit-tested). */

type Concept = ConceptMap["concepts"][number];
type Relationship = ConceptMap["relationships"][number];

export const relationInfo: Record<ConceptRelationType, { name: string; hint: string }> = {
  cause_effect: { name: "Cause → effect", hint: "one idea causes or changes the other" },
  theory_application: { name: "Theory → application", hint: "a theory or method and where it is used" },
  definition_example: { name: "Definition → example", hint: "an idea and an example of it" },
  part_of: { name: "Whole → part", hint: "an idea and one of its parts" },
  contrast: { name: "Contrast", hint: "ideas that are opposed or often confused" },
  related: { name: "Related", hint: "another connection from your materials" },
};

const labelRules: [ConceptRelationType, RegExp][] = [
  ["cause_effect", /\b(caus|lead|result|increas|decreas|reduc|rais|lower|affect|driv|determin|influenc|trigger|shift)/i],
  ["theory_application", /\b(appl|used (in|to|for)|uses|implement|measur|explain|predict|model)/i],
  ["definition_example", /\b(example|instance|illustrat|case of|type of|kind of|form of|is a)\b/i],
  ["part_of", /\b(part of|includ|contain|consist|compos|component|made of|compris)/i],
  ["contrast", /\b(contrast|versus|vs\.?|opposite|differ|unlike|compared)/i],
];

/** Uses the stored type; for maps saved before types existed, reads it from the stored label only. */
export function relationType(relationship: Pick<Relationship, "label" | "type">): ConceptRelationType {
  if (relationship.type) return relationship.type;
  for (const [type, pattern] of labelRules) if (pattern.test(relationship.label)) return type;
  return "related";
}

export function lectureCount(concept: Concept): number {
  return new Set(concept.sources.filter((source) => source.kind === "lecture").map((source) => source.id)).size;
}

/** Concepts directly connected to the given one, in the order the relationships are stored. */
export function connectedIds(map: ConceptMap, id: string): Set<string> {
  const ids = new Set<string>();
  for (const item of map.relationships) {
    if (item.from === id) ids.add(item.to);
    if (item.to === id) ids.add(item.from);
  }
  return ids;
}

export function searchConcepts(map: ConceptMap, query: string): Concept[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  const starts: Concept[] = [], contains: Concept[] = [];
  for (const concept of map.concepts) {
    const name = concept.name.toLocaleLowerCase();
    if (name.startsWith(needle)) starts.push(concept);
    else if (name.includes(needle) || concept.topic.toLocaleLowerCase().includes(needle) || concept.definition.toLocaleLowerCase().includes(needle)) contains.push(concept);
  }
  return [...starts, ...contains];
}

/** Themes that share many links sit next to each other, so related branches are neighbours. */
export function orderTopics(map: ConceptMap): string[] {
  const topicOf = new Map(map.concepts.map((concept) => [concept.id, concept.topic]));
  const sizes = new Map<string, number>();
  for (const concept of map.concepts) sizes.set(concept.topic, (sizes.get(concept.topic) ?? 0) + 1);
  const links = new Map<string, number>();
  for (const item of map.relationships) {
    const a = topicOf.get(item.from), b = topicOf.get(item.to);
    if (!a || !b || a === b) continue;
    const key = [a, b].sort().join("\u0000");
    links.set(key, (links.get(key) ?? 0) + 1);
  }
  const remaining = [...sizes.keys()];
  const ordered: string[] = [];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let best = 0, bestScore = -1;
    remaining.forEach((topic, index) => {
      const shared = last ? links.get([last, topic].sort().join("\u0000")) ?? 0 : 0;
      const score = shared * 100 + (sizes.get(topic) ?? 0);
      if (score > bestScore) { best = index; bestScore = score; }
    });
    ordered.push(...remaining.splice(best, 1));
  }
  return ordered;
}

export const nodeSize = {
  center: { width: 190, height: 70 },
  topic: { width: 168, height: 46 },
  concept: { width: 158, height: 46 },
} as const;

export type MapNode =
  | { kind: "center"; id: "__center"; label: string; x: number; y: number }
  | { kind: "topic"; id: string; label: string; x: number; y: number; branch: number; count: number }
  | { kind: "concept"; id: string; label: string; x: number; y: number; branch: number; topicId: string; lectures: number };
export type MapLayout = {
  nodes: MapNode[];
  byId: Map<string, MapNode>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
};

/**
 * Radial layout: course in the middle, one branch per theme, concepts fanned
 * out around their theme. Each theme gets a share of the circle that matches
 * how many concepts it holds, so no branch is crowded and none is empty.
 */
export function layoutConceptMap(map: ConceptMap): MapLayout {
  const topics = orderTopics(map);
  const total = map.concepts.length;
  const stagger = total > 12;
  const ring = Math.max(325, (total * (stagger ? 110 : 150)) / (2 * Math.PI));
  const hub = Math.max(ring * 0.48, 172);
  const wide = 1.12; // the map is wider than tall because labels are wide
  const nodes: MapNode[] = [{ kind: "center", id: "__center", label: map.title, x: 0, y: 0 }];
  const weights = topics.map((topic) => Math.max(map.concepts.filter((concept) => concept.topic === topic).length, 1.4));
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  let angle = -Math.PI / 2 - (Math.PI * (weights[0] ?? 0)) / weightSum;

  topics.forEach((topic, branch) => {
    const members = map.concepts.filter((concept) => concept.topic === topic);
    const sector = (2 * Math.PI * (weights[branch] ?? 1)) / weightSum;
    const middle = angle + sector / 2;
    const topicId = `__topic:${topic}`;
    nodes.push({ kind: "topic", id: topicId, label: topic, x: Math.cos(middle) * hub * wide, y: Math.sin(middle) * hub, branch, count: members.length });
    const usable = sector * 0.86;
    members.forEach((concept, index) => {
      const position = members.length === 1 ? middle : angle + (sector - usable) / 2 + (usable * (index + 0.5)) / members.length;
      const radius = ring + (stagger && index % 2 === 1 ? 104 : 0);
      nodes.push({
        kind: "concept", id: concept.id, label: concept.name, branch, topicId, lectures: lectureCount(concept),
        x: Math.cos(position) * radius * wide, y: Math.sin(position) * radius,
      });
    });
    angle += sector;
  });

  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const node of nodes) {
    const size = nodeSize[node.kind];
    bounds.minX = Math.min(bounds.minX, node.x - size.width / 2);
    bounds.maxX = Math.max(bounds.maxX, node.x + size.width / 2);
    bounds.minY = Math.min(bounds.minY, node.y - size.height / 2);
    bounds.maxY = Math.max(bounds.maxY, node.y + size.height / 2);
  }
  return { nodes, byId: new Map(nodes.map((node) => [node.id, node])), bounds };
}

export type View = { x: number; y: number; k: number };
export const zoomLimits = { min: 0.3, max: 2.4 } as const;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The view that shows the whole map inside a box of the given size. */
export function fitView(bounds: MapLayout["bounds"], width: number, height: number, padding = 28): View {
  const mapWidth = bounds.maxX - bounds.minX, mapHeight = bounds.maxY - bounds.minY;
  if (!(width > 0) || !(height > 0) || !(mapWidth > 0) || !(mapHeight > 0)) return { x: width / 2 || 0, y: height / 2 || 0, k: 1 };
  const k = clamp(Math.min((width - padding * 2) / mapWidth, (height - padding * 2) / mapHeight), zoomLimits.min, 1.25);
  return { k, x: width / 2 - ((bounds.minX + bounds.maxX) / 2) * k, y: height / 2 - ((bounds.minY + bounds.maxY) / 2) * k };
}

/** Zooms while keeping the point under the cursor (px, py) where it is. */
export function zoomAt(view: View, px: number, py: number, nextZoom: number): View {
  const k = clamp(nextZoom, zoomLimits.min, zoomLimits.max);
  const ratio = k / view.k;
  return { k, x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio };
}

export function wrapLabel(label: string, perLine: number, lines = 2): string[] {
  const words = label.trim().split(/\s+/);
  const result: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= perLine || !current) current = next;
    else { result.push(current); current = word; }
  }
  if (current) result.push(current);
  const kept = result.slice(0, lines).map((line) => (line.length > perLine ? `${line.slice(0, perLine - 1)}…` : line));
  if (result.length > lines) {
    const last = kept[lines - 1] ?? "";
    kept[lines - 1] = `${last.slice(0, Math.max(1, perLine - 1)).replace(/…$/, "")}…`;
  }
  return kept;
}

/** First view of a map: the whole map when it stays readable, otherwise a readable zoom on its centre. */
export function openingView(bounds: MapLayout["bounds"], width: number, height: number, readable = 0.58): View {
  const fitted = fitView(bounds, width, height);
  if (fitted.k >= readable || !(width > 0)) return fitted;
  return { k: readable, x: width / 2, y: height / 2 };
}
