"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { importItems } from "@/lib/maintenance/actions";
import { FIELD_LABEL, guessMapping, parseTable, toRecords, type ImportField } from "@/lib/maintenance/csv";
import type { Area } from "@/lib/maintenance/types";
import Icon from "./Icon";

// Load a whole list at once (the cart fleet, the kitchen line): choose a CSV,
// or paste straight from Excel or Google Sheets, check the columns, see what
// will be added, then add it.

const FIELDS = Object.keys(FIELD_LABEL) as ImportField[];

export default function ImportEquipment({ areas }: { areas: Area[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [hasHeader, setHasHeader] = useState(true);
  const [map, setMap] = useState<Partial<Record<ImportField, number>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = useMemo(() => (text.trim() ? parseTable(text) : []), [text]);
  const header = rows[0] ?? [];
  const records = useMemo(() => toRecords(rows, map, hasHeader), [rows, map, hasHeader]);
  const areaNames = new Set(areas.map((a) => a.name.toLowerCase()));
  const unknownAreas = [...new Set(records.map((r) => r.area).filter((a): a is string => !!a && !areaNames.has(a.toLowerCase())))];
  const mapped = FIELDS.filter((f) => map[f] != null && map[f]! >= 0);

  function load(t: string) {
    setText(t);
    const r = parseTable(t);
    setMap(r.length ? guessMapping(r[0]) : {});
  }

  async function add() {
    setBusy(true);
    setError(null);
    const r = await importItems(records);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push("/admin/fix-me/equipment");
    router.refresh();
  }

  return (
    <>
      <div className="fx-card">
        <h2 className="fx-card-title">Your list</h2>
        <label className="fx-btn ghost" style={{ marginBottom: 12 }}>
          <Icon name="upload" /> Choose a CSV file
          <input type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={async (e) => e.target.files?.[0] && load(await e.target.files[0].text())} />
        </label>
        <label className="fx-field">
          <span className="fx-label">Or paste rows from Excel or Google Sheets</span>
          <textarea
            rows={6}
            value={text}
            onChange={(e) => load(e.target.value)}
            placeholder={"Name\tArea\tCart #\tMake\nCart\tCart barn\t1\tClub Car"}
            style={{ fontFamily: "ui-monospace, monospace", fontSize: 14 }}
          />
        </label>
        <label className="fx-toggle" style={{ borderTop: 0 }}>
          <span>The first row is column names</span>
          <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />
        </label>
      </div>

      {rows.length > 0 && (
        <div className="fx-card">
          <h2 className="fx-card-title">Which column is which</h2>
          <div className="fx-row2">
            {FIELDS.map((f) => (
              <label key={f} className="fx-field">
                <span className="fx-label">{FIELD_LABEL[f]}</span>
                <select value={map[f] ?? -1} onChange={(e) => setMap({ ...map, [f]: Number(e.target.value) })}>
                  <option value={-1}>Not in my list</option>
                  {header.map((h, i) => (
                    <option key={i} value={i}>
                      {hasHeader ? h || `Column ${i + 1}` : `Column ${i + 1} (${h})`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
      )}

      {records.length > 0 && (
        <div className="fx-card">
          <h2 className="fx-card-title">Check it</h2>
          <p className="fx-hint" style={{ marginTop: 0 }}>
            {records.length} {records.length === 1 ? "item" : "items"} will be added. Showing the first {Math.min(8, records.length)}.
          </p>
          {unknownAreas.length > 0 && (
            <div className="fx-notice">
              These areas aren&apos;t set up yet, so those items will have no area: {unknownAreas.join(", ")}. Add them in Settings first, or fix the names.
            </div>
          )}
          <div style={{ overflowX: "auto" }}>
            <table className="fx-table">
              <thead>
                <tr>
                  {mapped.map((f) => (
                    <th key={f}>{FIELD_LABEL[f]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.slice(0, 8).map((r, i) => (
                  <tr key={i}>
                    {mapped.map((f) => (
                      <td key={f}>{r[f] || <span className="fx-hint">—</span>}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {error && <div className="fx-notice err">{error}</div>}
      {records.length > 0 && (
        <div className="fx-actionbar">
          <button className="fx-btn block" onClick={add} disabled={busy}>
            {busy ? "Adding…" : `Add ${records.length} ${records.length === 1 ? "item" : "items"}`}
          </button>
        </div>
      )}
    </>
  );
}
