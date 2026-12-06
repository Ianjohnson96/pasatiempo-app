"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { deleteArea, deleteGroup, moveGroup, saveArea, saveGroup } from "@/lib/maintenance/actions";
import { canDeleteArea, groupAreas, describeUse, type AreaUse } from "@/lib/maintenance/areas";
import type { ActionResult, Area, AreaGroup } from "@/lib/maintenance/types";

// Settings → Areas (admins). Groups ("Hollins House") hold the areas people
// pick on the report form ("Taproom"). Groups: add, rename, reorder, delete
// when empty. Areas: add, rename, move to another group, hide, and delete if
// nothing has used them. Hidden areas fold away under their group.

type Msg = { at: string; text: string } | null;

export default function AreasEditor({ groups, areas, use }: { groups: AreaGroup[]; areas: Area[]; use: Record<string, AreaUse> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [newGroup, setNewGroup] = useState("");

  /** Run an action; on success refresh, on failure say why where it happened. */
  async function run<T>(at: string, fn: () => Promise<ActionResult<T>>): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) {
      setMsg({ at, text: r.error });
      return false;
    }
    router.refresh();
    return true;
  }

  const sections = groupAreas(areas, groups);

  async function addGroup(e: FormEvent) {
    e.preventDefault();
    if (!newGroup.trim()) return;
    if (await run("new-group", () => saveGroup({ label: newGroup }))) setNewGroup("");
  }

  return (
    <div className="fx-ar">
      {sections.map(({ group, areas: list }, i) => (
        <GroupSection
          key={group.key}
          group={group}
          areas={list}
          groups={groups}
          use={use}
          first={i === 0}
          last={i === sections.length - 1}
          busy={busy}
          msg={msg}
          run={run}
        />
      ))}

      <form className="fx-ar-newgroup" onSubmit={addGroup}>
        <h2 className="fx-ar-newgroup-title">Add a group</h2>
        <p className="fx-hint">A building or part of the club with its own areas, like Hollins House. Add its areas once it&apos;s made.</p>
        <div className="fx-ar-addrow">
          <input
            type="text"
            value={newGroup}
            onChange={(e) => setNewGroup(e.target.value)}
            placeholder="New group, e.g. Halfway house"
            maxLength={60}
            aria-label="New group name"
          />
          <button className="fx-btn small" disabled={busy || !newGroup.trim()}>
            Add group
          </button>
        </div>
        {msg?.at === "new-group" && <p className="fx-ar-err">{msg.text}</p>}
      </form>
    </div>
  );
}

interface SectionProps {
  group: AreaGroup;
  areas: Area[];
  groups: AreaGroup[];
  use: Record<string, AreaUse>;
  first: boolean;
  last: boolean;
  busy: boolean;
  msg: Msg;
  run: <T>(at: string, fn: () => Promise<ActionResult<T>>) => Promise<boolean>;
}

function GroupSection({ group, areas, groups, use, first, last, busy, msg, run }: SectionProps) {
  const [renaming, setRenaming] = useState(false);
  const [label, setLabel] = useState(group.label);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [newArea, setNewArea] = useState("");
  const at = `group-${group.key}`;
  const shown = areas.filter((a) => a.active);
  const hidden = areas.filter((a) => !a.active);

  async function rename(e: FormEvent) {
    e.preventDefault();
    if (label.trim() === group.label) return setRenaming(false);
    if (await run(at, () => saveGroup({ key: group.key, label }))) setRenaming(false);
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!newArea.trim()) return;
    if (await run(at, () => saveArea({ name: newArea, department: group.key }))) setNewArea("");
  }

  return (
    <section className="fx-ar-group" aria-labelledby={`${at}-h`}>
      {renaming ? (
        <form className="fx-ar-rename" onSubmit={rename}>
          <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} aria-label="Group name" autoFocus />
          <button className="fx-btn small" disabled={busy || !label.trim()}>
            Save
          </button>
          <button
            type="button"
            className="fx-linkbtn"
            onClick={() => {
              setLabel(group.label);
              setRenaming(false);
            }}
          >
            Cancel
          </button>
        </form>
      ) : (
        <div className="fx-h2 fx-ar-head">
          <h2 id={`${at}-h`}>{group.label}</h2>
          <span className="count" aria-label={`${shown.length} showing`}>
            {shown.length}
          </span>
          <span className="fx-ar-tools">
            <button className="fx-linkbtn" disabled={busy} onClick={() => setRenaming(true)}>
              Rename
            </button>
            <button className="fx-ar-arrow" disabled={busy || first} onClick={() => run(at, () => moveGroup(group.key, "up"))} aria-label={`Move ${group.label} up`}>
              ↑
            </button>
            <button className="fx-ar-arrow" disabled={busy || last} onClick={() => run(at, () => moveGroup(group.key, "down"))} aria-label={`Move ${group.label} down`}>
              ↓
            </button>
          </span>
        </div>
      )}
      {msg?.at === at && <p className="fx-ar-err">{msg.text}</p>}

      {shown.length > 0 && (
        <ul className="fx-ar-list">
          {shown.map((a) => (
            <AreaRow key={a.id} area={a} groups={groups} use={use[a.id]} busy={busy} msg={msg} run={run} />
          ))}
        </ul>
      )}
      {areas.length === 0 && (
        <div className="fx-ar-empty">
          <span>No areas yet. Add the first one below.</span>
          {confirmDelete ? (
            <span className="fx-btns">
              <button className="fx-linkbtn danger" disabled={busy} onClick={() => run(at, () => deleteGroup(group.key))}>
                Delete {group.label} for good
              </button>
              <button className="fx-linkbtn" onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
            </span>
          ) : (
            <button className="fx-linkbtn danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
              Delete group
            </button>
          )}
        </div>
      )}
      {areas.length > 0 && shown.length === 0 && <p className="fx-ar-empty">Every area here is hidden, so this group is off the report form.</p>}

      {hidden.length > 0 && (
        <div className="fx-ar-hidden">
          <button className="fx-ar-fold" aria-expanded={showHidden} onClick={() => setShowHidden((v) => !v)}>
            <span aria-hidden="true">{showHidden ? "▾" : "▸"}</span> Hidden ({hidden.length})
          </button>
          {showHidden && (
            <ul className="fx-ar-list">
              {hidden.map((a) => (
                <AreaRow key={a.id} area={a} groups={groups} use={use[a.id]} busy={busy} msg={msg} run={run} />
              ))}
            </ul>
          )}
        </div>
      )}

      <form className="fx-ar-addrow" onSubmit={add}>
        <input
          type="text"
          value={newArea}
          onChange={(e) => setNewArea(e.target.value)}
          placeholder={`Add an area to ${group.label}`}
          maxLength={80}
          aria-label={`New area in ${group.label}`}
        />
        <button className="fx-btn small ghost" disabled={busy || !newArea.trim()}>
          Add
        </button>
      </form>
    </section>
  );
}

interface RowProps {
  area: Area;
  groups: AreaGroup[];
  use: AreaUse | undefined;
  busy: boolean;
  msg: Msg;
  run: <T>(at: string, fn: () => Promise<ActionResult<T>>) => Promise<boolean>;
}

function AreaRow({ area, groups, use, busy, msg, run }: RowProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(area.name);
  const [group, setGroup] = useState(area.department);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const at = `area-${area.id}`;
  const deletable = canDeleteArea(use);
  const used = use ? describeUse(use) : "";

  function close() {
    setName(area.name);
    setGroup(area.department);
    setConfirmDelete(false);
    setEditing(false);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (name.trim() === area.name && group === area.department) return close();
    if (await run(at, () => saveArea({ id: area.id, name, department: group, active: area.active }))) setEditing(false);
  }

  if (editing) {
    return (
      <li className="fx-ar-row editing">
        <form className="fx-ar-edit" onSubmit={save}>
          <label className="fx-field">
            <span className="fx-label">Name</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
          </label>
          <label className="fx-field">
            <span className="fx-label">Group</span>
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              {groups.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
          <div className="fx-ar-editbar">
            <button className="fx-btn small" disabled={busy || !name.trim()}>
              Save
            </button>
            <button type="button" className="fx-linkbtn" onClick={close}>
              Cancel
            </button>
            <span className="fx-ar-spacer" />
            {deletable ? (
              confirmDelete ? (
                <button type="button" className="fx-linkbtn danger" disabled={busy} onClick={() => run(at, () => deleteArea(area.id))}>
                  Delete {area.name} for good
                </button>
              ) : (
                <button type="button" className="fx-linkbtn danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  Delete
                </button>
              )
            ) : (
              <span className="fx-ar-note">Has {used}, so it can be hidden but not deleted.</span>
            )}
          </div>
          {msg?.at === at && <p className="fx-ar-err">{msg.text}</p>}
        </form>
      </li>
    );
  }

  return (
    <li className={`fx-ar-row${area.active ? "" : " off"}`}>
      <span className="fx-ar-name">
        {area.name}
        {!area.active && <span className="fx-ar-tag">Hidden</span>}
        <small>{used ? used : "Not used yet"}</small>
      </span>
      <span className="fx-ar-actions">
        <button className="fx-linkbtn" disabled={busy} onClick={() => setEditing(true)}>
          Edit
        </button>
        <button className="fx-linkbtn" disabled={busy} onClick={() => run(at, () => saveArea({ id: area.id, name: area.name, department: area.department, active: !area.active }))}>
          {area.active ? "Hide" : "Show"}
        </button>
      </span>
      {msg?.at === at && <p className="fx-ar-err">{msg.text}</p>}
    </li>
  );
}
