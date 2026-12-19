// "Your turn" alerts: watch the campaign's adventures for ones waiting on you, and nudge you with a badge,
// the tab title, a chime and (if you allow it) a browser notification while the tab is in the background.
import { useEffect, useRef, useState } from "react";
import type { AdventureSummary } from "@tavern/engine";
import { api } from "../../api";
import { playChime } from "../../sound";

const NOTIFY_KEY = "tavern.notify";
export const notifyWanted = () => { try { return localStorage.getItem(NOTIFY_KEY) === "on"; } catch { return false; } };

export function useTurnAlerts(userId: string | undefined, campaignId: string | null | undefined, here?: string) {
  const [waiting, setWaiting] = useState<AdventureSummary[]>([]);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const tick = async () => {
      try {
        const r = await api<{ adventures: AdventureSummary[] }>("/adventures");
        if (!alive) return;
        const mine = r.adventures.filter((a) => a.waitingOn?.includes(userId));
        setWaiting(mine);
        const fresh = mine.filter((a) => !seen.current.has(a.id) && a.id !== here);
        seen.current = new Set(mine.map((a) => a.id));
        if (fresh.length) nudge(fresh[0].title, fresh[0].id);
      } catch { /* offline: try again later */ }
    };
    void tick();
    const t = setInterval(tick, 15_000);
    return () => { alive = false; clearInterval(t); };
  }, [userId, campaignId, here]);
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = waiting.length ? `(${waiting.length}) ${base}` : base;
  }, [waiting.length]);
  return waiting;
}

/** Chime, and a system notification when the tab is hidden and notifications are on. */
export function nudge(title: string, adventureId: string) {
  playChime();
  if (!document.hidden || !notifyWanted() || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const n = new Notification("Your turn at the Broken Lantern", { body: title, tag: `turn-${adventureId}` });
    n.onclick = () => { window.focus(); location.hash = `adventure/${adventureId}`; n.close(); };
  } catch { /* some browsers only allow notifications from a service worker */ }
}

export function NotifyToggle() {
  const [on, setOn] = useState(notifyWanted() && typeof Notification !== "undefined" && Notification.permission === "granted");
  if (typeof Notification === "undefined") return null;
  const toggle = async () => {
    if (on) { localStorage.setItem(NOTIFY_KEY, "off"); setOn(false); return; }
    const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    const ok = p === "granted";
    localStorage.setItem(NOTIFY_KEY, ok ? "on" : "off");
    setOn(ok);
  };
  return (
    <button className="icon-btn" onClick={toggle} title={on ? "Turn alerts are on: you'll be notified when it's your turn" : "Notify me when it's my turn"} aria-pressed={on} aria-label="Turn notifications">
      {on ? "🔔" : "🔕"}
    </button>
  );
}
