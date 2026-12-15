const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

export const tokens = {
  get: () => JSON.parse(localStorage.getItem("zk_tokens") || "null"),
  set: (t) => localStorage.setItem("zk_tokens", JSON.stringify(t)),
  clear: () => localStorage.removeItem("zk_tokens"),
};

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

export async function api(path, { method = "GET", body, retry = true } = {}) {
  const headers = {};
  const access = tokens.get()?.access;
  if (access) headers.Authorization = `Bearer ${access}`;
  const isForm = body instanceof FormData;
  if (body && !isForm) headers["Content-Type"] = "application/json";

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: isForm ? body : body && JSON.stringify(body),
  });

  if (res.status === 401 && retry && tokens.get()) {
    await refresh();
    return api(path, { method, body, retry: false });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(errorText(data));
  return data;
}
