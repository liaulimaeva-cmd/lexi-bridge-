import { continueAfterPause } from "@/lib/ai-pause";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookOpen, FileText, FolderPlus, Layers, Maximize2, Minus, Network, Plus, RefreshCw, RotateCcw, Search, Share2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AskLexiButton } from "../ask-lexi";
import { Shell } from "../shell";
import { AiProgress, EmptyState, ErrorState, LoadingState } from "../states";
import { getConceptMap, getStudyLibrary } from "@/lib/academic.functions";
import type { ConceptMap as ConceptMapData, ConceptRelationType } from "@/lib/academic-tools";
import {
  connectedIds, fitView, layoutConceptMap, openingView, lectureCount, nodeSize, relationInfo, relationType, searchConcepts, wrapLabel, zoomAt,
  type MapNode, type View,
} from "@/lib/concept-layout";
import { errorText } from "./save-term-button";

type Concept = ConceptMapData["concepts"][number];
const directed: ConceptRelationType[] = ["cause_effect", "theory_application", "definition_example", "part_of"];

/** Where a line from a node's centre towards (tx, ty) leaves the node's box. */
function boxEdge(node: MapNode, tx: number, ty: number, gap = 5) {
  const size = nodeSize[node.kind];
  const dx = tx - node.x, dy = ty - node.y;
  if (dx === 0 && dy === 0) return { x: node.x, y: node.y };
  const scale = Math.min((size.width / 2 + gap) / Math.abs(dx || 1e-6), (size.height / 2 + gap) / Math.abs(dy || 1e-6));
  return { x: node.x + dx * scale, y: node.y + dy * scale };
}

function NodeLabel({ label, perLine, lineHeight = 15 }: { label: string; perLine: number; lineHeight?: number }) {
  const lines = wrapLabel(label, perLine);
  return (
    <text textAnchor="middle" y={lines.length === 1 ? 4.5 : -lineHeight / 2 + 4.5}>
      {lines.map((line, index) => <tspan key={index} x={0} dy={index === 0 ? 0 : lineHeight}>{line}</tspan>)}
    </text>
  );
}

export function ConceptMapView({ map, courseId, selectedId, onSelect }: {
  map: ConceptMapData; courseId: string; selectedId: string | null; onSelect: (id: string | null) => void;
}) {
  const markerId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const layout = useMemo(() => layoutConceptMap(map), [map]);
  const byId = useMemo(() => new Map(map.concepts.map((concept) => [concept.id, concept])), [map]);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const moved = useRef(false);
  const [query, setQuery] = useState("");
  const [hoverId, setHoverId] = useState<string | null>(null);

  const selected = selectedId ? byId.get(selectedId) : undefined;
  const focusId = selected?.id ?? hoverId;
  const neighbours = useMemo(() => (focusId ? connectedIds(map, focusId) : new Set<string>()), [map, focusId]);
  const matches = useMemo(() => searchConcepts(map, query), [map, query]);
  const matchIds = useMemo(() => new Set(matches.map((concept) => concept.id)), [matches]);
  const searching = query.trim().length > 0;

  const fit = useCallback(() => {
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box) return;
    moved.current = false;
    setView(fitView(layout.bounds, box.width, box.height));
  }, [layout]);

  // Fit when the map or the canvas size changes, unless the student has moved the map themselves.
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const measure = () => {
      const box = element.getBoundingClientRect();
      setSize({ width: box.width, height: box.height });
      if (!moved.current) setView(openingView(layout.bounds, box.width, box.height));
    };
    moved.current = false;
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [layout]);

  // Wheel and trackpad-pinch zoom, anchored at the cursor. Native listener so the page does not scroll.
  useEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
      const current = viewRef.current;
      moved.current = true;
      setView(zoomAt(current, event.clientX - box.left, event.clientY - box.top, current.k * Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0015))));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  // Drag to move, two fingers to pinch.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ startX: number; startY: number; view: View; distance: number; dragging: boolean } | null>(null);
  const dragged = useRef(false);
  const startGesture = () => {
    const points = [...pointers.current.values()];
    const first = points[0], second = points[1];
    if (!first) { gesture.current = null; return; }
    gesture.current = {
      startX: second ? (first.x + second.x) / 2 : first.x, startY: second ? (first.y + second.y) / 2 : first.y,
      view: viewRef.current, distance: second ? Math.hypot(first.x - second.x, first.y - second.y) : 0, dragging: Boolean(second),
    };
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (pointers.current.size === 0) dragged.current = false;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    startGesture();
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.current.values()];
    const first = points[0], second = points[1];
    const state = gesture.current;
    if (!first) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (second) {
      const middleX = (first.x + second.x) / 2, middleY = (first.y + second.y) / 2;
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      const zoomed = zoomAt(state.view, state.startX - box.left, state.startY - box.top, state.view.k * (distance / (state.distance || distance || 1)));
      dragged.current = true; moved.current = true;
      setView({ ...zoomed, x: zoomed.x + middleX - state.startX, y: zoomed.y + middleY - state.startY });
      return;
    }
    const dx = first.x - state.startX, dy = first.y - state.startY;
    if (!state.dragging && Math.hypot(dx, dy) < 5) return;
    if (!state.dragging) {
      state.dragging = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    dragged.current = true; moved.current = true;
    setView({ ...state.view, x: state.view.x + dx, y: state.view.y + dy });
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    startGesture();
  };

  const zoomBy = (factor: number) => {
    moved.current = true;
    setView((current) => zoomAt(current, size.width / 2, size.height / 2, current.k * factor));
  };
  const centreOn = (id: string) => {
    const node = layout.byId.get(id);
    if (!node || size.width === 0) return;
    moved.current = true;
    setView((current) => {
      const k = Math.max(current.k, 0.9);
      return { k, x: size.width / 2 - node.x * k, y: size.height / 2 - node.y * k };
    });
  };
  const choose = (id: string, centre = false) => {
    onSelect(id);
    if (centre) centreOn(id);
  };

  const nodeState = (id: string) => {
    if (id === selected?.id) return "selected";
    if (focusId) return neighbours.has(id) || id === focusId ? "linked" : "dim";
    if (searching) return matchIds.has(id) ? "match" : "dim";
    return "";
  };

  const relationCounts = useMemo(() => {
    const counts = new Map<ConceptRelationType, number>();
    for (const item of map.relationships) counts.set(relationType(item), (counts.get(relationType(item)) ?? 0) + 1);
    return counts;
  }, [map]);
  const topics = layout.nodes.filter((node) => node.kind === "topic");
  const shared = map.concepts.filter((concept) => lectureCount(concept) > 1);
  const sourceCount = new Set(map.concepts.flatMap((concept) => concept.sources.map((source) => source.id))).size;
  const links = selected ? map.relationships.filter((item) => item.from === selected.id || item.to === selected.id) : [];
  const selectedNode = selected ? layout.byId.get(selected.id) : undefined;

  return (
    <div className="cmap">
      <section className="cmap-stage" aria-label={`Concept map: ${map.title}`}>
        <div className="cmap-toolbar">
          <div className="cmap-search">
            <Search size={16} aria-hidden />
            <input
              type="search" value={query} placeholder="Search for a concept" aria-label="Search for a concept"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => { const first = matches[0]; if (event.key === "Enter" && first) { choose(first.id, true); setQuery(""); } }}
            />
            {searching && <button type="button" className="cmap-clear" aria-label="Clear search" onClick={() => setQuery("")}><X size={14} /></button>}
            {searching && (
              <ul className="cmap-results" aria-label="Search results">
                {matches.length === 0 && <li className="small px-3 py-2">No concept in this map matches “{query.trim()}”.</li>}
                {matches.slice(0, 7).map((concept) => (
                  <li key={concept.id}>
                    <button type="button" aria-label={`Go to ${concept.name}`} onClick={() => { choose(concept.id, true); setQuery(""); }}>
                      <span>{concept.name}</span><span className="small">{concept.topic}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="cmap-controls" role="group" aria-label="Map controls">
            <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1 / 1.25)}><Minus size={16} /></button>
            <span className="cmap-zoom" aria-live="off">{Math.round(view.k * 100)}%</span>
            <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1.25)}><Plus size={16} /></button>
            <button type="button" aria-label="Fit map to screen" title="Fit map to screen" onClick={fit}><Maximize2 size={15} /></button>
            <button type="button" aria-label="Reset map position" title="Reset map position" onClick={() => { onSelect(null); setQuery(""); fit(); }}><RotateCcw size={15} /></button>
          </div>
        </div>

        <div
          ref={canvasRef} className="cmap-canvas" data-testid="concept-canvas"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}
        >
          <svg width="100%" height="100%" role="group" aria-label="Concepts and their connections">
            <defs>
              {directed.map((type) => (
                <marker key={type} id={`${markerId}-${type}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0 0 L10 5 L0 10 z" className={`cmap-arrow rel-${type}`} />
                </marker>
              ))}
            </defs>
            <rect width="100%" height="100%" fill="transparent" onClick={() => { if (!dragged.current) onSelect(null); }} />
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              {/* Branches: course → theme → concept */}
              {layout.nodes.map((node) => {
                if (node.kind === "center") return null;
                const parent = layout.byId.get(node.kind === "topic" ? "__center" : node.topicId);
                if (!parent) return null;
                const bend = node.kind === "topic" ? 1 : 1.07;
                const active = node.kind === "concept" && (node.id === focusId || (focusId !== null && neighbours.has(node.id)));
                return (
                  <path key={`branch-${node.id}`} className={`cmap-branch branch-${node.branch % 6} ${node.kind} ${focusId && !active ? "dim" : ""}`}
                    d={`M${parent.x} ${parent.y} Q${((parent.x + node.x) / 2) * bend} ${((parent.y + node.y) / 2) * bend} ${node.x} ${node.y}`} />
                );
              })}

              {/* Relationships stated in the materials */}
              {map.relationships.map((item, index) => {
                const from = layout.byId.get(item.from), to = layout.byId.get(item.to);
                if (!from || !to) return null;
                const type = relationType(item);
                const active = focusId !== null && (item.from === focusId || item.to === focusId);
                const controlX = ((from.x + to.x) / 2) * 0.72, controlY = ((from.y + to.y) / 2) * 0.72;
                const start = boxEdge(from, controlX, controlY, 3), end = boxEdge(to, controlX, controlY, 7);
                const labelX = 0.25 * start.x + 0.5 * controlX + 0.25 * end.x, labelY = 0.25 * start.y + 0.5 * controlY + 0.25 * end.y;
                return (
                  <g key={`rel-${index}`} className={`cmap-rel rel-${type} ${active ? "active" : focusId || searching ? "dim" : ""}`}>
                    <path d={`M${start.x} ${start.y} Q${controlX} ${controlY} ${end.x} ${end.y}`}
                      {...(directed.includes(type) ? { markerEnd: `url(#${markerId}-${type})` } : {})} />
                    {active && <text x={labelX} y={labelY} textAnchor="middle" className="cmap-rel-label">{item.label.length > 30 ? `${item.label.slice(0, 29)}…` : item.label}</text>}
                  </g>
                );
              })}

              {layout.nodes.map((node) => {
                const box = nodeSize[node.kind];
                if (node.kind === "center") {
                  return (
                    <g key={node.id} className="cmap-center" transform={`translate(${node.x} ${node.y})`}>
                      <rect x={-box.width / 2} y={-box.height / 2} width={box.width} height={box.height} rx={14} />
                      <NodeLabel label={node.label} perLine={22} lineHeight={18} />
                    </g>
                  );
                }
                if (node.kind === "topic") {
                  return (
                    <g key={node.id} className={`cmap-topic branch-${node.branch % 6} ${focusId && selectedNode?.kind === "concept" && selectedNode.topicId !== node.id ? "dim" : ""}`} transform={`translate(${node.x} ${node.y})`}>
                      <rect x={-box.width / 2} y={-box.height / 2} width={box.width} height={box.height} rx={23} />
                      <NodeLabel label={node.label} perLine={20} lineHeight={14} />
                    </g>
                  );
                }
                const state = nodeState(node.id);
                return (
                  <g key={node.id} role="button" tabIndex={0} aria-pressed={selected?.id === node.id} aria-label={node.label}
                    className={`cmap-node branch-${node.branch % 6} ${state}`} transform={`translate(${node.x} ${node.y})`}
                    onClick={() => { if (!dragged.current) choose(node.id); }}
                    onPointerEnter={() => setHoverId(node.id)} onPointerLeave={() => setHoverId(null)}
                    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(node.id); } }}>
                    <rect className="cmap-node-box" x={-box.width / 2} y={-box.height / 2} width={box.width} height={box.height} rx={9} />
                    <rect className="cmap-node-accent" x={-box.width / 2 + 6} y={-box.height / 2 + 9} width={3} height={box.height - 18} rx={1.5} />
                    <NodeLabel label={node.label} perLine={18} />
                    {node.lectures > 1 && (
                      <g className="cmap-shared" transform={`translate(${box.width / 2 - 6} ${-box.height / 2 + 4})`}>
                        <circle r={10} /><text textAnchor="middle" y={4}>{node.lectures}</text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
          <p className="cmap-hint small">Drag to move · scroll or pinch to zoom · select a concept for details</p>
        </div>

        <ul className="cmap-legend" aria-label="Map key">
          <li><span className="cmap-key-shared">2</span> number of lectures a concept appears in</li>
          {(Object.keys(relationInfo) as ConceptRelationType[]).filter((type) => relationCounts.has(type)).map((type) => (
            <li key={type} title={relationInfo[type].hint}><span className={`cmap-key rel-${type}`} /> {relationInfo[type].name}</li>
          ))}
        </ul>
      </section>

      <aside className="cmap-panel" aria-live="polite">
        {!selected ? (
          <>
            <p className="eyebrow">Map overview</p>
            <h2 className="cmap-panel-title">{map.title}</h2>
            <dl className="cmap-stats">
              <div><dt>Concepts</dt><dd>{map.concepts.length}</dd></div>
              <div><dt>Themes</dt><dd>{topics.length}</dd></div>
              <div><dt>Connections</dt><dd>{map.relationships.length}</dd></div>
              <div><dt>Sources</dt><dd>{sourceCount}</dd></div>
            </dl>
            <h3 className="cmap-heading"><Layers size={15} aria-hidden /> Themes</h3>
            <ul className="cmap-themes">
              {topics.map((topic) => topic.kind === "topic" && (
                <li key={topic.id} className={`branch-${topic.branch % 6}`}><span className="cmap-dot" /> <span className="min-w-0 flex-1">{topic.label}</span><span className="small">{topic.count} concept{topic.count === 1 ? "" : "s"}</span></li>
              ))}
            </ul>
            {shared.length > 0 && (
              <>
                <h3 className="cmap-heading"><Share2 size={15} aria-hidden /> Taught in more than one lecture</h3>
                <div className="cmap-chips">
                  {shared.map((concept) => (
                    <button key={concept.id} type="button" className="cmap-chip" aria-label={`Open ${concept.name}`} onClick={() => choose(concept.id, true)}>
                      {concept.name} <span className="cmap-chip-count">{lectureCount(concept)}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <p className="cmap-tip"><Sparkles size={15} aria-hidden /> Select any concept on the map to read its definition, see what it connects to and open the lecture it comes from.</p>
          </>
        ) : (
          <>
            <div className="cmap-panel-head">
              <span className="badge">{selected.topic}</span>
              <button type="button" className="cmap-close" aria-label="Close concept details" onClick={() => onSelect(null)}><X size={16} /></button>
            </div>
            <h2 className="cmap-panel-title">{selected.name}</h2>
            {lectureCount(selected) > 1 && <p className="cmap-multi"><Share2 size={14} aria-hidden /> Appears in {lectureCount(selected)} lectures</p>}

            <AskLexiButton label="Ask Lexi about this concept" quote={selected.name} context={{ kind: "concept", topic: selected.name, details: [
              { label: "Concept", text: `${selected.name} (theme: ${selected.topic})` },
              ...(selected.definition ? [{ label: "Definition", text: selected.definition }] : []),
              ...(selected.explanation ? [{ label: "Academic explanation", text: selected.explanation }] : []),
              ...(selected.examples?.length ? [{ label: "Examples from the materials", text: selected.examples.join(" | ") }] : []),
              { label: "Connections stated in the materials", text: links.length === 0 ? "None stated." : links.flatMap((item) => {
                const outgoing = item.from === selected.id;
                const other = byId.get(outgoing ? item.to : item.from);
                return other ? [outgoing ? `${selected.name} ${item.label} ${other.name}` : `${other.name} ${item.label} ${selected.name}`] : [];
              }).join("; ") },
              { label: "Appears in", text: selected.sources.map((source) => source.title).join(", ") || "Not recorded" },
            ] }} />

            <h3 className="cmap-heading">In simple words</h3>
            <p className="cmap-definition">{selected.definition}</p>

            <h3 className="cmap-heading">Academic explanation</h3>
            <p className="cmap-text">{selected.explanation}</p>

            {(selected.examples?.length ?? 0) > 0 && (
              <>
                <h3 className="cmap-heading">Examples from your materials</h3>
                <ul className="cmap-examples">{selected.examples?.map((example, index) => <li key={index}>{example}</li>)}</ul>
              </>
            )}

            <h3 className="cmap-heading">Related concepts</h3>
            {links.length === 0 ? (
              <p className="small">Your materials do not state a direct link between this concept and another one.</p>
            ) : (
              <ul className="cmap-links">
                {links.map((item, index) => {
                  const outgoing = item.from === selected.id;
                  const other = byId.get(outgoing ? item.to : item.from);
                  if (!other) return null;
                  const type = relationType(item);
                  return (
                    <li key={index}>
                      <button type="button" className={`cmap-link rel-${type}`} aria-label={`${other.name}, ${relationInfo[type].name}`} onClick={() => choose(other.id, true)}>
                        <span className="cmap-link-bar" />
                        <span className="min-w-0">
                          <span className="cmap-link-name">{other.name}</span>
                          <span className="small block">{outgoing ? `${selected.name} ${item.label} ${other.name}` : `${other.name} ${item.label} ${selected.name}`}</span>
                        </span>
                        <span className="cmap-link-type">{relationInfo[type].name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <h3 className="cmap-heading">Where it appears</h3>
            <ul className="cmap-sources">
              {selected.sources.map((source) => (
                <li key={source.id}>
                  <span className="icon-box small-box">{source.kind === "lecture" ? <BookOpen size={15} /> : <FileText size={15} />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="small block">{source.kind === "lecture" ? "Lecture and notes" : "Presentation"}</span>
                    {source.kind === "lecture" ? (
                      <Link className="cmap-source-link" to="/lectures/$lectureId" params={{ lectureId: source.id }}>{source.title}</Link>
                    ) : (
                      <Link className="cmap-source-link" to="/courses/$courseId" params={{ courseId }}>{source.title}</Link>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
    </div>
  );
}

function MapSkeleton() {
  return (
    <div className="cmap-skeleton" aria-hidden>
      <span className="s-center" /><span className="s-a" /><span className="s-b" /><span className="s-c" /><span className="s-d" /><span className="s-e" />
    </div>
  );
}

export function ConceptMap() {
  const loadLibrary = useServerFn(getStudyLibrary);
  const loadMap = useServerFn(getConceptMap);
  const queryClient = useQueryClient();
  const library = useQuery({ queryKey: ["study-library"], queryFn: () => loadLibrary() });
  const [chosenCourse, setChosenCourse] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const courses = library.data?.courses ?? [];
  // With a single course there is nothing to choose.
  const courseId = chosenCourse || (courses.length === 1 ? courses[0]?.id ?? "" : "");
  const map = useQuery({
    queryKey: ["concept-map", courseId], enabled: Boolean(courseId), retry: false,
    queryFn: () => continueAfterPause(() => loadMap({ data: { courseId, refresh: false } }), { label: "The concept map" }),
  });
  const rebuild = useMutation({
    mutationFn: () => continueAfterPause(() => loadMap({ data: { courseId, refresh: true } }), { label: "The concept map" }),
    onSuccess: (result) => { queryClient.setQueryData(["concept-map", courseId], result); setSelectedId(null); },
  });
  const data = map.data;

  return (
    <Shell title="Concept Map">
      <div className="page-heading cmap-heading-row">
        <div>
          <h1>See how ideas connect</h1>
          <p className="sub">The concepts from a course's lectures, notes and presentations, grouped by theme and linked to where they are taught.</p>
        </div>
        <div className="cmap-actions">
          {courses.length > 0 && (
            <label className="cmap-course">
              <span className="sr-only">Course</span>
              <select id="map-course" className="filter-select" value={courseId} onChange={(event) => { setChosenCourse(event.target.value); setSelectedId(null); rebuild.reset(); }}>
                <option value="">Choose a course</option>
                {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
              </select>
            </label>
          )}
          {data?.map && (
            <Button variant="outline" disabled={rebuild.isPending} onClick={() => rebuild.mutate()}>
              <RefreshCw size={16} className={rebuild.isPending ? "animate-spin" : ""} /> {rebuild.isPending ? "Rebuilding…" : "Rebuild map"}
            </Button>
          )}
        </div>
      </div>

      {rebuild.isError && <ErrorState message={errorText(rebuild.error, "The map could not be rebuilt. Your saved map is unchanged.")} onRetry={() => rebuild.mutate()} />}

      {library.isPending ? (
        <div className="panel"><LoadingState label="Loading your courses…" /></div>
      ) : library.isError ? (
        <ErrorState message="Your courses could not be loaded." onRetry={() => void library.refetch()} retrying={library.isFetching} />
      ) : courses.length === 0 ? (
        <div className="panel">
          <EmptyState icon={FolderPlus} title="No courses yet" text="A concept map is built from a course's lectures and presentations. Create your first course, then add a lecture or upload slides.">
            <Button asChild><Link to="/courses">Create a course</Link></Button>
          </EmptyState>
        </div>
      ) : !courseId ? (
        <div className="panel">
          <EmptyState icon={Network} title="Choose a course" text="Pick a course above to see how its concepts connect across lectures and presentations." />
        </div>
      ) : map.isPending || rebuild.isPending ? (
        <div className="panel cmap-building">
          <AiProgress active label={rebuild.isPending ? "Rebuilding your concept map" : "Reading your materials and building the map"} />
          <MapSkeleton />
          <p className="small text-center">Lexi Bridge is reading this course's transcripts, notes and slides. This usually takes under a minute.</p>
        </div>
      ) : map.isError ? (
        <ErrorState message={errorText(map.error, "This concept map could not be built. Nothing was changed; please try again.")} onRetry={() => void map.refetch()} retrying={map.isFetching} />
      ) : !data?.map ? (
        <div className="panel">
          <EmptyState icon={BookOpen} title="No materials to map yet" text="This course has no lecture transcript or presentation with readable text. Record or upload a lecture, or add slides to the course, and the map will be built from them.">
            <Button asChild><Link to="/live-lecture">Add a lecture</Link></Button>
            <Button asChild variant="outline"><Link to="/courses/$courseId" params={{ courseId }}>Open this course</Link></Button>
          </EmptyState>
        </div>
      ) : (
        <>
          <p className="small mb-3">
            {data.map.concepts.length} concept{data.map.concepts.length === 1 ? "" : "s"} from {data.sources.length} source{data.sources.length === 1 ? "" : "s"}.
            {data.reused ? " Saved map — it is rebuilt automatically when you add materials." : " Built from your current materials."}
          </p>
          {data.map.concepts.length < 4 && (
            <p className="empty-note mb-4" role="status">
              There is not enough material yet for a full map — only {data.map.concepts.length} concept{data.map.concepts.length === 1 ? " was" : "s were"} found. Add more lectures or slides to this course, then choose Rebuild map.
            </p>
          )}
          <ConceptMapView map={data.map} courseId={courseId} selectedId={selectedId} onSelect={setSelectedId} />
        </>
      )}
    </Shell>
  );
}
