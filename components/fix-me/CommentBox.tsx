"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addComment } from "@/lib/maintenance/actions";
import PhotoPicker, { type Shot } from "./PhotoPicker";

// Add an update to a job: a note, photos, or both. "Before and after" photos
// live here.

export default function CommentBox({ id }: { id: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [shots, setShots] = useState<Shot[]>([]);
  const [showPhotos, setShowPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function post() {
    if (!body.trim() && !shots.length) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("id", id);
    fd.set("body", body);
    for (const s of shots) fd.append("photos", s.file);
    const r = await addComment(fd);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setBody("");
    setShots([]);
    setShowPhotos(false);
    router.refresh();
  }

  return (
    <div className="fx-card" style={{ marginTop: 10 }}>
      <label className="fx-field">
        <span className="fx-label">Add an update</span>
        <textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Ordered the part, ETA Tuesday." />
      </label>
      {(showPhotos || shots.length > 0) && (
        <div style={{ marginBottom: 12 }}>
          <PhotoPicker shots={shots} onChange={setShots} max={4} />
        </div>
      )}
      <div className="fx-btns">
        <button className="fx-btn" onClick={post} disabled={busy || (!body.trim() && !shots.length)}>
          {busy ? "Posting…" : "Post update"}
        </button>
        {!showPhotos && !shots.length && (
          <button className="fx-btn ghost" type="button" onClick={() => setShowPhotos(true)}>
            Add photos
          </button>
        )}
      </div>
      {error && (
        <div className="fx-notice err" role="alert" style={{ marginTop: 10, marginBottom: 0 }}>
          {error}
        </div>
      )}
    </div>
  );
}
