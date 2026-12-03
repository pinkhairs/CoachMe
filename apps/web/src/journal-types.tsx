import React, { useState } from "react";
import type { JournalType } from "./storage";

export function JournalTypes({ types, save, suggest }: {
  types: JournalType[];
  save: (types: JournalType[]) => void;
  suggest: (description: string) => Promise<JournalType>;
}) {
  const [draft, setDraft] = useState<JournalType[] | null>(null);
  const [description, describe] = useState("");
  const [error, warn] = useState("");
  const [busy, setBusy] = useState(false);
  async function propose() {
    setBusy(true);
    warn("");
    try {
      const proposal = await suggest(description.trim());
      setDraft(current => current && [...current, proposal]);
      describe("");
    } catch {
      warn("Could not suggest an entry type. You can still add one manually.");
    } finally {
      setBusy(false);
    }
  }
  if (!draft) return <button className="soft" onClick={() => setDraft(types)}>Edit entry types</button>;

  const normalized = draft.map(type => ({
    name: type.name.trim(),
    fields: type.fields.map(field => field.trim()),
  }));
  const valid = normalized.length > 0
    && new Set(normalized.map(type => type.name.toLowerCase())).size === normalized.length
    && normalized.every(type => type.name && type.fields.length && type.fields.every(Boolean)
      && new Set(type.fields.map(field => field.toLowerCase())).size === type.fields.length);

  const changeType = (index: number, change: Partial<JournalType>) =>
    setDraft(draft.map((type, i) => i === index ? { ...type, ...change } : type));

  return <fieldset disabled={busy}>
    <h2>Journal entry types</h2>
    <p>Changes apply to future entries. Saved entries keep their original fields.</p>
    {draft.map((type, i) => <article key={i}>
      <label>Entry type <input value={type.name} onChange={e => changeType(i, { name: e.target.value })}/></label>
      {type.fields.map((field, j) => <div key={j}>
        <label>Field {j + 1} <input value={field} onChange={e => changeType(i, {
          fields: type.fields.map((value, k) => k === j ? e.target.value : value),
        })}/></label>
        <button className="soft" onClick={() => changeType(i, { fields: type.fields.filter((_, k) => k !== j) })}>Remove field {j + 1}</button>
      </div>)}
      <button className="soft" onClick={() => changeType(i, { fields: [...type.fields, ""] })}>Add field</button>
      <button className="soft" onClick={() => setDraft(draft.filter((_, k) => k !== i))}>Remove entry type</button>
    </article>)}
    <label>Describe a new entry type<input value={description} onChange={event => describe(event.target.value)} /></label>
    <button className="soft" disabled={!description.trim()} onClick={propose}>Suggest entry type</button>
    {error && <p role="alert">{error}</p>}
    <button className="soft" onClick={() => setDraft([...draft, { name: "", fields: [""] }])}>Add entry type</button>
    <button disabled={!valid} onClick={() => { save(normalized); setDraft(null); }}>Save entry types</button>
    <button className="soft" onClick={() => setDraft(null)}>Cancel edits</button>
    {!valid && <p>Each entry type needs a unique name and at least one uniquely named field.</p>}
  </fieldset>;
}
