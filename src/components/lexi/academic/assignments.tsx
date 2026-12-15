import { continueAfterPause } from "@/lib/ai-pause";
import { AiProgress, ErrorState, LoadingState } from "../states";
import { useRef, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardList, FileUp, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "../shell";
import { AskLexiButton } from "../ask-lexi";
import { decodeAssignment, getDecodedAssignments, saveDecodedAssignment } from "@/lib/academic.functions";
import type { AssignmentFile, AssignmentResult } from "@/lib/academic-tools";
import { errorText, SaveTermButton } from "./save-term-button";

const fileTypes: Record<string, AssignmentFile["mimeType"]> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const maxFileSize = 8 * 1024 * 1024;

function List({ title, items, empty }: { title: string; items: string[]; empty?: string }) {
  if (items.length === 0 && !empty) return null;
  return (
    <>
      <h3>{title}</h3>
      {items.length === 0 ? <p>{empty}</p> : <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>}
    </>
  );
}

export function AssignmentResultView({ decoded }: { decoded: AssignmentResult }) {
  return (
    <div className="notes-body">
      <h2>{decoded.title}</h2>
      <AskLexiButton label="Ask Lexi about this assignment" quote={decoded.title} context={{ kind: "assignment", topic: decoded.title, details: [
        { label: "What the professor expects", text: decoded.simpleSummary },
        ...(decoded.tasks.length ? [{ label: "Tasks", text: decoded.tasks.join(" | ") }] : []),
        ...(decoded.requirements.length ? [{ label: "Requirements quoted from the instructions", text: decoded.requirements.map((item) => `${item.requirement} (“${item.evidence}”)`).join(" | ") }] : []),
        { label: "Deadlines", text: decoded.deadlines.join(" | ") || "None stated in the instructions" },
        { label: "Word limits", text: decoded.wordLimits.join(" | ") || "None stated" },
        { label: "Submission format", text: decoded.submissionFormats.join(" | ") || "None stated" },
        ...(decoded.unclearInstructions.length ? [{ label: "Instructions that are unclear", text: decoded.unclearInstructions.join(" | ") }] : []),
      ] }} />
      <h3>What your professor expects</h3><p>{decoded.simpleSummary}</p>
      <List title="What you need to do" items={decoded.tasks} />
      <h3>Confirmed requirements</h3>
      {decoded.requirements.length === 0 && decoded.confirmedRequirements.length === 0 ? <p>No explicit requirements were found.</p> : (
        <ul>
          {decoded.requirements.map((item, index) => <li key={index}>{item.requirement} <span className="example">— “{item.evidence}”</span></li>)}
          {decoded.confirmedRequirements.map((item, index) => <li key={`c-${index}`}>{item}</li>)}
        </ul>
      )}
      <List title="Deadlines" items={decoded.deadlines} empty="No deadline is stated in the instructions." />
      <List title="Word limits" items={decoded.wordLimits} empty="No word limit is stated." />
      <List title="Submission format" items={decoded.submissionFormats} empty="No submission format is stated." />
      {decoded.unclearInstructions.length > 0 && (
        <div className="unclear-box">
          <h3>Unclear — ask your professor</h3>
          <ul>{decoded.unclearInstructions.map((item, index) => <li key={index}>{item}</li>)}</ul>
        </div>
      )}
      <h3>Suggested work plan</h3>
      <ol>{decoded.workPlan.map((item, index) => <li key={index}>{item}</li>)}</ol>
      {decoded.terminology.length > 0 && <h3>Difficult terms</h3>}
      {decoded.terminology.map((item) => (
        <div className="term-row" key={item.term}>
          <p><b>{item.term}</b> — {item.meaning}</p>
          <SaveTermButton entry={{ term: item.term, originalLanguage: "English", simpleExplanation: item.meaning, context: `From assignment: ${decoded.title}` }} />
        </div>
      ))}
    </div>
  );
}

export function Assignments() {
  const decode = useServerFn(decodeAssignment);
  const save = useServerFn(saveDecodedAssignment);
  const loadSaved = useServerFn(getDecodedAssignments);
  const queryClient = useQueryClient();
  const saved = useQuery({ queryKey: ["decoded-assignments"], queryFn: () => loadSaved() });
  const fileInput = useRef<HTMLInputElement>(null);
  const [instructions, setInstructions] = useState("");
  const [file, setFile] = useState<AssignmentFile | null>(null);
  const [fileError, setFileError] = useState("");
  const [openSavedId, setOpenSavedId] = useState<string | null>(null);

  const decoding = useMutation({
    mutationFn: () => continueAfterPause(() => decode({ data: { instructions, file } }), { label: "The assignment guide" }),
    onMutate: () => { setOpenSavedId(null); saving.reset(); },
  });
  const saving = useMutation({
    mutationFn: (result: NonNullable<typeof decoding.data>) =>
      save({ data: { instructions: result.instructions, sourceName: result.sourceName, decoded: result.decoded } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["decoded-assignments"] }),
  });

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    const mimeType = fileTypes[chosen.name.split(".").pop()?.toLowerCase() ?? ""];
    if (!mimeType) { setFileError("Use a PDF, Word (.docx), text file or image (PNG, JPG, WebP)."); return; }
    if (chosen.size === 0 || chosen.size > maxFileSize) { setFileError("The file must be between 1 byte and 8 MB."); return; }
    const reader = new FileReader();
    reader.onerror = () => setFileError("This file could not be read.");
    reader.onload = () => {
      const data = String(reader.result).split(",")[1] ?? "";
      if (!data) { setFileError("This file could not be read."); return; }
      setFileError("");
      setFile({ name: chosen.name, mimeType, data });
    };
    reader.readAsDataURL(chosen);
  }

  const opened = (saved.data ?? []).find((item) => item.id === openSavedId);
  const canDecode = instructions.trim().length >= 10 || file !== null;

  return (
    <Shell title="Assignment Decoder">
      <div className="page-heading">
        <div>
          <h1>Understand your assignment</h1>
          <p className="sub">Paste the instructions or upload them. Lexi explains what is expected — the work stays yours.</p>
        </div>
        <span className="badge"><ClipboardList size={13} className="mr-1" /> Explains, never submits</span>
      </div>

      <div className="two-columns">
        <section className="grid gap-5 content-start">
          <div className="panel">
            <div className="field">
              <label htmlFor="assignment-text">Assignment instructions</label>
              <textarea id="assignment-text" rows={9} maxLength={20000} value={instructions} placeholder="Paste the assignment brief here..." onChange={(e) => setInstructions(e.target.value)} />
            </div>
            <input ref={fileInput} type="file" className="hidden" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp" onChange={chooseFile} aria-label="Upload assignment file" />
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}><FileUp size={15} /> Upload document or image</Button>
              {file && (
                <span className="badge">{file.name}
                  <button type="button" className="ml-2" aria-label="Remove file" onClick={() => setFile(null)}><X size={12} /></button>
                </span>
              )}
            </div>
            {fileError && <p className="text-sm text-destructive mb-3" role="alert">{fileError}</p>}
            <Button disabled={!canDecode || decoding.isPending} onClick={() => decoding.mutate()}>
              <Sparkles size={15} /> {decoding.isPending ? "Decoding..." : "Decode assignment"}
            </Button>
            <div className="mt-3"><AiProgress active={decoding.isPending} label="Decoding your assignment instructions" />
            {decoding.isError && <ErrorState message={errorText(decoding.error, "Could not decode this assignment.")} onRetry={() => decoding.mutate()} />}</div>
          </div>

          <div className="panel">
            <h2>Saved assignments</h2>
            {saved.isPending ? <LoadingState label="Loading saved assignments..." rows={2} />
              : saved.isError ? <p className="text-sm text-destructive mt-3" role="alert">Could not load saved assignments.</p>
              : saved.data.length === 0 ? <p className="small mt-3">Decoded assignments you save will appear here.</p>
              : (
                <ul className="saved-list">
                  {saved.data.map((item) => (
                    <li key={item.id}>
                      <button type="button" className={openSavedId === item.id ? "active" : ""} onClick={() => setOpenSavedId(item.id)}>
                        <b>{item.title}</b>
                        <span className="small">{new Date(item.createdAt).toLocaleDateString()}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </div>
        </section>

        <section className="panel">
          {opened ? (
            <AssignmentResultView decoded={opened.decoded} />
          ) : decoding.data ? (
            <>
              <AssignmentResultView decoded={decoding.data.decoded} />
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {saving.isSuccess ? <span className="small" role="status">Saved to your assignments.</span> : (
                  <Button disabled={saving.isPending} onClick={() => saving.mutate(decoding.data)}>{saving.isPending ? "Saving..." : "Save decoded assignment"}</Button>
                )}
                {saving.isError && <span className="text-sm text-destructive" role="alert">Could not save. Try again.</span>}
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">Your decoded assignment will appear here: the tasks, confirmed requirements, anything unclear, and a step-by-step plan.</p>
          )}
        </section>
      </div>
    </Shell>
  );
}
