"use client";

import { useEffect, useState } from "react";
import type { Photo } from "@/lib/maintenance/types";

// Photos, tap to see full screen. `hero` is the big swipeable strip at the
// top of a job; otherwise a small grid (photos on a comment).

export default function Gallery({ photos, hero }: { photos: Photo[]; hero?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  const list = photos.filter((p) => p.url);
  if (!list.length) return null;
  return (
    <>
      <div className={hero ? `fx-hero-photos${list.length === 1 ? " single" : ""}` : "fx-photos"}>
        {list.map((p, i) => (
          <button key={p.id} type="button" className={hero ? undefined : "fx-photo"} onClick={() => setOpen(p.url)} aria-label={`Open photo ${i + 1} of ${list.length}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
            <img src={p.url!} alt="" loading={i > 1 ? "lazy" : undefined} />
          </button>
        ))}
      </div>
      {open && (
        <div className="fx-lightbox" role="dialog" aria-modal="true" aria-label="Photo" onClick={() => setOpen(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
          <img src={open} alt="" />
          <button type="button" onClick={() => setOpen(null)} aria-label="Close">
            ×
          </button>
        </div>
      )}
    </>
  );
}
