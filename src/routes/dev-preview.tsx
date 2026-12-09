import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ConceptMapView } from "@/components/lexi/academic/concept-map";
import { EducationalVisual } from "@/components/lexi/educational-visual";
import type { ConceptMap } from "@/lib/academic-tools";

export const Route = createFileRoute("/dev-preview")({ component: Preview });

const L = (n: number) => ({ kind: "lecture" as const, id: `l${n}`, title: `Lecture ${n}: Markets` });
const c = (id: string, name: string, topic: string, sources = [L(1)]) => ({ id, name, topic, definition: `${name} in one precise sentence for the student.`, explanation: "A longer academic explanation that spans two sentences. It gives the context from the lecture.", examples: id === "elasticity" ? ["Petrol demand barely changes when price rises."] : [], sources });
const map: ConceptMap = {
  title: "Principles of Microeconomics",
  concepts: [
    c("scarcity", "Scarcity", "Foundations", [L(1), L(2)]), c("opp", "Opportunity cost", "Foundations"), c("ppf", "Production possibilities frontier", "Foundations"),
    c("demand", "Law of demand", "Markets", [L(2), L(3)]), c("supply", "Law of supply", "Markets", [L(2)]), c("eq", "Market equilibrium", "Markets", [L(2), L(3), L(4)]), c("elasticity", "Price elasticity of demand", "Markets", [L(3)]),
    c("surplus", "Consumer surplus", "Welfare", [L(4)]), c("dwl", "Deadweight loss", "Welfare", [L(4)]), c("tax", "Tax incidence", "Policy", [L(4), { kind: "presentation" as const, id: "p1", title: "Week 4 slides.pdf" }]), c("ceiling", "Price ceiling", "Policy", [L(4)]),
    c("mc", "Marginal cost", "Costs", [L(5)]), c("fixed", "Fixed and variable costs", "Costs", [L(5)]), c("scale", "Economies of scale", "Costs", [L(5)]),
  ],
  relationships: [
    { from: "scarcity", to: "opp", label: "creates", type: "cause_effect" }, { from: "opp", to: "ppf", label: "is shown by", type: "theory_application" },
    { from: "demand", to: "eq", label: "determines", type: "cause_effect" }, { from: "supply", to: "eq", label: "determines", type: "cause_effect" },
    { from: "elasticity", to: "tax", label: "is used to predict", type: "theory_application" }, { from: "tax", to: "dwl", label: "causes", type: "cause_effect" },
    { from: "ceiling", to: "dwl", label: "causes", type: "cause_effect" }, { from: "demand", to: "surplus", label: "is measured under", type: "related" },
    { from: "mc", to: "supply", label: "underlies", type: "related" }, { from: "fixed", to: "scale", label: "is spread by", type: "part_of" }, { from: "demand", to: "supply", label: "contrasts with", type: "contrast" },
    { from: "ceiling", to: "eq", label: "is an example of moving away from", type: "definition_example" },
  ],
};
const visuals: unknown[] = [
  { kind: "supply_demand", title: "Market for coffee", demand: { intercept: 100, slope: -2, label: "D" }, supply: { intercept: 10, slope: 1, label: "S" }, shifts: [{ curve: "demand", intercept: 130, label: "D2" }] },
  { kind: "function", title: "Two functions", curves: [{ label: "f(x)", form: "polynomial", a: -2, b: 0, c: 1, d: 0 }, { label: "g(x)", form: "sine", a: 3, b: 1, c: 0, d: 0 }], xMin: -4, xMax: 4, xLabel: "x", yLabel: "y", points: [{ x: 0, y: -2, label: "A" }] },
  { kind: "function", title: "Normal distribution", curves: [{ label: "", form: "normal", a: 50, b: 10 }], xMin: 20, xMax: 80, xLabel: "Score", yLabel: "Density" },
  { kind: "histogram", title: "Exam scores", labels: ["0-20", "20-40", "40-60", "60-80", "80-100"], values: [2, 8, 15, 11, 4], xLabel: "Score", yLabel: "Students" },
  { kind: "bar", title: "Sales by region", labels: ["North", "South", "East", "West", "Central", "Islands", "Export"], values: [12, 30, 22, 18, 9, 4, 14], xLabel: "Region", yLabel: "Units" },
  { kind: "pie", title: "Market share", labels: ["Alpha", "Beta", "Gamma", "Others"], values: [40, 25, 20, 15] },
  { kind: "scatter", title: "Study hours and score", points: [{ x: 1, y: 52 }, { x: 2, y: 55 }, { x: 3, y: 61 }, { x: 4, y: 60 }, { x: 5, y: 70 }, { x: 6, y: 74 }], xLabel: "Hours", yLabel: "Score", trendLine: true },
  { kind: "flowchart", title: "Order approval", nodes: [{ id: "a", label: "Order received", shape: "start" }, { id: "b", label: "In stock?", shape: "decision" }, { id: "c", label: "Ship order", shape: "step" }, { id: "d", label: "Back-order from supplier", shape: "step" }, { id: "e", label: "Close order", shape: "end" }], edges: [{ from: "a", to: "b" }, { from: "b", to: "c", label: "Yes" }, { from: "b", to: "d", label: "No" }, { from: "c", to: "e" }, { from: "d", to: "e" }] },
  { kind: "hierarchy", title: "Functional structure", nodes: [{ id: "ceo", label: "CEO" }, { id: "cfo", label: "Finance", parent: "ceo" }, { id: "coo", label: "Operations", parent: "ceo" }, { id: "cmo", label: "Marketing", parent: "ceo" }, { id: "l", label: "Logistics", parent: "coo" }, { id: "p", label: "Production", parent: "coo" }] },
  { kind: "cycle", title: "Cell cycle", stages: ["G1", "S", "G2", "?"], centerLabel: "Cell cycle" },
  { kind: "venn", title: "Mitosis and meiosis", left: { label: "Mitosis", items: ["2 cells", "Identical"] }, right: { label: "Meiosis", items: ["4 cells", "Varied"] }, both: ["DNA copied", "Spindle"] },
  { kind: "layers", title: "Atmosphere", layers: [{ label: "Thermosphere", detail: "80 km and above" }, { label: "Mesosphere" }, { label: "Stratosphere", detail: "ozone layer" }, { label: "Troposphere", detail: "weather" }] },
  { kind: "comparison", title: "Market structures", rowHeader: "Feature", columns: ["Perfect competition", "Monopoly"], rows: [{ label: "Firms", cells: ["Many", "One"] }, { label: "Price power", cells: ["None", "High"] }] },
];

function Preview() {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <div className="content">
      <h1>Preview</h1>
      <div className="mt-6"><ConceptMapView map={map} courseId="c1" selectedId={selected} onSelect={setSelected} /></div>
      <div className="grid gap-4 mt-8" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }} data-testid="gallery">
        {visuals.map((visual, index) => <EducationalVisual key={index} visual={visual} />)}
      </div>
    </div>
  );
}
