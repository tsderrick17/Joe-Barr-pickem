"use client";

import { useEffect, useRef, useState } from "react";
import { fetchWithSession } from "@/lib/auth-session";
import { reminderTemplates } from "@/lib/reminder-templates";
import { emailArtworkOptions, type EmailArtworkOptions } from "@/lib/email-artwork-options";
import { ChoiceChips } from "@/components/commissioner/choice-chips";
import { Plate, Switch, Titled } from "@/components/commissioner/desk-kit";

type Draft = { title: string; body: string; imageOptions: EmailArtworkOptions };
type Preview = { html: string; images: Array<{ kind: string; src: string }>; source: string; warning: string; templateId: string; subject?: string; phone?: { title: string; body: string } };

export function EmailArtworkStudio({ reminderId, onCloseReceipt, onSaved }: { reminderId?: string; onCloseReceipt: () => void; onSaved: () => void }) {
  const [templateId, setTemplateId] = useState("weekly_recap");
  const initial = reminderTemplates.find((item) => item.id === "weekly_recap")!;
  const [draft, setDraft] = useState<Draft>({ title: initial.title, body: initial.body, imageOptions: { density: "compact" } });
  const [overrides, setOverrides] = useState<Record<string, Draft>>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  // Saving or sending holds every control; a preview still drawing does not hold the Email type chips (a new choice replaces it).
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [phone, setPhone] = useState(true);
  const [height, setHeight] = useState(700);
  const [dirty, setDirty] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const generation = useRef(0);
  // The Bowl Pool announcements are worded in the app from the real schedule: they are previewed and sent to the Commissioner, never edited.
  const fixedWording = Boolean(reminderTemplates.find((item) => item.id === templateId)?.readOnly);

  async function render(id: string, values: Draft, receipt?: string) {
    const current = ++generation.current;
    setBusy(true); setError(""); setPreview(null);
    try {
      const response = await fetchWithSession("/api/admin/reminders/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(receipt ? { reminderId: receipt } : { templateId: id, title: values.title, message: values.body, imageOptions: values.imageOptions }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Preview could not be loaded.");
      if (current === generation.current) { setPreview(result); setDirty(false); }
    } catch (reason) { if (current === generation.current) setError(reason instanceof Error ? reason.message : "Preview could not be loaded."); }
    finally { if (current === generation.current) setBusy(false); }
  }

  const chosen = useRef<string | null>(null);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetchWithSession("/api/admin/reminder-templates");
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Email preferences could not be loaded.");
        const saved = Object.fromEntries((result.templates ?? []).map((item: Draft & { id: string }) => [item.id, { ...item, imageOptions: emailArtworkOptions(item.imageOptions) }]));
        const values = saved.weekly_recap ?? { title: initial.title, body: initial.body, imageOptions: { density: "compact" as const } };
        // A type chosen while this was loading wins: the first preview never replaces it.
        if (active) { setOverrides(saved); if (!chosen.current) { setDraft(values); void render("weekly_recap", values, reminderId); } }
      } catch (reason) { if (active) setError(reason instanceof Error ? reason.message : "Email preferences could not be loaded."); }
    }
    void load();
    return () => { active = false; };
  }, [reminderId, initial.title, initial.body]);

  useEffect(() => {
    const document = frame.current?.contentDocument;
    if (!document?.body) return;
    const observer = new ResizeObserver(() => setHeight(document.documentElement.scrollHeight));
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [preview, phone]);

  function choose(id: string) {
    chosen.current = id;
    const template = reminderTemplates.find((item) => item.id === id)!;
    const values = overrides[id] ?? { title: template.title, body: template.body, imageOptions: { density: "compact" as const } };
    setTemplateId(id); setDraft(values); setMessage(""); setDirty(false);
    void render(id, values);
  }

  async function save() {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetchWithSession("/api/admin/reminder-templates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: templateId, title: draft.title, message: draft.body }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Changes could not be saved.");
      setOverrides((current) => ({ ...current, [templateId]: draft }));
      setMessage("Saved for future emails. Already queued wording and sent receipts are unchanged.");
      onSaved();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Changes could not be saved."); }
    finally { setSaving(false); }
  }

  async function sendTest() {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetchWithSession("/api/admin/reminders/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template: templateId }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "The test could not be sent.");
      setMessage(result.message);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The test could not be sent."); }
    finally { setSaving(false); }
  }

  function edit(values: Partial<Draft>) { generation.current++; setDraft((current) => ({ ...current, ...values })); setDirty(true); setMessage(""); }

  // On the control desk (owner, 2026-11-30): the email type as chips, the wording in desk fields (or fixed words for the Bowl Pool
  // announcements), the switches, then the real email on its own white page in a dark well. The how-to is behind the "i".
  return <div id="email-artwork-studio"><Plate
    actions={reminderId ? <Switch onClick={onCloseReceipt}>Back to templates</Switch> : undefined}
    info="See the real email with its generated images. Change the wording, refresh the preview, then save."
    title="Email image studio"
  >
    {!reminderId ? <div className="cd-studio-fields">
      <div className="cd-field"><span id="email-type-label">Email type</span><ChoiceChips disabled={saving} label="Email type" onChange={choose} options={reminderTemplates.map((item) => ({ value: item.id, label: item.label }))} value={templateId} /></div>
      {fixedWording ? <div className="cd-fixed">
        <div className="cd-field"><span>Email subject</span><p>{preview?.subject ?? "…"}</p></div>
        <div className="cd-field"><Titled info="This message goes out once, on its own. Its words are written in the app and fill in from the real first game, so they are not edited here. Look it over, then send it to yourself." title="Phone notification" /><p>{preview?.phone ? `${preview.phone.title}: ${preview.phone.body}` : "…"}</p></div>
      </div> : <>
        <label className="cd-field"><span>Subject</span><input className="cd-input" maxLength={80} disabled={busy || saving} value={draft.title} onChange={(event) => edit({ title: event.target.value })} /></label>
        <div className="cd-field"><Titled info="Keep the week and date placeholders for automatic subjects. Standings and selections come from saved game data; correct results through Grading." title="Message" /><textarea aria-label="Message" className="cd-input" maxLength={220} disabled={busy || saving} rows={3} value={draft.body} onChange={(event) => edit({ body: event.target.value })} /></div>
      </>}
    </div> : null}
    <div className="cd-actions cd-row-actions">
      <Switch busy={busy} disabled={saving} onClick={() => void render(templateId, draft, reminderId)}>{busy ? "Rendering images…" : "Refresh preview"}</Switch>
      {!reminderId && !fixedWording ? <Switch disabled={busy || saving || dirty || !preview} lit onClick={() => void save()}>Save email changes</Switch> : null}
      {fixedWording ? <Switch disabled={busy || saving || !preview} lit onClick={() => void sendTest()}>Send this to my email and phone</Switch> : null}
      {!reminderId && !fixedWording ? <button className="cd-more" disabled={busy || saving} onClick={() => { const original = reminderTemplates.find((item) => item.id === templateId)!; edit({ title: original.title, body: original.body }); }} type="button">Use default wording</button> : null}
    </div>
    {dirty ? <p className="cd-warn-text">Not previewed yet. Refresh to see the changes before saving.</p> : null}
    {message ? <p className="cd-note" role="status">{message}</p> : null}
    {error ? <p className="cd-error" role="alert">{error}</p> : null}
    {preview ? <div className="cd-preview">
      <div className="cd-preview-head">
        <div><b>{preview.source}</b>{preview.warning ? <p className="cd-warn-text">{preview.warning}</p> : null}</div>
        <ChoiceChips label="Preview size" onChange={(size) => setPhone(size === "phone")} options={[{ value: "phone", label: "Phone" }, { value: "desktop", label: "Desktop" }]} value={phone ? "phone" : "desktop"} />
      </div>
      <iframe ref={frame} title="Actual email and image preview" sandbox="allow-same-origin" className="cd-preview-frame" style={{ width: phone ? 390 : 648, height }} srcDoc={`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0}*{box-sizing:border-box}a{pointer-events:none}</style></head><body>${preview.html}</body></html>`} onLoad={() => setHeight(frame.current?.contentDocument?.body.scrollHeight ?? 700)} />
      {preview.images.length ? <div className="cd-actions cd-row-actions">{preview.images.map((item) => <a className="cd-link" download={`pickem-${item.kind}.png`} href={item.src} key={item.kind}>Download {item.kind} image</a>)}</div> : <p className="cd-line-right">This email has no images.</p>}
    </div> : busy ? <p className="cd-line-right" role="status">Generating the email artwork…</p> : null}
  </Plate></div>;
}
