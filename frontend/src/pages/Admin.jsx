import { useState } from "react";
import { api } from "../api.js";
import { Empty, ErrorText, Image, money, Page, Pager, useLoad } from "../components/ui.jsx";
import { OrderCard } from "./Orders.jsx";

function useAction(reload) {
  const [error, setError] = useState("");
  const run = async (path, method = "POST", body) => {
    setError("");
    try {
      await api(path, { method, body });
      await reload();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };
  return { error, run };
}

export function AdminDashboard() {
  const state = useLoad("/admin/stats/");
  const d = state.data;
  return (
    <Page title="Admin Dashboard" state={state}>
      {d && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {[["Customers", d.customers], ["Sellers", d.sellers], ["Products", d.products], ["Orders", d.orders],
            ["Delivered sales", money(d.delivered_sales)]].map(([label, value]) => (
            <div key={label} className="card">
              <p className="text-sm text-slate-500">{label}</p>
              <p className="text-2xl font-extrabold">{value}</p>
            </div>
          ))}
        </div>
      )}
    </Page>
  );
}

export function AdminUsers() {
  const [role, setRole] = useState("seller");
  const [page, setPage] = useState(1);
  const state = useLoad(`/admin/users/?role=${role}&page=${page}`);
  const { error, run } = useAction(state.reload);
  return (
    <Page title="Users" state={state}
      actions={
        <select className="input w-auto" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
          <option value="seller">Sellers</option>
          <option value="customer">Customers</option>
        </select>
      }>
      <ErrorText>{error}</ErrorText>
      {state.data?.results.length === 0 && <Empty>No users.</Empty>}
      {state.data?.results.map((u) => (
        <div key={u.id} className="card flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">{u.shop_name || u.name}</p>
            <p className="text-sm text-slate-500">{u.name} · {u.email}</p>
          </div>
          {u.role === "seller" && (u.seller_approved
            ? <button className="btn-light text-red-600" onClick={() => run(`/admin/users/${u.id}/block/`)}>Block seller</button>
            : <button className="btn" onClick={() => run(`/admin/users/${u.id}/approve/`)}>Approve</button>)}
        </div>
      ))}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}

export function AdminCategories() {
  const state = useLoad("/admin/categories/");
  const { error, run } = useAction(state.reload);
  const add = async (e) => {
    e.preventDefault();
    const form = e.target;
    if (await run("/admin/categories/", "POST", { name: form.name_.value })) form.reset();
  };
  return (
    <Page title="Categories" state={state}>
      <form onSubmit={add} className="flex gap-2">
        <input className="input" name="name_" placeholder="New category" required />
        <button className="btn">Add</button>
      </form>
      <ErrorText>{error}</ErrorText>
      {state.data?.map((c) => (
        <div key={c.id} className="card flex justify-between py-3">
          <span>{c.name}</span>
          <button className="text-sm text-red-600" onClick={() => run(`/admin/categories/${c.id}/`, "DELETE")}>Delete</button>
        </div>
      ))}
    </Page>
  );
}

export function AdminProducts() {
  const [page, setPage] = useState(1);
  const state = useLoad(`/admin/products/?page=${page}`);
  const { error, run } = useAction(state.reload);
  return (
    <Page title="All Products" state={state}>
      <ErrorText>{error}</ErrorText>
      {state.data?.results.length === 0 && <Empty>No products.</Empty>}
      {state.data?.results.map((p) => (
        <div key={p.id} className="card flex items-center gap-3">
          <Image src={p.image_url} alt={p.name} className="size-14 rounded-lg" />
          <div className="flex-1">
            <p className="font-semibold">{p.name}</p>
            <p className="text-sm text-slate-500">{p.shop_name} · {p.category_name}</p>
          </div>
          <button className="btn-light" onClick={() => run(`/admin/products/${p.id}/toggle/`)}>{p.is_active ? "Hide" : "Show"}</button>
        </div>
      ))}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}

export function AdminOrders() {
  const [page, setPage] = useState(1);
  const state = useLoad(`/admin/orders/?page=${page}`);
  return (
    <Page title="All Orders" state={state}>
      {state.data?.results.length === 0 && <Empty>No orders yet.</Empty>}
      {state.data?.results.map((o) => <OrderCard key={o.id} order={o} showCustomer />)}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}

export function AdminReviews() {
  const [page, setPage] = useState(1);
  const state = useLoad(`/admin/reviews/?page=${page}`);
  const { error, run } = useAction(state.reload);
  return (
    <Page title="Reviews" state={state}>
      <ErrorText>{error}</ErrorText>
      {state.data?.results.length === 0 && <Empty>No reviews yet.</Empty>}
      {state.data?.results.map((r) => (
        <div key={r.id} className="card flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold">{r.product_name} <span className="text-amber-600">{"★".repeat(r.rating)}</span></p>
            <p className="text-sm text-slate-500">by {r.user_name}</p>
            <p className="text-sm">{r.comment}</p>
          </div>
          <button className="btn-light text-red-600" onClick={() => window.confirm("Delete this review?") && run(`/admin/reviews/${r.id}/`, "DELETE")}>Delete</button>
        </div>
      ))}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}
