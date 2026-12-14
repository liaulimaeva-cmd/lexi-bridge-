import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookA, Layers, Pencil, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "../shell";
import { getDictionary, getStudyLibrary, saveDictionaryEntry, type DictionaryEntry } from "@/lib/academic.functions";
import { errorText } from "./save-term-button";
import { AskLexiButton } from "../ask-lexi";

type Draft = {
  id?: string; term: string; originalLanguage: "English" | "Korean"; translation: string; simpleExplanation: string;
  academicDefinition: string; exampleUsage: string; context: string; relatedTerms: string; lectureId: string;
};
const emptyDraft: Draft = {
  term: "", originalLanguage: "English", translation: "", simpleExplanation: "", academicDefinition: "",
  exampleUsage: "", context: "", relatedTerms: "", lectureId: "",
};

export function Dictionary() {
  const queryClient = useQueryClient();
  const loadDictionary = useServerFn(getDictionary);
  const loadLibrary = useServerFn(getStudyLibrary);
  const save = useServerFn(saveDictionaryEntry);
  const dictionary = useQuery({ queryKey: ["dictionary"], queryFn: () => loadDictionary() });
  const library = useQuery({ queryKey: ["study-library"], queryFn: () => loadLibrary() });

  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState("all");
  const [courseId, setCourseId] = useState("all");
  const [lectureId, setLectureId] = useState("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState("");

  const mutation = useMutation({
    mutationFn: (value: Draft) =>
      save({
        data: {
          ...(value.id ? { id: value.id } : {}),
          term: value.term, originalLanguage: value.originalLanguage, translation: value.translation,
          simpleExplanation: value.simpleExplanation, academicDefinition: value.academicDefinition,
          exampleUsage: value.exampleUsage, context: value.context,
          relatedTerms: value.relatedTerms.split(",").map((item) => item.trim()).filter(Boolean),
          lectureId: value.lectureId || null,
        },
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["dictionary"] });
      setMessage(result.merged
        ? `“${result.entry.term}” was already in your dictionary, so the new details were added to it.`
        : `“${result.entry.term}” saved.`);
      setDraft(null);
    },
  });

  const entries = dictionary.data ?? [];
  const query = search.trim().toLocaleLowerCase();
  const filtered = entries.filter((entry) =>
    (language === "all" || entry.originalLanguage === language) &&
    (courseId === "all" || entry.courseId === courseId || entry.sources.some((source) => source.courseId === courseId)) &&
    (lectureId === "all" || entry.lectureId === lectureId || entry.sources.some((source) => source.lectureId === lectureId)) &&
    (!query || `${entry.term} ${entry.translation} ${entry.simpleExplanation} ${entry.academicDefinition}`.toLocaleLowerCase().includes(query)));

  function edit(entry: DictionaryEntry) {
    setMessage("");
    setDraft({
      id: entry.id, term: entry.term, originalLanguage: entry.originalLanguage, translation: entry.translation,
      simpleExplanation: entry.simpleExplanation, academicDefinition: entry.academicDefinition,
      exampleUsage: entry.exampleUsage, context: entry.context, relatedTerms: entry.relatedTerms.join(", "), lectureId: "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft) mutation.mutate(draft);
  }
  const field = (key: keyof Draft, value: string) => setDraft((current) => (current ? { ...current, [key]: value } : current));

  return (
    <Shell title="Academic Dictionary">
      <div className="page-heading">
        <div>
          <h1>Your academic dictionary</h1>
          <p className="sub">Terms collected from your lectures, plus the ones you add yourself.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link to="/practice"><Layers size={16} /> Practise terms</Link></Button>
          <Button onClick={() => { setMessage(""); mutation.reset(); setDraft({ ...emptyDraft }); }}><Plus size={16} /> Add term</Button>
        </div>
      </div>

      {message && <p className="empty-note mb-5" role="status">{message}</p>}

      {draft && (
        <form className="panel mb-6" onSubmit={submit}>
          <h2 className="mb-4">{draft.id ? "Edit term" : "Add a term"}</h2>
          <div className="form-grid">
            <div className="field"><label htmlFor="dict-term">Term</label><input id="dict-term" value={draft.term} maxLength={255} required onChange={(e) => field("term", e.target.value)} /></div>
            <div className="field"><label htmlFor="dict-language">Language of the term</label>
              <select id="dict-language" value={draft.originalLanguage} onChange={(e) => field("originalLanguage", e.target.value)}><option>English</option><option>Korean</option></select></div>
            <div className="field"><label htmlFor="dict-translation">Translation</label><input id="dict-translation" value={draft.translation} maxLength={1000} onChange={(e) => field("translation", e.target.value)} /></div>
            <div className="field"><label htmlFor="dict-related">Related terms (comma separated)</label><input id="dict-related" value={draft.relatedTerms} onChange={(e) => field("relatedTerms", e.target.value)} /></div>
            <div className="field"><label htmlFor="dict-simple">Simple explanation</label><textarea id="dict-simple" rows={2} value={draft.simpleExplanation} maxLength={3000} onChange={(e) => field("simpleExplanation", e.target.value)} /></div>
            <div className="field"><label htmlFor="dict-definition">Academic definition</label><textarea id="dict-definition" rows={2} value={draft.academicDefinition} maxLength={3000} onChange={(e) => field("academicDefinition", e.target.value)} /></div>
            <div className="field"><label htmlFor="dict-example">Example of usage</label><textarea id="dict-example" rows={2} value={draft.exampleUsage} maxLength={3000} onChange={(e) => field("exampleUsage", e.target.value)} /></div>
            <div className="field"><label htmlFor="dict-context">Original context</label><textarea id="dict-context" rows={2} value={draft.context} maxLength={5000} onChange={(e) => field("context", e.target.value)} /></div>
            <div className="field"><label htmlFor="dict-lecture">{draft.id ? "Add a source lecture (optional)" : "Source lecture (optional)"}</label>
              <select id="dict-lecture" value={draft.lectureId} onChange={(e) => field("lectureId", e.target.value)}>
                <option value="">No lecture</option>
                {(library.data?.lectures ?? []).map((lecture) => <option key={lecture.id} value={lecture.id}>{lecture.title}</option>)}
              </select>
              <span className="small">Terms linked to a lecture also appear in Vocabulary Practice.</span></div>
          </div>
          {mutation.isError && <p className="text-sm text-destructive mb-3" role="alert">{errorText(mutation.error, "Could not save this term.")}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Saving..." : "Save term"}</Button>
            <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
          </div>
        </form>
      )}

      <div className="toolbar flex-wrap">
        <div className="search-wrap"><Search /><input className="search-input" aria-label="Search dictionary" placeholder="Search terms, translations..." value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <select className="filter-select" aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}>
          <option value="all">All languages</option><option value="English">English</option><option value="Korean">Korean</option>
        </select>
        <select className="filter-select" aria-label="Course" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
          <option value="all">All courses</option>
          {(library.data?.courses ?? []).map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
        </select>
        <select className="filter-select" aria-label="Lecture" value={lectureId} onChange={(e) => setLectureId(e.target.value)}>
          <option value="all">All lectures</option>
          {(library.data?.lectures ?? []).map((lecture) => <option key={lecture.id} value={lecture.id}>{lecture.title}</option>)}
        </select>
        <span className="small ml-auto">{filtered.length} of {entries.length} terms</span>
      </div>

      {dictionary.isPending ? (
        <p className="panel text-center text-muted-foreground">Collecting terms from your lectures...</p>
      ) : dictionary.isError ? (
        <p className="panel text-center text-muted-foreground" role="alert">Could not load your dictionary. Please try again.</p>
      ) : filtered.length === 0 ? (
        <div className="panel text-center">
          <BookA size={28} className="mx-auto mb-3" />
          <h3>{entries.length === 0 ? "Your dictionary is empty" : "No terms match these filters"}</h3>
          <p className="sub text-sm">{entries.length === 0 ? "Save a lecture with academic terms, or add a term yourself." : "Try another search, language, course or lecture."}</p>
        </div>
      ) : (
        <div className="vocabulary-grid">
          {filtered.map((entry) => (
            <article className="panel vocabulary-card" key={entry.id}>
              <div className="flex justify-between items-start gap-3">
                <div className="min-w-0">
                  <h3 className="break-words">{entry.term}</h3>
                  {entry.translation && <span className="text-primary">{entry.translation}</span>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`badge ${entry.originalLanguage === "Korean" ? "korean" : ""}`}>{entry.originalLanguage}</span>
                  <Button variant="ghost" size="icon" aria-label={`Edit ${entry.term}`} onClick={() => edit(entry)}><Pencil size={15} /></Button>
                </div>
              </div>
              {entry.simpleExplanation && <p><b>In simple words:</b> {entry.simpleExplanation}</p>}
              {entry.academicDefinition && <p><b>Academic definition:</b> {entry.academicDefinition}</p>}
              {entry.exampleUsage && <p className="example">Example: {entry.exampleUsage}</p>}
              {entry.context && <p className="example">In the lecture: {entry.context}</p>}
              {entry.relatedTerms.length > 0 && <p className="small mt-3">Related: {entry.relatedTerms.join(", ")}</p>}
              <AskLexiButton className="mt-3" quote={entry.term} context={{ kind: "vocabulary", topic: entry.term, details: [
                { label: "Term", text: `${entry.term} (${entry.originalLanguage})` },
                ...(entry.translation ? [{ label: "Translation", text: entry.translation }] : []),
                ...(entry.simpleExplanation ? [{ label: "Simple explanation", text: entry.simpleExplanation }] : []),
                ...(entry.academicDefinition ? [{ label: "Academic definition", text: entry.academicDefinition }] : []),
                ...(entry.exampleUsage ? [{ label: "Example", text: entry.exampleUsage }] : []),
                ...(entry.context ? [{ label: "How it was used in the lecture", text: entry.context }] : []),
                ...(entry.relatedTerms.length ? [{ label: "Related terms", text: entry.relatedTerms.join(", ") }] : []),
              ] }} />
              <p className="small mt-3">
                {entry.sources.length === 0 ? "Added by you" : "From: "}
                {entry.sources.map((source, index) => (
                  <span key={`${source.lectureId}-${index}`}>
                    {index > 0 && ", "}
                    <Link className="text-primary underline" to="/lectures/$lectureId" params={{ lectureId: source.lectureId }}>{source.lectureTitle}</Link>
                  </span>
                ))}
              </p>
            </article>
          ))}
        </div>
      )}
    </Shell>
  );
}
