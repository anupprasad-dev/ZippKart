import { useState } from "react";
import { api } from "../api.js";
import { date, Empty, ErrorText, money, Page, Pager, useLoad } from "../components/ui.jsx";

// One coupon page for both the admin (all coupons) and a seller (their own coupons).
export function CouponManager({ base, title, intro, showShop }) {
  const [page, setPage] = useState(1);
  const state = useLoad(`${base}?page=${page}`);
  const [error, setError] = useState("");
  const [kind, setKind] = useState("percent");

  const run = async (path, method, body) => {
    setError("");
    try {
      await api(path, { method, body });
      await state.reload();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };

  const create = async (e) => {
    e.preventDefault();
    const form = e.target;
    const f = Object.fromEntries(new FormData(form));
    const body = {
      code: f.code, kind, value: f.value, min_order: f.min_order || 0, per_user_limit: f.per_user_limit || 1,
      max_discount: kind === "percent" && f.max_discount ? f.max_discount : null,
      usage_limit: f.usage_limit || null,
      expires_at: f.expires_at || null,
    };
    if (await run(base, "POST", body)) form.reset();
  };

  return (
    <Page title={title} state={state}>
      <p className="text-sm text-slate-600">{intro}</p>
      <form onSubmit={create} className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input className="input uppercase placeholder:normal-case" name="code" placeholder="Code (e.g. WELCOME10)" maxLength={20} required />
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type">
          <option value="percent">Percent off</option>
          <option value="flat">Flat ₹ off</option>
        </select>
        <input className="input" name="value" type="number" min="1" max={kind === "percent" ? 100 : undefined} step="0.01"
          placeholder={kind === "percent" ? "Percent (1-100)" : "Amount ₹"} required />
        {kind === "percent" && <input className="input" name="max_discount" type="number" min="1" placeholder="Max discount ₹ (optional)" />}
        <input className="input" name="min_order" type="number" min="0" placeholder="Minimum order ₹" />
        <input className="input" name="usage_limit" type="number" min="1" placeholder="Total uses (empty = unlimited)" />
        <input className="input" name="per_user_limit" type="number" min="1" placeholder="Uses per customer (default 1)" />
        <label className="text-sm">Expires on <input className="input" name="expires_at" type="datetime-local" /></label>
        <button className="btn sm:col-span-2 lg:col-span-4">Create coupon</button>
      </form>
      <ErrorText>{error}</ErrorText>
      {state.data?.results.length === 0 && <Empty>No coupons yet.</Empty>}
      {state.data?.results.map((c) => (
        <div key={c.id} className="card flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-bold tracking-wide">{c.code} {!c.is_active && <span className="text-xs font-normal text-red-600">(off)</span>}
              {showShop && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium">{c.shop_name || "Zippkart"}</span>}</p>
            <p className="text-sm text-slate-600">
              {c.kind === "percent" ? `${Number(c.value)}% off${c.max_discount ? ` up to ${money(c.max_discount)}` : ""}` : `${money(c.value)} off`}
              {Number(c.min_order) > 0 && ` · min ${money(c.min_order)}`}
              {` · ${c.per_user_limit}/customer`}
              {c.expires_at && ` · expires ${date(c.expires_at)}`}
            </p>
            <p className="text-xs text-slate-500">Used {c.used_count}{c.usage_limit ? ` of ${c.usage_limit}` : ""} times</p>
          </div>
          <button className="btn-light" onClick={() => run(`${base}${c.id}/`, "PATCH", { is_active: !c.is_active })}>
            {c.is_active ? "Turn off" : "Turn on"}
          </button>
        </div>
      ))}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}
