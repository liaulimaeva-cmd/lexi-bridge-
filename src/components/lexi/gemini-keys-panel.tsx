import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { KeyRound, Plus, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { statusLabels } from "@/lib/gemini-keys";
import {
  addGeminiKey,
  listGeminiKeys,
  removeGeminiKey,
  replaceGeminiKey,
  setGeminiFailover,
  setPrimaryGeminiKey,
  testGeminiKey,
  updateGeminiKey,
} from "@/lib/gemini-keys.functions";
import { EmptyState, ErrorState, LoadingState } from "./states";

const serverApi = {
  list: listGeminiKeys,
  add: addGeminiKey,
  remove: removeGeminiKey,
  replace: replaceGeminiKey,
  failover: setGeminiFailover,
  primary: setPrimaryGeminiKey,
  test: testGeminiKey,
  update: updateGeminiKey,
};
export type GeminiKeysApi = typeof serverApi;
type KeyList = Awaited<ReturnType<typeof listGeminiKeys>>;
type KeyView = KeyList["keys"][number];
type Notice = { text: string; error: boolean };

function when(value: string | null): string {
  if (!value) return "Not yet";
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Settings section for a student's Gemini keys. The key itself is typed once and never shown again. */
export function GeminiKeysPanel({ instructions, onConnectedChange, api = serverApi }: { instructions?: ReactNode; onConnectedChange?: (connected: boolean) => void; api?: GeminiKeysApi }) {
  const [list, setList] = useState<KeyList | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState("");
  const [name, setName] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [project, setProject] = useState("");
  const [editing, setEditing] = useState<{ id: string; mode: "details" | "replace" | "remove"; label: string; project: string; apiKey: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await api.list();
      setList(result);
      setLoadError("");
      onConnectedChange?.(result.keys.length > 0);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load your Gemini keys.");
    }
  }, [api, onConnectedChange]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(tag: string, action: () => Promise<{ success: boolean; message: string }>, after?: () => void) {
    setBusy(tag);
    setNotice(null);
    try {
      const result = await action();
      setNotice({ text: result.message, error: !result.success });
      if (result.success) after?.();
      await load();
    } catch (error) {
      setNotice({ text: error instanceof Error && error.message ? error.message : "That did not work. Please try again.", error: true });
    } finally {
      setBusy("");
    }
  }

  function add(event: FormEvent) {
    event.preventDefault();
    const label = name.trim() || (list && list.keys.length > 0 ? `Backup ${list.keys.length}` : "Primary");
    void run("add", () => api.add({ data: { label, apiKey: apiKey.trim(), projectLabel: project.trim() } }), () => {
      setName("");
      setApiKey("");
      setProject("");
    });
  }

  const keys = list?.keys ?? [];
  const full = list ? keys.length >= list.maxKeys : false;

  return (
    <section className="gemini-keys mt-7" aria-labelledby="gemini-keys-title">
      <h3 id="gemini-keys-title" className="flex items-center gap-2"><KeyRound size={17} /> Gemini API Keys</h3>
      <p className="small mt-2">
        Use your own Gemini keys for notes, exams and study tools. If one key reaches its limit, Lexi Bridge can continue with the next one, so your work is not interrupted.
      </p>

      <div className="gemini-quota-note" role="note">
        <strong>How limits work.</strong> Google counts usage per Google project, not per key. Two keys created in the same project share one limit, so a second key only helps when it comes from a different project. Lexi Bridge cannot see how much of a limit is left; it only knows when Google refuses a request.
      </div>

      {list && (
        <label className="gemini-switch">
          <input
            type="checkbox"
            className="!w-4 !h-4 shrink-0"
            checked={list.failover}
            disabled={busy !== ""}
            onChange={(event) => void run("failover", () => api.failover({ data: { enabled: event.target.checked } }))}
          />
          <span>
            <span className="font-semibold block">Switch keys automatically</span>
            <span className="small block">When the key in use reaches a limit or is rejected, continue with the next available key. When off, only your primary key is used.</span>
          </span>
        </label>
      )}

      {notice && (
        <p className={`empty-note mt-3 ${notice.error ? "auth-error" : ""}`} role={notice.error ? "alert" : "status"}>{notice.text}</p>
      )}

      {loadError ? (
        <div className="mt-4"><ErrorState message={loadError} onRetry={() => void load()} /></div>
      ) : !list ? (
        <div className="mt-4"><LoadingState label="Loading your Gemini keys…" rows={2} /></div>
      ) : keys.length === 0 ? (
        <div className="mt-4"><EmptyState icon={KeyRound} title="No Gemini key connected yet" text="Add your first key below to turn on notes, exams and study tools." /></div>
      ) : (
        <ul className="gemini-key-list">
          {keys.map((key) => (
            <KeyCard
              key={key.id}
              item={key}
              busy={busy}
              editing={editing?.id === key.id ? editing : null}
              onEdit={setEditing}
              onTest={() => void run(`test-${key.id}`, () => api.test({ data: { id: key.id } }))}
              onPrimary={() => void run(`primary-${key.id}`, () => api.primary({ data: { id: key.id } }))}
              onToggle={() => void run(`toggle-${key.id}`, () => api.update({ data: { id: key.id, enabled: !key.enabled } }))}
              onSaveDetails={(label, projectLabel) => void run(`save-${key.id}`, () => api.update({ data: { id: key.id, label, projectLabel } }), () => setEditing(null))}
              onReplace={(value) => void run(`replace-${key.id}`, () => api.replace({ data: { id: key.id, apiKey: value } }), () => setEditing(null))}
              onRemove={() => void run(`remove-${key.id}`, () => api.remove({ data: { id: key.id } }), () => setEditing(null))}
            />
          ))}
        </ul>
      )}

      {list && (
        <form className="gemini-add" onSubmit={add}>
          <h4 className="flex items-center gap-2"><Plus size={16} /> Add API Key</h4>
          {full ? (
            <p className="small mt-2">You have connected {list.maxKeys} keys, the most one account can hold. Remove one to add another.</p>
          ) : (
            <>
              <div className="gemini-add-grid">
                <div className="field">
                  <label htmlFor="gemini-key-name">Name</label>
                  <input id="gemini-key-name" maxLength={60} placeholder={keys.length > 0 ? `Backup ${keys.length}` : "Primary"} value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="gemini-key-project">Google project (optional)</label>
                  <input id="gemini-key-project" maxLength={80} placeholder="e.g. My study project" value={project} onChange={(event) => setProject(event.target.value)} />
                </div>
              </div>
              <div className="field mt-3">
                <label htmlFor="gemini-key">Gemini API Key</label>
                <input id="gemini-key" type="password" autoComplete="off" placeholder="Paste your Gemini API key" value={apiKey} onChange={(event) => setApiKey(event.target.value)} />
                <p className="small mt-2">Give keys from the same Google project the same project name, so Lexi Bridge knows they share one limit.</p>
              </div>
              {instructions}
              <Button type="submit" className="mt-3" disabled={busy !== "" || !apiKey.trim()}>
                {busy === "add" ? "Checking…" : "Add API Key"}
              </Button>
            </>
          )}
        </form>
      )}
    </section>
  );
}

type Editing = { id: string; mode: "details" | "replace" | "remove"; label: string; project: string; apiKey: string };

function KeyCard({
  item,
  busy,
  editing,
  onEdit,
  onTest,
  onPrimary,
  onToggle,
  onSaveDetails,
  onReplace,
  onRemove,
}: {
  item: KeyView;
  busy: string;
  editing: Editing | null;
  onEdit: (value: Editing | null) => void;
  onTest: () => void;
  onPrimary: () => void;
  onToggle: () => void;
  onSaveDetails: (label: string, project: string) => void;
  onReplace: (apiKey: string) => void;
  onRemove: () => void;
}) {
  const working = busy !== "";
  const start = (mode: Editing["mode"]) => onEdit({ id: item.id, mode, label: item.label, project: item.projectLabel, apiKey: "" });
  const project = item.projectLabel || (item.detectedProject ? `Project ${item.detectedProject}` : "Not given");

  return (
    <li className="gemini-key-card" aria-label={`Gemini key ${item.label}`}>
      <div className="gemini-key-head">
        <div className="min-w-0">
          <p className="font-semibold break-words">
            {item.label}
            {item.isPrimary && <span className="gemini-primary"><Star size={12} aria-hidden /> Primary</span>}
          </p>
          <p className="small gemini-mask">{item.maskedKey}</p>
        </div>
        <span className={`gemini-status ${item.status}`}>{statusLabels[item.status]}</span>
      </div>

      <dl className="gemini-key-facts">
        <div><dt>Google project</dt><dd>{project}{item.projectLabel && item.detectedProject ? ` (Google reports project ${item.detectedProject})` : ""}</dd></div>
        <div><dt>Last successful use</dt><dd>{when(item.lastSuccessAt)}</dd></div>
        {item.lastError && <div><dt>Last error</dt><dd>{item.lastError}{item.lastErrorAt ? ` (${when(item.lastErrorAt)})` : ""}</dd></div>}
        {item.retryAt && <div><dt>Next try</dt><dd>Lexi Bridge will try this key again after {when(item.retryAt)}. Google does not say when the limit resets.</dd></div>}
        {item.sharesQuotaWith.length > 0 && <div><dt>Shared limit</dt><dd>Same project as {item.sharesQuotaWith.join(", ")}: these keys share one limit.</dd></div>}
      </dl>

      {editing?.mode === "details" && (
        <form className="gemini-key-edit" onSubmit={(event) => { event.preventDefault(); onSaveDetails(editing.label.trim(), editing.project.trim()); }}>
          <div className="gemini-add-grid">
            <div className="field"><label htmlFor={`name-${item.id}`}>Name</label><input id={`name-${item.id}`} maxLength={60} value={editing.label} onChange={(event) => onEdit({ ...editing, label: event.target.value })} /></div>
            <div className="field"><label htmlFor={`project-${item.id}`}>Google project (optional)</label><input id={`project-${item.id}`} maxLength={80} value={editing.project} onChange={(event) => onEdit({ ...editing, project: event.target.value })} /></div>
          </div>
          <div className="gemini-key-actions"><Button type="submit" size="sm" disabled={working || !editing.label.trim()}>Save</Button><Button type="button" size="sm" variant="ghost" onClick={() => onEdit(null)}>Cancel</Button></div>
        </form>
      )}
      {editing?.mode === "replace" && (
        <form className="gemini-key-edit" onSubmit={(event) => { event.preventDefault(); onReplace(editing.apiKey.trim()); }}>
          <div className="field"><label htmlFor={`replace-${item.id}`}>New key for {item.label}</label><input id={`replace-${item.id}`} type="password" autoComplete="off" placeholder="Paste the new Gemini API key" value={editing.apiKey} onChange={(event) => onEdit({ ...editing, apiKey: event.target.value })} /></div>
          <div className="gemini-key-actions"><Button type="submit" size="sm" disabled={working || !editing.apiKey.trim()}>{busy === `replace-${item.id}` ? "Checking…" : "Replace key"}</Button><Button type="button" size="sm" variant="ghost" onClick={() => onEdit(null)}>Cancel</Button></div>
        </form>
      )}
      {editing?.mode === "remove" && (
        <div className="gemini-key-edit" role="alertdialog" aria-label={`Remove ${item.label}`}>
          <p className="text-sm">Remove “{item.label}” from Lexi Bridge? The key itself stays in your Google account.</p>
          <div className="gemini-key-actions"><Button type="button" size="sm" variant="destructive" disabled={working} onClick={onRemove}>Yes, remove</Button><Button type="button" size="sm" variant="ghost" onClick={() => onEdit(null)}>Keep it</Button></div>
        </div>
      )}

      {!editing && (
        <div className="gemini-key-actions">
          <Button type="button" size="sm" variant="outline" disabled={working} onClick={onTest}>{busy === `test-${item.id}` ? "Testing…" : "Test connection"}</Button>
          {!item.isPrimary && <Button type="button" size="sm" variant="outline" disabled={working} onClick={onPrimary}>Make primary</Button>}
          <Button type="button" size="sm" variant="ghost" disabled={working} onClick={() => start("details")}>Edit name</Button>
          <Button type="button" size="sm" variant="ghost" disabled={working} onClick={() => start("replace")}>Replace key</Button>
          <Button type="button" size="sm" variant="ghost" disabled={working} onClick={onToggle}>{item.enabled ? "Turn off" : "Turn on"}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={working} onClick={() => start("remove")}>Remove key</Button>
        </div>
      )}
    </li>
  );
}
