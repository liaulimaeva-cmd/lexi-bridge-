import { AiProgress, ErrorState, LoadingState } from "../states";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Network, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "../shell";
import { getConceptMap, getStudyLibrary } from "@/lib/academic.functions";
import type { ConceptMap as ConceptMapData } from "@/lib/academic-tools";
import { errorText } from "./save-term-button";

type Concept = ConceptMapData["concepts"][number];
const lectureSources = (concept: Concept) => concept.sources.filter((source) => source.kind === "lecture").map((source) => source.id);

export function ConceptMapView({ map, courseId, selectedId, onSelect }: {
  map: ConceptMapData; courseId: string; selectedId: string | null; onSelect: (id: string) => void;
}) {
  const topics = [...new Set(map.concepts.map((concept) => concept.topic))];
  const column = 232, nodeWidth = 196, nodeHeight = 46, row = 64, top = 52;
  const positions = new Map<string, { x: number; y: number }>();
  let tallest = 0;
  topics.forEach((topic, topicIndex) => {
    const members = map.concepts.filter((concept) => concept.topic === topic);
    tallest = Math.max(tallest, members.length);
    members.forEach((concept, index) => positions.set(concept.id, { x: 18 + topicIndex * column, y: top + index * row }));
  });
  const byId = new Map(map.concepts.map((concept) => [concept.id, concept]));
  const width = Math.max(topics.length * column + 18, 320);
  const height = top + tallest * row + 12;
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const linked = map.relationships.filter((item) => item.from === selectedId || item.to === selectedId);

  return (
    <div className="two-columns concept-layout">
      <section className="panel concept-scroll">
        <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="group" aria-label={`Concept map: ${map.title}`}>
          {topics.map((topic, index) => (
            <text key={topic} x={18 + index * column} y={26} className="concept-topic">{topic.length > 28 ? `${topic.slice(0, 27)}…` : topic}</text>
          ))}
          {map.relationships.map((item, index) => {
            const from = positions.get(item.from), to = positions.get(item.to);
            const first = byId.get(item.from), second = byId.get(item.to);
            if (!from || !to || !first || !second) return null;
            const firstLectures = lectureSources(first), secondLectures = lectureSources(second);
            const cross = firstLectures.length > 0 && secondLectures.length > 0 && !firstLectures.some((id) => secondLectures.includes(id));
            const active = item.from === selectedId || item.to === selectedId;
            return (
              <line key={index} x1={from.x + nodeWidth / 2} y1={from.y + nodeHeight / 2} x2={to.x + nodeWidth / 2} y2={to.y + nodeHeight / 2}
                className={`concept-link ${cross ? "cross" : ""} ${active ? "active" : ""}`}><title>{`${first.name} ${item.label} ${second.name}`}</title></line>
            );
          })}
          {map.concepts.map((concept) => {
            const position = positions.get(concept.id);
            if (!position) return null;
            const shared = new Set(lectureSources(concept)).size > 1;
            return (
              <g key={concept.id} role="button" tabIndex={0} aria-pressed={selectedId === concept.id} aria-label={concept.name}
                className={`concept-node ${selectedId === concept.id ? "selected" : ""} ${shared ? "shared" : ""}`}
                onClick={() => onSelect(concept.id)}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(concept.id); } }}>
                <rect x={position.x} y={position.y} width={nodeWidth} height={nodeHeight} rx={8} />
                <text x={position.x + 12} y={position.y + 28}>{concept.name.length > 25 ? `${concept.name.slice(0, 24)}…` : concept.name}</text>
              </g>
            );
          })}
        </svg>
        <p className="small mt-3"><span className="concept-key shared" /> appears in several lectures <span className="concept-key cross ml-3" /> link between different lectures</p>
      </section>

      <section className="panel notes-body" aria-live="polite">
        {!selected ? (
          <p className="text-muted-foreground">Select a concept to see its definition, explanation and where it appears.</p>
        ) : (
          <>
            <span className="badge">{selected.topic}</span>
            <h2 className="mt-3">{selected.name}</h2>
            <h3>Definition</h3><p>{selected.definition}</p>
            <h3>Explanation</h3><p>{selected.explanation}</p>
            <h3>Where it appears</h3>
            <ul>
              {selected.sources.map((source) => (
                <li key={source.id}>
                  {source.kind === "lecture" ? (
                    <>Lecture &amp; notes: <Link className="text-primary underline" to="/lectures/$lectureId" params={{ lectureId: source.id }}>{source.title}</Link></>
                  ) : (
                    <>Presentation: <Link className="text-primary underline" to="/courses/$courseId" params={{ courseId }}>{source.title}</Link></>
                  )}
                </li>
              ))}
            </ul>
            {linked.length > 0 && <h3>Connections</h3>}
            <ul>
              {linked.map((item, index) => {
                const other = byId.get(item.from === selected.id ? item.to : item.from);
                if (!other) return null;
                return (
                  <li key={index}>
                    {item.from === selected.id ? `${item.label} → ` : `← ${item.label} `}
                    <button type="button" className="text-primary underline" onClick={() => onSelect(other.id)}>{other.name}</button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

export function ConceptMap() {
  const loadLibrary = useServerFn(getStudyLibrary);
  const loadMap = useServerFn(getConceptMap);
  const queryClient = useQueryClient();
  const library = useQuery({ queryKey: ["study-library"], queryFn: () => loadLibrary() });
  const [courseId, setCourseId] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const map = useQuery({
    queryKey: ["concept-map", courseId], enabled: Boolean(courseId), retry: false,
    queryFn: () => loadMap({ data: { courseId, refresh: false } }),
  });
  const rebuild = useMutation({
    mutationFn: () => loadMap({ data: { courseId, refresh: true } }),
    onSuccess: (result) => { queryClient.setQueryData(["concept-map", courseId], result); setSelectedId(null); },
  });

  return (
    <Shell title="Concept Map">
      <div className="page-heading">
        <div>
          <h1>See how ideas connect</h1>
          <p className="sub">Concepts from a course's lectures, notes and presentations, linked to where they appear.</p>
        </div>
        {map.data?.map && (
          <Button variant="outline" disabled={rebuild.isPending} onClick={() => rebuild.mutate()}>
            <RefreshCw size={16} /> {rebuild.isPending ? "Rebuilding..." : "Rebuild map"}
          </Button>
        )}
      </div>

      <div className="panel mb-6">
        <div className="field mb-0">
          <label htmlFor="map-course">Course</label>
          <select id="map-course" value={courseId} onChange={(e) => { setCourseId(e.target.value); setSelectedId(null); rebuild.reset(); }}>
            <option value="">Choose a course</option>
            {(library.data?.courses ?? []).map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
          </select>
          {library.data && library.data.courses.length === 0 && <span className="small">Create a course and add lectures to build a map.</span>}
          {library.isError && <span className="text-sm text-destructive" role="alert">Could not load your courses.</span>}
        </div>
      </div>

      <AiProgress active={rebuild.isPending} label="Rebuilding your concept map" />
      {rebuild.isError && <ErrorState message={errorText(rebuild.error, "Could not rebuild the map.")} onRetry={() => rebuild.mutate()} />}
      {!courseId ? (
        <div className="panel text-center"><Network size={28} className="mx-auto mb-3" /><p className="sub">Choose a course to see its concept map.</p></div>
      ) : map.isPending ? (
        <div className="panel"><AiProgress active label="Reading your materials and building the map" /><LoadingState label="Reading your materials and building the map. This can take a moment..." /></div>
      ) : map.isError ? (
        <ErrorState message={errorText(map.error, "Could not build this concept map.")} onRetry={() => void map.refetch()} retrying={map.isFetching} />
      ) : !map.data.map ? (
        <p className="panel text-center text-muted-foreground">This course has no lecture transcripts or presentations with readable text yet.</p>
      ) : (
        <>
          <p className="small mb-3">
            {map.data.map.concepts.length} concepts from {map.data.sources.length} source{map.data.sources.length === 1 ? "" : "s"}.
            {map.data.reused ? " Saved map — it rebuilds automatically when you add materials." : " Updated from your current materials."}
          </p>
          <ConceptMapView map={map.data.map} courseId={courseId} selectedId={selectedId} onSelect={setSelectedId} />
        </>
      )}
    </Shell>
  );
}
