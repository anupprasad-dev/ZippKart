import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { chime } from "../lib/effects.js";
import { BellIcon } from "./icons.jsx";

const ago = (d) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(d)) / 60000));
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

// The bell: a red count when something new happened, a list of messages when it is opened.
// It asks the server a tiny question every 5 seconds while the tab is visible. When something new
// has arrived it loads the messages and tells the open page (event "zk:notify") to refresh itself,
// so nobody has to reload.
export default function Notifications({ className = "", align = "right", dark = false }) {
  const [data, setData] = useState({ unread: 0, results: [] });
  const [open, setOpen] = useState(false);
  const [ringing, setRinging] = useState(false);
  const box = useRef(null);
  const lastUnread = useRef(null);
  const navigate = useNavigate();

  const load = useCallback(() => api("/notifications/").then(setData).catch(() => {}), []);
  const seen = useRef(null); // "latest:unread" of the last poll
  const poll = useCallback(async () => {
    try {
      const p = await api("/notifications/poll/");
      const key = `${p.latest}:${p.unread}`;
      const first = seen.current === null;
      if (key === seen.current) return;
      seen.current = key;
      await load();
      if (!first) window.dispatchEvent(new Event("zk:notify"));
    } catch { /* offline or signed out: try again on the next tick */ }
  }, [load]);
  useEffect(() => {
    poll();
    const tick = setInterval(() => !document.hidden && poll(), 5000);
    const back = () => !document.hidden && poll();
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(tick); document.removeEventListener("visibilitychange", back); };
  }, [poll]);

  // a new message arrives: the bell swings, sound waves spread on both sides, and a soft chime plays
  useEffect(() => {
    const before = lastUnread.current;
    lastUnread.current = data.unread;
    if (before === null || data.unread <= before) return;
    setRinging(true);
    chime();
    const stop = setTimeout(() => setRinging(false), 1800);
    return () => clearTimeout(stop);
  }, [data.unread]);

  useEffect(() => {
    if (!open) return;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    const key = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); };
  }, [open]);

  const markAll = async () => { await api("/notifications/", { method: "POST", body: {} }); load(); };
  const openOne = async (n) => {
    setOpen(false);
    if (!n.is_read) { await api("/notifications/", { method: "POST", body: { id: n.id } }).catch(() => {}); load(); }
    if (n.link) navigate(n.link);
  };

  return (
    <div ref={box} className={`relative ${className}`}>
      <button type="button" onClick={() => { setOpen(!open); if (!open) load(); }} aria-expanded={open} aria-haspopup="true"
        aria-label={data.unread ? `Notifications, ${data.unread} new` : "Notifications"}
        className={`relative grid size-10 place-items-center rounded-full ${dark ? "text-white hover:bg-white/10" : "text-ink hover:bg-slate-100"}`}>
        <span className={`relative grid place-items-center ${ringing ? "zk-ring" : ""}`}>
          <BellIcon />
          {ringing && <><span aria-hidden="true" className="zk-wave zk-wave-l" /><span aria-hidden="true" className="zk-wave zk-wave-r" /></>}
        </span>
        {data.unread > 0 && <span className="absolute right-0.5 top-0.5 grid min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-extrabold text-white">{data.unread > 9 ? "9+" : data.unread}</span>}
      </button>
      {open && (
        <div role="region" aria-label="Notifications"
          className={`fixed inset-x-3 top-16 z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 sm:w-96 ${align === "left" ? "sm:left-0" : "sm:right-0"}`}>
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="font-display font-extrabold">Notifications</h2>
            {data.unread > 0 && <button type="button" className="text-sm font-bold text-brand hover:underline" onClick={markAll}>Mark all as read</button>}
          </div>
          <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
            {data.results.length === 0 && <li className="px-4 py-10 text-center text-sm text-slate-500">Nothing new yet. Order updates and questions will show up here.</li>}
            {data.results.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => openOne(n)} className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 ${n.is_read ? "" : "bg-brand-soft/50"}`}>
                  <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${n.is_read ? "bg-transparent" : "bg-brand"}`} />
                  <span className="min-w-0"><span className={`block text-sm ${n.is_read ? "text-slate-600" : "font-semibold text-ink"}`}>{n.text}</span><span className="text-xs text-slate-400">{ago(n.created_at)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
