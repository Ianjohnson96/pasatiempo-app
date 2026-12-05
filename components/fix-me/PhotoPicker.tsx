"use client";

import { useRef } from "react";
import Icon from "./Icon";

// Take or choose photos, shrunk in the browser before they leave the phone.
// A phone photo is 3–12 MB (often HEIC on iPhone); drawn onto a canvas at
// 1600px and saved as JPEG it is ~300 KB, uploads on one bar of signal, and
// sits well under the server's 3 MB limit. Drawing also bakes in the
// camera's rotation, so nothing arrives sideways.

export interface Shot {
  file: File;
  url: string;
}

const MAX_SIDE = 1600;

async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.82));
    if (!blob) return file;
    // The size rides in the name so the server can store it without decoding.
    return new File([blob], `photo_${w}x${h}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export default function PhotoPicker({ shots, onChange, max = 6, big }: { shots: Shot[]; onChange: (s: Shot[]) => void; max?: number; big?: boolean }) {
  const input = useRef<HTMLInputElement>(null);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const room = max - shots.length;
    const picked = await Promise.all([...files].slice(0, room).map(shrink));
    onChange([...shots, ...picked.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
    if (input.current) input.current.value = "";
  }

  function remove(i: number) {
    URL.revokeObjectURL(shots[i].url);
    onChange(shots.filter((_, j) => j !== i));
  }

  const picker = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      multiple
      hidden
      onChange={(e) => add(e.target.files)}
      aria-label="Add photos"
    />
  );

  if (big && shots.length === 0)
    return (
      <>
        {picker}
        <button type="button" className="fx-shoot" onClick={() => input.current?.click()}>
          <Icon name="camera" />
          <span>
            Add a photo
            <small>Helps the team find it and bring the right parts</small>
          </span>
        </button>
      </>
    );

  return (
    <div className="fx-photos">
      {picker}
      {shots.map((s, i) => (
        <div key={s.url} className="fx-photo">
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
          <img src={s.url} alt={`Photo ${i + 1}`} />
          <button type="button" className="x" onClick={() => remove(i)} aria-label={`Remove photo ${i + 1}`}>
            ×
          </button>
        </div>
      ))}
      {shots.length < max && (
        <button type="button" className="fx-photo-add" onClick={() => input.current?.click()}>
          <Icon name="camera" />
          {shots.length ? "Add more" : "Add photo"}
        </button>
      )}
    </div>
  );
}
