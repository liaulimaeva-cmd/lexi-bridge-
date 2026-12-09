import { z } from "zod";

/**
 * Visual Content Engine rules (browser-safe).
 * The AI only ever returns DATA described by these schemas. Drawing is done by
 * our own SVG components, so no AI-written SVG, HTML or script is ever rendered.
 */

const title = z.string().trim().min(1).max(160);
const caption = z.string().max(500).default("");
const axis = z.string().max(100).default("");
const short = z.string().trim().min(1).max(90);
const num = z.number().finite().min(-1e9).max(1e9);

// ---- Charts and tables built from labels + values (the original kinds, plus pie and histogram)
export const chartVisualSchema = z.object({
  kind: z.enum(["bar", "line", "table", "process", "pie", "histogram"]),
  title,
  labels: z.array(z.string().min(1).max(100)).min(2).max(8),
  values: z.array(z.number().finite().min(0).max(1e12)).max(8).default([]),
  xLabel: axis,
  yLabel: axis,
  caption,
}).refine((v) => v.kind === "process" || v.values.length === v.labels.length, "Chart and table data must match labels")
  .refine((v) => v.kind !== "pie" || v.values.reduce((sum, value) => sum + value, 0) > 0, "A pie chart needs a positive total");
export type ChartVisual = z.infer<typeof chartVisualSchema>;

// ---- Mathematical functions: the model names a form and its numbers, we compute every point
const curveSchema = z.object({
  label: z.string().max(60).default(""),
  form: z.enum(["polynomial", "exponential", "logarithmic", "sine", "normal"]),
  a: num.default(0), b: num.default(0), c: num.default(0), d: num.default(0),
});
export type FunctionCurve = z.infer<typeof curveSchema>;

export function evaluateCurve(curve: FunctionCurve, x: number): number {
  const { a, b, c, d } = curve;
  switch (curve.form) {
    case "polynomial": return a + b * x + c * x * x + d * x * x * x;
    case "exponential": return b > 0 ? a * Math.pow(b, x) + c : Number.NaN;
    case "logarithmic": return x > 0 ? a * Math.log(x) + b : Number.NaN;
    case "sine": return a * Math.sin(b * x + c) + d;
    case "normal": return b > 0 ? Math.exp(-0.5 * ((x - a) / b) ** 2) / (b * Math.sqrt(2 * Math.PI)) : Number.NaN;
  }
}
export function sampleCurve(curve: FunctionCurve, xMin: number, xMax: number, steps = 80): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (let index = 0; index <= steps; index += 1) {
    const x = xMin + ((xMax - xMin) * index) / steps;
    const y = evaluateCurve(curve, x);
    if (Number.isFinite(y) && Math.abs(y) < 1e9) points.push({ x, y });
  }
  return points;
}
export const functionVisualSchema = z.object({
  kind: z.literal("function"),
  title,
  curves: z.array(curveSchema).min(1).max(3),
  xMin: num, xMax: num,
  xLabel: axis, yLabel: axis,
  points: z.array(z.object({ x: num, y: num, label: short })).max(4).default([]),
  caption,
}).refine((v) => v.xMax > v.xMin, "xMax must be greater than xMin")
  .refine((v) => v.curves.every((curve) => sampleCurve(curve, v.xMin, v.xMax).length >= 8), "Each curve must be drawable on the chosen range");

// ---- Scatter plot
export const scatterVisualSchema = z.object({
  kind: z.literal("scatter"),
  title,
  points: z.array(z.object({ x: num, y: num })).min(3).max(40),
  xLabel: axis, yLabel: axis,
  trendLine: z.boolean().default(false),
  caption,
});
export function trendLine(points: { x: number; y: number }[]): { slope: number; intercept: number } | null {
  const n = points.length;
  if (n < 2) return null;
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / n;
  const spread = points.reduce((sum, p) => sum + (p.x - meanX) ** 2, 0);
  if (spread === 0) return null;
  const slope = points.reduce((sum, p) => sum + (p.x - meanX) * (p.y - meanY), 0) / spread;
  return { slope, intercept: meanY - slope * meanX };
}

// ---- Economics: supply and demand. Price = intercept + slope × quantity.
const marketLine = z.object({ intercept: num, slope: num, label: z.string().max(40).default("") });
export type MarketLine = { intercept: number; slope: number };
export function equilibrium(demand: MarketLine, supply: MarketLine): { quantity: number; price: number } | null {
  const gap = supply.slope - demand.slope;
  if (gap === 0) return null;
  const quantity = (demand.intercept - supply.intercept) / gap;
  const price = demand.intercept + demand.slope * quantity;
  return Number.isFinite(quantity) && Number.isFinite(price) && quantity > 0 && price > 0 ? { quantity, price } : null;
}
export const supplyDemandVisualSchema = z.object({
  kind: z.literal("supply_demand"),
  title,
  demand: marketLine,
  supply: marketLine,
  shifts: z.array(z.object({ curve: z.enum(["demand", "supply"]), intercept: num, label: z.string().max(40).default("") })).max(2).default([]),
  showEquilibrium: z.boolean().default(true),
  xLabel: z.string().max(100).default("Quantity"),
  yLabel: z.string().max(100).default("Price"),
  caption,
}).refine((v) => v.demand.slope < 0 && v.supply.slope > 0, "Demand must slope down and supply must slope up")
  .refine((v) => equilibrium(v.demand, v.supply) !== null, "The curves must cross at a positive price and quantity")
  .refine((v) => v.shifts.every((shift) => equilibrium(
    shift.curve === "demand" ? { ...v.demand, intercept: shift.intercept } : v.demand,
    shift.curve === "supply" ? { ...v.supply, intercept: shift.intercept } : v.supply,
  ) !== null), "A shifted curve must still cross the other curve");

// ---- Flowcharts and business processes
const flowNode = z.object({ id: z.string().trim().min(1).max(30), label: short, shape: z.enum(["start", "step", "decision", "end"]).default("step") });
export const flowchartVisualSchema = z.object({
  kind: z.literal("flowchart"),
  title,
  nodes: z.array(flowNode).min(2).max(10),
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().max(30).default("") })).min(1).max(14),
  caption,
}).refine((v) => new Set(v.nodes.map((node) => node.id)).size === v.nodes.length, "Node ids must be unique")
  .refine((v) => {
    const ids = new Set(v.nodes.map((node) => node.id));
    return v.edges.every((edge) => ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to);
  }, "Every arrow must join two different existing nodes");

/** Rank = longest path from a starting node; loops back to earlier steps do not push ranks further. */
export function flowRanks(nodes: { id: string }[], edges: { from: string; to: string }[]): Map<string, number> {
  const rank = new Map(nodes.map((node) => [node.id, 0]));
  for (let pass = 0; pass < nodes.length; pass += 1) {
    let changed = false;
    for (const edge of edges) {
      const from = rank.get(edge.from) ?? 0;
      const to = rank.get(edge.to) ?? 0;
      if (to < from + 1 && from + 1 < nodes.length) { rank.set(edge.to, from + 1); changed = true; }
    }
    if (!changed) break;
  }
  return rank;
}

// ---- Hierarchies: organisation charts and classifications
export const hierarchyVisualSchema = z.object({
  kind: z.literal("hierarchy"),
  title,
  nodes: z.array(z.object({ id: z.string().trim().min(1).max(30), label: short, parent: z.string().max(30).default("") })).min(2).max(14),
  caption,
}).refine((v) => {
  const byId = new Map(v.nodes.map((node) => [node.id, node]));
  if (byId.size !== v.nodes.length) return false;
  if (v.nodes.filter((node) => !node.parent).length !== 1) return false;
  return v.nodes.every((node) => {
    let current = node;
    for (let step = 0; step <= v.nodes.length; step += 1) {
      if (!current.parent) return true;
      const parent = byId.get(current.parent);
      if (!parent) return false;
      current = parent;
    }
    return false;
  });
}, "A hierarchy needs unique ids, one top item, and every item connected to it");

// ---- Comparison table with text cells
export const comparisonVisualSchema = z.object({
  kind: z.literal("comparison"),
  title,
  rowHeader: z.string().max(60).default(""),
  columns: z.array(short).min(1).max(4),
  rows: z.array(z.object({ label: short, cells: z.array(z.string().max(160)).min(1).max(4) })).min(1).max(8),
  caption,
}).refine((v) => v.rows.every((row) => row.cells.length === v.columns.length), "Every row needs one cell per column");

// ---- Cycles, layered structures and two-set comparisons (science and concept diagrams)
export const cycleVisualSchema = z.object({
  kind: z.literal("cycle"), title, stages: z.array(short).min(3).max(8), centerLabel: z.string().max(40).default(""), caption,
});
export const layersVisualSchema = z.object({
  kind: z.literal("layers"), title,
  layers: z.array(z.object({ label: short, detail: z.string().max(140).default("") })).min(2).max(7),
  caption,
});
const vennSet = z.object({ label: short, items: z.array(short).max(5).default([]) });
export const vennVisualSchema = z.object({
  kind: z.literal("venn"), title, left: vennSet, right: vennSet, both: z.array(short).max(5).default([]), caption,
}).refine((v) => v.left.items.length + v.right.items.length + v.both.length > 0, "A comparison diagram needs at least one item");

// ---- Licensed photographs. Only our server creates these, from a licence-checked search result.
const imageHosts = ["upload.wikimedia.org"];
export function isAllowedImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (imageHosts.includes(url.hostname) || url.hostname.endsWith(".staticflickr.com"));
  } catch { return false; }
}
function isHttps(value: string): boolean {
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}
export const imageVisualSchema = z.object({
  kind: z.literal("image"),
  title,
  url: z.string().max(600).refine(isAllowedImageUrl, "Image host is not allowed"),
  pageUrl: z.string().max(600).refine(isHttps, "Source page must be https"),
  author: z.string().max(200).default(""),
  license: z.string().trim().min(1).max(80),
  licenseUrl: z.string().max(300).default(""),
  attributionRequired: z.boolean().default(true),
  provider: z.enum(["Wikimedia Commons", "Openverse"]),
  alt: z.string().trim().min(1).max(300),
  caption,
});
export type ImageVisual = z.infer<typeof imageVisualSchema>;

/** Free licences we accept for retrieved photographs. */
export function isFreeLicense(name: string): boolean {
  const value = name.trim().toLowerCase();
  if (!value || /\b(nc|nd)\b|non-?commercial|no ?deriv|fair use|copyright/.test(value)) return false;
  return /^(cc0|(cc[ -])?by([ -]sa)?|public domain|pdm?)\b/.test(value) || value.startsWith("pd-");
}
export function imageCredit(image: Pick<ImageVisual, "author" | "license" | "provider">): string {
  return `${image.author ? `${image.author}, ` : ""}${image.license}, via ${image.provider}`;
}

/** What the AI may ask for instead of a diagram; the server turns it into a checked image or nothing. */
export const imageRequestSchema = z.object({
  kind: z.literal("image_request"),
  query: z.string().trim().min(3).max(120),
  mustShow: z.string().trim().min(3).max(240),
  title: z.string().max(160).default(""),
});
export type ImageRequest = z.infer<typeof imageRequestSchema>;
export const noVisualSchema = z.object({ kind: z.literal("none"), reason: z.string().max(300).default("") });

export const diagramVisualSchema = z.union([
  chartVisualSchema, functionVisualSchema, scatterVisualSchema, supplyDemandVisualSchema, flowchartVisualSchema,
  hierarchyVisualSchema, comparisonVisualSchema, cycleVisualSchema, layersVisualSchema, vennVisualSchema,
]);
export const educationalVisualSchema = z.union([diagramVisualSchema, imageVisualSchema]);
export type EducationalVisual = z.infer<typeof educationalVisualSchema>;
export type DiagramVisual = z.infer<typeof diagramVisualSchema>;

/** Any stored visual, including a licensed photograph our server attached earlier. */
export function validatedVisual(value: unknown): EducationalVisual | undefined {
  const parsed = educationalVisualSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
/** A visual straight from the AI: diagrams only. A photograph can never come directly from the model. */
export function generatedVisual(value: unknown): DiagramVisual | undefined {
  const parsed = diagramVisualSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
export function isChartVisual(visual: EducationalVisual | undefined): visual is ChartVisual {
  return Boolean(visual) && "labels" in (visual as object);
}

export type VisualMethod = "diagram" | "licensed_image";
export function visualMethod(visual: EducationalVisual): VisualMethod {
  return visual.kind === "image" ? "licensed_image" : "diagram";
}
const kindNames: Record<EducationalVisual["kind"], string> = {
  bar: "Bar chart", line: "Line chart", table: "Data table", process: "Process diagram", pie: "Pie chart", histogram: "Histogram",
  function: "Function graph", scatter: "Scatter plot", supply_demand: "Supply and demand diagram", flowchart: "Flowchart",
  hierarchy: "Hierarchy chart", comparison: "Comparison table", cycle: "Cycle diagram", layers: "Layer diagram", venn: "Comparison diagram",
  image: "Licensed photograph",
};
export function visualKindName(visual: EducationalVisual): string {
  return kindNames[visual.kind];
}

export const visualGenerationInstructions = `EDUCATIONAL VISUALS:
A visual is DATA in the question's "visual" field. Our application draws it; you never draw. Choose the ONE kind that fits the subject and the question:
- Statistics, any numerical comparison: {"kind":"bar|line|histogram|pie|table","title":"...","labels":["...","..."],"values":[10,20],"xLabel":"...","yLabel":"...","caption":"..."} (2-8 labels, one nonnegative value per label)
- Statistics, relationship between two variables: {"kind":"scatter","title":"...","points":[{"x":1,"y":2}],"xLabel":"...","yLabel":"...","trendLine":false,"caption":"..."} (3-40 points)
- Mathematics: {"kind":"function","title":"...","curves":[{"label":"f(x)","form":"polynomial","a":0,"b":1,"c":0,"d":0}],"xMin":-5,"xMax":5,"xLabel":"x","yLabel":"y","points":[{"x":1,"y":1,"label":"A"}],"caption":"..."}
  forms: polynomial = a + b·x + c·x² + d·x³; exponential = a·b^x + c; logarithmic = a·ln(x) + b; sine = a·sin(b·x + c) + d; normal = bell curve with mean a and standard deviation b.
- Economics: {"kind":"supply_demand","title":"...","demand":{"intercept":100,"slope":-2,"label":"D"},"supply":{"intercept":10,"slope":1,"label":"S"},"shifts":[{"curve":"demand","intercept":120,"label":"D2"}],"showEquilibrium":true,"xLabel":"Quantity","yLabel":"Price","caption":"..."} where Price = intercept + slope × Quantity. Set showEquilibrium false when the student must find the equilibrium.
- Business processes, algorithms, decisions: {"kind":"flowchart","title":"...","nodes":[{"id":"a","label":"...","shape":"start|step|decision|end"}],"edges":[{"from":"a","to":"b","label":"Yes"}],"caption":"..."} (2-10 nodes)
- Simple ordered steps: {"kind":"process","title":"...","labels":["step 1","step 2"],"values":[],"caption":"..."}
- Organisations, classifications: {"kind":"hierarchy","title":"...","nodes":[{"id":"ceo","label":"...","parent":""},{"id":"cfo","label":"...","parent":"ceo"}],"caption":"..."} (exactly one node with an empty parent)
- Comparing features in words: {"kind":"comparison","title":"...","rowHeader":"Feature","columns":["A","B"],"rows":[{"label":"...","cells":["...","..."]}],"caption":"..."}
- Science cycles: {"kind":"cycle","title":"...","stages":["...","...","..."],"centerLabel":"...","caption":"..."}
- Layered structures: {"kind":"layers","title":"...","layers":[{"label":"top layer","detail":"..."}],"caption":"..."} (top to bottom)
- Shared and distinct properties of two things: {"kind":"venn","title":"...","left":{"label":"...","items":["..."]},"right":{"label":"...","items":["..."]},"both":["..."],"caption":"..."}
Rules: a visual must be needed to understand or answer the question; never add one as decoration. Put all necessary data in the visual and make the correct answer agree with it exactly.
Values taken from the sources must be accurate. When you create a new application example, label invented numbers as hypothetical exercise data.
The caption gives context but must not reveal the answer. For labelling tasks replace the tested label with "?" and do not reveal it elsewhere in the visual.
Never return HTML, SVG markup, code, or image URLs.`;

export const imageRequestInstructions = `REAL PHOTOGRAPHS: only when the question genuinely needs a real photograph or historical/scientific image that cannot be drawn from data (for example a historical event, a named organism, a specimen, a landmark, an artwork), you may instead return
{"kind":"image_request","query":"short search phrase for a free-licence image library","mustShow":"exactly what the image has to show for the question to work","title":"neutral title that does not reveal the answer"}.
Our server searches Wikimedia Commons, checks the licence and checks that the image really shows this. If no suitable image is found the question is not used, so prefer a diagram whenever one works. Never write an image URL yourself.`;
