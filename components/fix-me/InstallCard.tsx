"use client";

import { useEffect, useState } from "react";
import { subscribePush, unsubscribePush } from "@/lib/maintenance/actions";
import Icon from "./Icon";

// "Get alerts on this phone." Three things have to be true before Fix Me can
// reach someone, and each fails differently, so each gets its own message:
//   1. the browser supports push at all
//   2. on iPhone, Fix Me has been added to the home screen
//   3. permission granted
// The service worker is registered with scope /admin/fix-me/, so it never
// collides with the caddie portal's worker on a shared phone.

const SW = "/fix-me-sw.js";
const SCOPE = "/admin/fix-me/";

type State = "checking" | "unsupported" | "needs-install" | "off" | "on" | "blocked";

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function usePush(vapidKey: string | null) {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    (async () => {
      if (!vapidKey) return setState("unsupported");
      const has = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!has) {
        const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
        const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
        return setState(iOS && !installed ? "needs-install" : "unsupported");
      }
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.getRegistration(SCOPE);
      const sub = await reg?.pushManager.getSubscription();
      if (!gone) setState(sub ? "on" : "off");
    })().catch(() => !gone && setState("unsupported"));
    return () => {
      gone = true;
    };
  }, [vapidKey]);

  async function turnOn() {
    if (!vapidKey) return;
    setBusy(true);
    setError(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.register(SW, { scope: SCOPE });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) });
      const j = sub.toJSON();
      const res = await subscribePush({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" }, navigator.userAgent);
      if (!res.ok) return setError(res.error);
      setState("on");
    } catch {
      setError("Couldn't turn alerts on. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration(SCOPE);
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePush(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setError("Couldn't turn alerts off.");
    } finally {
      setBusy(false);
    }
  }

  return { state, busy, error, turnOn, turnOff };
}

/** The Home screen's card. Disappears once alerts are on, or when it can't help. */
export default function InstallCard({ vapidKey }: { vapidKey: string | null }) {
  const { state, busy, error, turnOn } = usePush(vapidKey);
  // Read once on first render; the card only shows after the push check
  // finishes (client-side), so there's no server/client mismatch to avoid.
  const [hidden, setHidden] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem("fixme-install-dismissed") === "1";
    } catch {
      return false; // private mode
    }
  });
  if (hidden || state === "checking" || state === "on" || state === "unsupported") return null;
  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem("fixme-install-dismissed", "1");
    } catch {
      /* private mode */
    }
  };
  return (
    <div className="fx-card" style={{ marginBottom: 14, display: "grid", gridTemplateColumns: "40px 1fr", gap: 12, alignItems: "start" }}>
      <span className="fx-item-ico">
        <Icon name="bell" />
      </span>
      <div>
        {state === "needs-install" && (
          <>
            <strong>Put Fix Me on your home screen</strong>
            <p className="fx-hint" style={{ margin: "4px 0 10px" }}>
              Tap the Share button in Safari, then <b>Add to Home Screen</b>. Open Fix Me from there and you can turn on alerts.
            </p>
          </>
        )}
        {state === "off" && (
          <>
            <strong>Get alerts on this phone</strong>
            <p className="fx-hint" style={{ margin: "4px 0 10px" }}>
              Hear about new jobs, jobs assigned to you, and when your reports are fixed.
            </p>
            <button className="fx-btn small" onClick={turnOn} disabled={busy}>
              {busy ? "Turning on…" : "Turn on alerts"}
            </button>{" "}
          </>
        )}
        {state === "blocked" && (
          <>
            <strong>Alerts are blocked</strong>
            <p className="fx-hint" style={{ margin: "4px 0 10px" }}>
              Allow notifications for this site in your phone&apos;s settings, then come back.
            </p>
          </>
        )}
        {error && <p className="fx-hint" style={{ color: "#b3262c" }}>{error}</p>}
        <button className="fx-linkbtn" onClick={dismiss}>
          Not now
        </button>
      </div>
    </div>
  );
}
