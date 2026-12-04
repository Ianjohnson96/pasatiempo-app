// Reading an equipment list pasted or exported from a spreadsheet (CSV or
// tab-separated). Pure and tested (csv.test.ts); the import screen shows a
// preview before anything is saved.

export type ImportField = "name" | "area" | "category" | "tag" | "make" | "model" | "serial" | "warrantyEndsOn" | "vendorName" | "vendorPhone";

export const FIELD_LABEL: Record<ImportField, string> = {
  name: "Name",
  area: "Area",
  category: "Type",
  tag: "Number or tag",
  make: "Make",
  model: "Model",
  serial: "Serial",
  warrantyEndsOn: "Warranty ends",
  vendorName: "Vendor",
  vendorPhone: "Vendor phone",
};

/** Header words that mean each field, so most spreadsheets map themselves. */
const GUESS: [ImportField, RegExp][] = [
  ["name", /^(name|item|equipment|description|asset)$/i],
  ["area", /^(area|location|where|room|department)$/i],
  ["category", /^(type|category|kind)$/i],
  ["tag", /^(tag|number|no\.?|#|cart( ?(no|number|#))?|asset ?tag|unit)$/i],
  ["make", /^(make|brand|manufacturer)$/i],
  ["model", /^model$/i],
  ["serial", /^(serial|serial ?(no|number|#)|s\/n|sn)$/i],
  ["warrantyEndsOn", /warrant/i],
  ["vendorPhone", /phone/i],
  ["vendorName", /^(vendor|supplier|service ?company|contractor)$/i],
];

/** Split CSV or TSV text into rows, honouring quotes ("a, b" stays one cell). */
export function parseTable(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep = firstLine.split("\t").length > firstLine.split(",").length ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell.trim());
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((x) => x)) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell.trim());
  if (row.some((x) => x)) rows.push(row);
  return rows;
}

/** Best guess at which column holds which field, from the header row. */
export function guessMapping(header: string[]): Partial<Record<ImportField, number>> {
  const out: Partial<Record<ImportField, number>> = {};
  header.forEach((h, i) => {
    const hit = GUESS.find(([f, re]) => re.test(h.trim()) && out[f] === undefined);
    if (hit) out[hit[0]] = i;
  });
  if (out.name === undefined && header.length) out.name = 0;
  return out;
}

/** "12/31/2027", "2027-12-31", "31 Dec 2027" → "2027-12-31", or "" when unreadable. */
export function toIsoDate(v: string): string {
  const s = v.trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (us) {
    const y = us[3].length === 2 ? `20${us[3]}` : us[3];
    return `${y}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? "" : new Date(t).toISOString().slice(0, 10);
}

export type ImportRecord = Partial<Record<ImportField, string>> & { name: string };

export function toRecords(rows: string[][], map: Partial<Record<ImportField, number>>, hasHeader: boolean): ImportRecord[] {
  return (hasHeader ? rows.slice(1) : rows)
    .map((r) => {
      const rec: Partial<Record<ImportField, string>> = {};
      for (const [f, i] of Object.entries(map) as [ImportField, number][]) if (i != null && i >= 0) rec[f] = r[i]?.trim() ?? "";
      if (rec.warrantyEndsOn) rec.warrantyEndsOn = toIsoDate(rec.warrantyEndsOn);
      return { ...rec, name: rec.name ?? "" };
    })
    .filter((r) => r.name);
}
