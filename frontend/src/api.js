const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

export const tokens = {
  get: () => JSON.parse(localStorage.getItem("zk_tokens") || "null"),
  set: (t) => localStorage.setItem("zk_tokens", JSON.stringify(t)),
  clear: () => { localStorage.removeItem("zk_tokens"); mem.clear(); },
};

// What the signed-in person's pages last showed, kept in memory only (never on disk), so going back to a
// page shows it at once while fresh data loads. Emptied on logout.
const mem = new Map();

// How many requests are running right now. The thin bar at the top of the page listens to this.
let busy = 0;
const listeners = new Set();
const bump = (n) => { busy += n; listeners.forEach((f) => f()); };
export const busyStore = { subscribe: (f) => (listeners.add(f), () => listeners.delete(f)), get: () => busy };
export const startBusy = () => bump(1);
export const endBusy = () => bump(-1);

function errorText(data) {
  if (!data) return "Something went wrong. Please try again.";
  if (typeof data === "string") return data;
  if (Array.isArray(data)) return data.map(errorText).filter(Boolean).join(" ");
  return Object.entries(data)
    .map(([key, value]) => {
      const text = errorText(value);
      if (!text || !Object.keys(value ?? {}).length) return "";
      return ["detail", "non_field_errors"].includes(key) ? text : `${key}: ${text}`;
    })
    .filter(Boolean)
    .join(" ");
}

async function refresh() {
  const res = await fetch(`${BASE}/auth/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh: tokens.get()?.refresh }),
  });
  if (!res.ok) {
    tokens.clear();
    window.dispatchEvent(new Event("zk-logout"));
    return false;
  }
  tokens.set({ ...tokens.get(), ...(await res.json()) });
  return true;
}

// Shop data that is the same for everybody is kept on the device, so a returning visitor sees the page at once
// while fresh data loads behind it. Nothing personal (cart, orders, profile) is ever stored here.
const PUBLIC = /^\/(categories|banner|products|shops)\//;
const KEEP_FOR = 24 * 60 * 60 * 1000;
export function peek(path) {
  if (tokens.get() && mem.has(path)) return mem.get(path);
  if (!PUBLIC.test(path)) return null;
  try {
    const hit = JSON.parse(localStorage.getItem("zk_c:" + path) || "null");
    return hit && Date.now() - hit.t < KEEP_FOR ? hit.data : null;
  } catch { return null; }
}
function remember(path, data) {
  if (!PUBLIC.test(path)) return;
  try { localStorage.setItem("zk_c:" + path, JSON.stringify({ t: Date.now(), data })); }
  catch { /* storage full or blocked: fine, we just skip the cache */ }
}

// Two parts of a page asking for the same thing at the same moment share one request.
const inflight = new Map();
export function api(path, options = {}) {
  const { method = "GET", body } = options;
  if (method !== "GET") return request(path, options);
  if (tokens.get()) return request(path, options).then((data) => { mem.set(path, data); return data; });
  if (!inflight.has(path)) {
    inflight.set(path, request(path, options).then((data) => { remember(path, data); return data; }).finally(() => inflight.delete(path)));
  }
  return inflight.get(path);
}

// Wakes a sleeping free server as soon as the site opens, in parallel with the first page request.
export const warmUp = () => { fetch(BASE.replace(/\/api\/?$/, "") + "/api/health/", { cache: "no-store" }).catch(() => {}); };

async function request(path, { method = "GET", body, retry = true } = {}) {
  const headers = {};
  const access = tokens.get()?.access;
  if (access) headers.Authorization = `Bearer ${access}`;
  const isForm = body instanceof FormData;
  if (body && !isForm) headers["Content-Type"] = "application/json";

  let res;
  bump(1);
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      body: isForm ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Cannot reach the server. Check your internet and try again.");
  } finally {
    bump(-1);
  }

  if (res.status === 401 && retry && tokens.get()) {
    await refresh();
    return request(path, { method, body, retry: false });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(errorText(data));
  return data;
}
