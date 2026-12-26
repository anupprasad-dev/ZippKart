import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { date, Empty, ErrorText, Image, money, Page, Pager, useLoad } from "../components/ui.jsx";
import { CouponManager } from "./Coupons.jsx";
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
  const groups = d && [
    ["To do", [
      ["Need a delivery partner", d.waiting_for_partner, d.waiting_for_partner > 0 && "/admin/orders"],
      ["Refunds to pay", `${d.refunds_pending.n} (${money(d.refunds_pending.total || 0)})`, d.refunds_pending.n > 0 && "/admin/refunds"],
    ]],
    ["Money", [
      ["Delivered sales", money(d.delivered_sales)], ["Commission earned", money(d.commission_earned)],
      ["Sellers owe Zippkart", money(d.commission_due)], ["Zippkart owes sellers", money(d.payable_to_sellers)],
      ["Cash with delivery partners", money(d.cash_with_partners)],
    ]],
    ["Marketplace", [["Customers", d.customers], ["Sellers", d.sellers], ["Products", d.products], ["Orders", d.orders]]],
  ];
  return (
    <Page title="Admin Dashboard" state={state}>
      {groups?.map(([name, tiles]) => (
        <section key={name} className="space-y-2">
          <h2 className="text-lg font-bold">{name}</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {tiles.map(([label, value, to]) => {
              const body = (
                <>
                  <p className="text-sm font-medium text-slate-500">{label}</p>
                  <p className="font-display text-2xl font-extrabold">{value}</p>
                </>
              );
              return to ? (
                <Link key={label} to={to} className="card border-brand/40 bg-brand-soft hover:border-brand">{body}</Link>
              ) : (
                <div key={label} className="card">{body}</div>
              );
            })}
          </div>
        </section>
      ))}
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
    if (await run("/admin/categories/", "POST", { name: form.name_.value, commission_percent: form.rate.value || 10 })) form.reset();
  };
  return (
    <Page title="Categories" state={state}>
      <form onSubmit={add} className="flex gap-2">
        <input className="input" name="name_" placeholder="New category" required />
        <input className="input w-40" name="rate" type="number" min="0" max="100" step="0.01" placeholder="Commission % (10)" aria-label="Commission percent" />
        <button className="btn">Add</button>
      </form>
      <ErrorText>{error}</ErrorText>
      <p className="text-sm text-slate-600">Commission is Zippkart's share of each sale in a category. A change applies to new orders only.</p>
      {state.data?.map((c) => <CategoryRow key={c.id} c={c} run={run} />)}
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
  const partners = (useLoad("/admin/delivery-partners/").data || []).filter((p) => p.is_active);
  const { error, run } = useAction(state.reload);

  // every confirmed order needs a Zippkart delivery partner, until the partner takes the product
  const assign = (part) => {
    if (part.status !== "confirmed" || part.picked_up_at) {
      return null; // the order tracker above already shows who has the product
    }
    return (
      <label className="flex flex-wrap items-center gap-2 text-sm">
        Delivery partner
        <select className="input w-auto" value={part.delivery_partner || ""} aria-label={`Delivery partner for order part ${part.id}`}
          onChange={(e) => e.target.value && run(`/admin/orders/parts/${part.id}/assign/`, "POST", { partner: e.target.value })}>
          <option value="" disabled>Choose partner</option>
          {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
    );
  };

  return (
    <Page title="All Orders" state={state}>
      <ErrorText>{error}</ErrorText>
      {state.data?.results.length === 0 && <Empty>No orders yet.</Empty>}
      {state.data?.results.map((o) => <OrderCard key={o.id} order={o} showCustomer partExtra={assign} />)}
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

export function AdminRefunds() {
  const [tab, setTab] = useState("pending");
  const [page, setPage] = useState(1);
  const state = useLoad(`/admin/refunds/?status=${tab}&page=${page}`);
  const { error, run } = useAction(state.reload);

  const pay = async (e, r) => {
    e.preventDefault();
    if (!window.confirm(`Confirm you gave ${money(r.amount)} back to ${r.customer}?`)) return;
    await run(`/admin/refunds/${r.id}/pay/`, "POST", { note: e.target.note.value });
  };

  return (
    <Page title="COD refunds" state={state}>
      <p className="text-sm text-slate-600">
        When a seller accepts a return, the customer gets back what they paid in cash. Give the money to the customer (cash or UPI),
        then record it here. Returned orders are never counted in the seller's sales or commission.
      </p>
      <div className="flex gap-2">
        {[["pending", "To pay"], ["paid", "Paid"]].map(([t, label]) => (
          <button key={t} onClick={() => { setTab(t); setPage(1); }} className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === t ? "bg-brand text-white" : "bg-white"}`}>{label}</button>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      {state.data?.results.length === 0 && <Empty>{tab === "pending" ? "No refunds to pay." : "No refunds paid yet."}</Empty>}
      {state.data?.results.map((r) => (
        <article key={r.id} className="card space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">Order #{r.order_id} <span className="text-sm font-normal text-slate-500">{date(r.created_at)}</span></p>
            <p className="text-lg font-extrabold">{money(r.amount)}</p>
          </div>
          <p className="text-sm">Give back to <b>{r.customer}</b> <span className="text-slate-500">({r.customer_email})</span> · sold by {r.shop_name}</p>
          {r.items.map((i) => <p key={i.id} className="text-sm text-slate-600">{i.product_name} ({i.variant_name}) × {i.quantity}</p>)}
          {r.reason && <p className="text-sm text-slate-600">Return reason: {r.reason}</p>}
          {r.status === "pending" ? (
            <form onSubmit={(e) => pay(e, r)} className="flex flex-col gap-2 sm:flex-row">
              <input className="input" name="note" maxLength={200} placeholder="Note (e.g. UPI ref, optional)" />
              <button className="btn whitespace-nowrap">Mark refund paid</button>
            </form>
          ) : (
            <p className="text-sm text-green-700">Paid on {date(r.paid_at)}{r.note && ` · ${r.note}`}</p>
          )}
        </article>
      ))}
      <Pager data={state.data} page={page} setPage={setPage} />
    </Page>
  );
}

export function AdminCoupons() {
  return <CouponManager base="/admin/coupons/" title="Coupons" showShop
    intro="Coupons made here work on the whole cart. Coupons made by sellers are listed too, with the shop name. You can turn any of them off." />;
}

function CategoryRow({ c, run }) {
  const [rate, setRate] = useState(String(Number(c.commission_percent)));
  const changed = Number(rate) !== Number(c.commission_percent);
  return (
    <div className="card flex flex-wrap items-center justify-between gap-2 py-3">
      <span className="font-medium">{c.name}</span>
      <div className="flex items-center gap-2">
        <input className="input w-24" type="number" min="0" max="100" step="0.01" value={rate} aria-label={`Commission for ${c.name}`}
          onChange={(e) => setRate(e.target.value)} />
        <span className="text-sm">%</span>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={c.is_featured} onChange={(e) => run(`/admin/categories/${c.id}/`, "PATCH", { is_featured: e.target.checked })} />Show on home page</label>
        <button className="btn-light" disabled={!changed || rate === ""} onClick={() => run(`/admin/categories/${c.id}/`, "PATCH", { commission_percent: rate })}>Save</button>
        <button className="text-sm text-red-600" onClick={() => run(`/admin/categories/${c.id}/`, "DELETE")}>Delete</button>
      </div>
    </div>
  );
}

export function AdminCommission() {
  const sellers = useLoad("/admin/commission/");
  const [page, setPage] = useState(1);
  const history = useLoad(`/admin/commission/payments/?page=${page}`);
  const [error, setError] = useState("");

  const record = async (e, seller, direction) => {
    e.preventDefault();
    const form = e.target;
    setError("");
    try {
      await api("/admin/commission/payments/", { method: "POST", body: { seller, amount: form.amount.value, note: form.note.value, direction } });
      form.reset();
      await Promise.all([sellers.reload(), history.reload()]);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Page title="Seller commission" state={sellers}>
      <p className="text-sm text-slate-600">
        When a seller delivers, they hold the cash and owe Zippkart the commission. When a delivery partner delivers, Zippkart holds the cash and owes the seller the sale minus commission. Record each payment and payout here.
      </p>
      <ErrorText>{error}</ErrorText>
      {sellers.data?.length === 0 && <Empty>No approved sellers yet.</Empty>}
      {sellers.data?.map((r) => (
        <div key={r.seller} className="card space-y-3">
          <div>
            <p className="font-bold">{r.shop_name}</p>
            <p className="text-sm text-slate-500">{r.email}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <p>Sales<br /><b>{money(r.sales)}</b></p>
            <p>Commission<br /><b>{money(r.commission)}</b></p>
            <p>Cash held by Zippkart<br /><b>{money(r.partner_cash)}</b></p>
            <p>Seller paid Zippkart<br /><b>{money(r.paid)}</b></p>
            <p>Zippkart paid seller<br /><b>{money(r.payouts)}</b></p>
            <p>{Number(r.due) < 0 ? "Zippkart owes seller" : "Seller owes Zippkart"}<br /><b className={Number(r.due) !== 0 ? "text-amber-700" : ""}>{money(Math.abs(Number(r.due)))}</b></p>
          </div>
          {Number(r.due) !== 0 && (
            <form onSubmit={(e) => record(e, r.seller, Number(r.due) > 0 ? "from_seller" : "to_seller")} className="flex flex-col gap-2 sm:flex-row">
              <input className="input sm:w-56" name="amount" type="number" min="0.01" max={Math.abs(Number(r.due))} step="0.01"
                placeholder={Number(r.due) > 0 ? "Amount received ₹" : "Amount you paid out ₹"} required />
              <input className="input" name="note" maxLength={200} placeholder="Note (e.g. UPI ref)" />
              <button className="btn">{Number(r.due) > 0 ? "Record payment received" : "Record payout sent"}</button>
            </form>
          )}
        </div>
      ))}
      <h2 className="pt-2 text-lg font-bold">Payment history</h2>
      {history.data?.results.length === 0 && <Empty>No payments recorded yet.</Empty>}
      {history.data?.results.map((p) => (
        <div key={p.id} className="card flex flex-wrap justify-between gap-2 py-3 text-sm">
          <span><b>{p.shop_name}</b> {p.direction === "to_seller" ? "was paid out" : "paid"} {money(p.amount)}{p.note && ` · ${p.note}`}</span>
          <span className="text-slate-500">{date(p.created_at)}</span>
        </div>
      ))}
      <Pager data={history.data} page={page} setPage={setPage} />
    </Page>
  );
}

export function AdminDelivery() {
  const partners = useLoad("/admin/delivery/");
  const [page, setPage] = useState(1);
  const history = useLoad(`/admin/delivery/deposits/?page=${page}`);
  const [error, setError] = useState("");
  const both = () => Promise.all([partners.reload(), history.reload()]);

  const call = async (path, method, body, form) => {
    setError("");
    try {
      await api(path, { method, body });
      form?.reset();
      await both();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Page title="Delivery partners" state={partners}>
      <form onSubmit={(e) => { e.preventDefault(); const f = e.target; call("/admin/delivery-partners/", "POST", { name: f.name_.value, email: f.email.value, password: f.password.value }, f); }}
        className="card grid gap-3 sm:grid-cols-4">
        <input className="input" name="name_" placeholder="Name" required />
        <input className="input" name="email" type="email" placeholder="Email (login)" required />
        <input className="input" name="password" type="text" minLength={8} placeholder="Password (min 8)" required />
        <button className="btn">Create partner</button>
      </form>
      <p className="text-sm text-slate-600">Partners sign in at the normal Login page. Give each partner their email and password. Cash collected from customers stays "with partner" until you record a deposit.</p>
      <ErrorText>{error}</ErrorText>
      {partners.data?.length === 0 && <Empty>No delivery partners yet.</Empty>}
      {partners.data?.map((p) => (
        <div key={p.partner} className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold">{p.name} {!p.is_active && <span className="text-xs font-normal text-red-600">(blocked)</span>}</p>
              <p className="text-sm text-slate-500">{p.email}</p>
            </div>
            <button className="btn-light" onClick={() => call(`/admin/delivery-partners/${p.partner}/`, "PATCH", { is_active: !p.is_active })}>
              {p.is_active ? "Block" : "Unblock"}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <p>Delivered<br /><b>{p.delivered}</b></p>
            <p>Cash collected<br /><b>{money(p.collected)}</b></p>
            <p>Deposited<br /><b>{money(p.deposited)}</b></p>
            <p>Cash with partner<br /><b className={Number(p.in_hand) > 0 ? "text-amber-700" : ""}>{money(p.in_hand)}</b></p>
          </div>
          {Number(p.in_hand) > 0 && (
            <form onSubmit={(e) => { e.preventDefault(); const f = e.target; call("/admin/delivery/deposits/", "POST", { partner: p.partner, amount: f.amount.value, note: f.note.value }, f); }}
              className="flex flex-col gap-2 sm:flex-row">
              <input className="input sm:w-56" name="amount" type="number" min="0.01" max={p.in_hand} step="0.01" placeholder="Cash received ₹" required />
              <input className="input" name="note" maxLength={200} placeholder="Note" />
              <button className="btn">Record deposit</button>
            </form>
          )}
        </div>
      ))}
      <h2 className="pt-2 text-lg font-bold">Deposit history</h2>
      {history.data?.results.length === 0 && <Empty>No deposits recorded yet.</Empty>}
      {history.data?.results.map((d) => (
        <div key={d.id} className="card flex flex-wrap justify-between gap-2 py-3 text-sm">
          <span><b>{d.partner_name}</b> deposited {money(d.amount)}{d.note && ` · ${d.note}`}</span>
          <span className="text-slate-500">{date(d.created_at)}</span>
        </div>
      ))}
      <Pager data={history.data} page={page} setPage={setPage} />
    </Page>
  );
}

export function AdminBanner() {
  const state = useLoad("/admin/banners/");
  const { error, run } = useAction(state.reload);
  const add = async (e) => {
    e.preventDefault();
    const f = e.target;
    const ok = await run("/admin/banners/", "POST", { text: f.text.value, link_label: f.label.value, link_url: f.url.value, is_active: true });
    if (ok) f.reset();
  };
  const newest = state.data?.find((b) => b.is_active);
  return (
    <Page title="Home page banner" state={state}>
      <p className="text-sm text-slate-600">The newest banner that is switched on shows as a strip at the top of the shop. Visitors can close it. Link is optional: use a path inside the site, like <code>/?category=3</code>.</p>
      <form onSubmit={add} className="card grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
        <input className="input" name="text" maxLength="160" placeholder="Message, for example: Free delivery on every order this week" required aria-label="Banner message" />
        <input className="input" name="label" maxLength="30" placeholder="Button text" aria-label="Button text" />
        <input className="input" name="url" maxLength="200" placeholder="/?category=1" aria-label="Link" />
        <button className="btn">Add banner</button>
      </form>
      <ErrorText>{error}</ErrorText>
      {state.data?.length === 0 && <Empty>No banners yet. Add one above.</Empty>}
      {state.data?.map((b) => (
        <div key={b.id} className="card flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="min-w-0">
            <p className="font-semibold">{b.text}{b === newest && <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800">Showing now</span>}</p>
            {b.link_url && <p className="text-sm text-slate-500">{b.link_label} → {b.link_url}</p>}
          </div>
          <div className="flex gap-2">
            <button className="btn-light" onClick={() => run(`/admin/banners/${b.id}/`, "PATCH", { is_active: !b.is_active })}>{b.is_active ? "Switch off" : "Switch on"}</button>
            <button className="text-sm text-red-600" onClick={() => run(`/admin/banners/${b.id}/`, "DELETE")}>Delete</button>
          </div>
        </div>
      ))}
    </Page>
  );
}
