import { useState } from "react";
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { BoxIcon, HeartIcon, StarIcon, UserIcon } from "../components/icons.jsx";
import { Empty, ErrorText, Image, Stars, date, SuccessMark, useLoad } from "../components/ui.jsx";
import { useTitle } from "../lib/site.js";

const side = ({ isActive }) => `block rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? "bg-brand-soft text-brand" : "text-slate-700 hover:bg-slate-50"}`;

function Sidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <aside className="min-w-0 space-y-3 lg:sticky lg:top-36 lg:self-start">
      {/* phone: one row of tabs, so the page itself starts right below */}
      <nav aria-label="Account sections" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden">
        {[["/orders", "My Orders"], ["/account", "Profile"], ["/account/addresses", "Addresses"], ["/wishlist", "Wishlist"], ["/account/reviews", "Reviews"], ["/account/password", "Password"]].map(([to, name]) => (
          <NavLink key={to} to={to} end className={({ isActive }) => `chip ${isActive ? "!border-ink !bg-ink !text-white" : ""}`}>{name}</NavLink>
        ))}
      </nav>
      <div className="card hidden items-center gap-3 lg:flex">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><UserIcon /></span>
        <div className="min-w-0"><p className="text-xs text-slate-500">Hello,</p><p className="truncate font-bold">{user.name}</p></div>
      </div>
      <nav aria-label="Account" className="card hidden space-y-4 p-3 lg:block">
        <NavLink to="/orders" className={({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-extrabold ${isActive ? "bg-brand-soft text-brand" : "text-ink hover:bg-slate-50"}`}><BoxIcon width={18} height={18} />My Orders</NavLink>
        <div>
          <p className="px-3 pb-1 text-xs font-bold text-slate-400">Account settings</p>
          <NavLink to="/account" end className={side}>Profile information</NavLink>
          <NavLink to="/account/addresses" className={side}>Manage addresses</NavLink>
          <NavLink to="/account/password" className={side}>Change password</NavLink>
        </div>
        <div>
          <p className="px-3 pb-1 text-xs font-bold text-slate-400">My stuff</p>
          <NavLink to="/account/reviews" className={side}>My reviews and ratings</NavLink>
          <NavLink to="/wishlist" className={side}>My wishlist</NavLink>
        </div>
        <button className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-red-600 hover:bg-red-50" onClick={() => { navigate("/"); logout(); }}>Logout</button>
      </nav>
    </aside>
  );
}

// One line of the profile: shows the value, "Edit" turns it into a small form.
function Row({ label, value, name, type = "text", placeholder, needsPassword, hint }) {
  const { loadUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setError(""); setBusy(true);
    const f = new FormData(e.target);
    const body = { [name]: f.get(name) };
    if (needsPassword) body.current_password = f.get("current_password");
    try {
      await api("/auth/me/", { method: "PATCH", body });
      await loadUser();
      setEditing(false); setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <h3 className="font-bold">{label}</h3>
        {!editing && <button className="text-sm font-bold text-brand hover:underline" onClick={() => { setEditing(true); setSaved(false); }} aria-label={`Edit ${label}`}>Edit</button>}
        {saved && !editing && <span role="status" className="inline-flex items-center gap-1 text-sm font-semibold text-leaf"><SuccessMark size={16} />Saved</span>}
      </div>
      {editing ? (
        <form onSubmit={save} className="flex flex-wrap items-start gap-2">
          <label className="sr-only" htmlFor={`f-${name}`}>{label}</label>
          <input id={`f-${name}`} name={name} type={type} defaultValue={value} placeholder={placeholder} required={name !== "phone"} className="input max-w-xs" autoFocus />
          {needsPassword && <input name="current_password" type="password" placeholder="Current password" aria-label="Current password" className="input max-w-xs" required />}
          <button className="btn" disabled={busy}>Save</button>
          <button type="button" className="btn-light" onClick={() => { setEditing(false); setError(""); }}>Cancel</button>
          {hint && <p className="w-full text-xs text-slate-500">{hint}</p>}
          <div className="w-full"><ErrorText>{error}</ErrorText></div>
        </form>
      ) : (
        <p className="input max-w-xs bg-slate-50 text-slate-700">{value || <span className="text-slate-400">Not added</span>}</p>
      )}
    </div>
  );
}

function Profile() {
  const { user } = useAuth();
  useTitle("Profile information");
  return (
    <div className="space-y-8">
      <div className="card space-y-6">
        <h1 className="text-xl font-bold">Profile information</h1>
        <Row label="Name" name="name" value={user.name} />
        <Row label="Email address" name="email" type="email" value={user.email} needsPassword hint="Your login email changes too. We ask for your password to keep your account safe." />
        <Row label="Mobile number" name="phone" type="tel" value={user.phone} placeholder="10 digit number" />
      </div>
      <div className="card space-y-4 text-sm">
        <h2 className="text-lg font-bold">FAQs</h2>
        <div><h3 className="font-bold">What happens when I change my email address?</h3><p className="text-slate-600">Your login email changes. Your orders, addresses and wishlist stay with your account.</p></div>
        <div><h3 className="font-bold">Is my mobile number used for delivery?</h3><p className="text-slate-600">Delivery uses the mobile number saved with each address. This number is only for your profile.</p></div>
        <div><h3 className="font-bold">Can a seller see my details?</h3><p className="text-slate-600">A seller sees your name and delivery address for orders you place with them, and nothing else.</p></div>
      </div>
    </div>
  );
}

const FIELDS = [["full_name", "Full name"], ["phone", "Mobile number"], ["line", "House no, street, area"], ["city", "City"], ["state", "State"], ["pincode", "Pincode"]];

function Addresses() {
  useTitle("Manage addresses");
  const list = useLoad("/addresses/");
  const [editing, setEditing] = useState(null); // an address, "new", or null
  const [error, setError] = useState("");

  const save = async (e) => {
    e.preventDefault(); setError("");
    const body = Object.fromEntries(new FormData(e.target));
    try {
      if (editing === "new") await api("/addresses/", { method: "POST", body });
      else await api(`/addresses/${editing.id}/`, { method: "PATCH", body });
      setEditing(null); await list.reload();
    } catch (err) { setError(err.message); }
  };
  const remove = async (a) => {
    if (!window.confirm("Delete this address? Orders you already placed keep it.")) return;
    try { await api(`/addresses/${a.id}/`, { method: "DELETE" }); await list.reload(); } catch (err) { setError(err.message); }
  };

  const form = (
    <form onSubmit={save} key={editing?.id || "new"} className="card grid gap-3 sm:grid-cols-2">
      <h2 className="text-lg font-bold sm:col-span-2">{editing === "new" ? "Add a new address" : "Edit address"}</h2>
      {FIELDS.map(([name, label]) => (
        <input key={name} name={name} placeholder={label} aria-label={label} required defaultValue={editing?.[name] || ""} className={`input ${name === "line" ? "sm:col-span-2" : ""}`} />
      ))}
      <div className="flex gap-2 sm:col-span-2"><button className="btn">Save address</button><button type="button" className="btn-light" onClick={() => { setEditing(null); setError(""); }}>Cancel</button></div>
    </form>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2"><h1 className="text-xl font-bold">Manage addresses</h1>
        {!editing && <button className="btn-light" onClick={() => { setEditing("new"); setError(""); }}>+ Add new address</button>}</div>
      {editing && form}
      <ErrorText>{error}</ErrorText>
      {list.data?.length === 0 && !editing && <Empty icon={UserIcon}>You have no saved addresses yet.</Empty>}
      {list.data?.map((a) => (
        <div key={a.id} className="card flex flex-wrap items-start justify-between gap-3">
          <div className="text-sm"><p className="font-bold">{a.full_name} <span className="ml-2 font-normal text-slate-500">{a.phone}</span></p>
            <p className="text-slate-600">{a.line}, {a.city}, {a.state} {a.pincode}</p></div>
          <div className="flex gap-3 text-sm font-semibold">
            <button className="text-brand hover:underline" aria-label={`Edit address of ${a.full_name}`} onClick={() => { setEditing(a); setError(""); }}>Edit</button>
            <button className="text-red-600 hover:underline" aria-label={`Delete address of ${a.full_name}`} onClick={() => remove(a)}>Delete</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Password() {
  useTitle("Change password");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setError(""); setDone(false); setBusy(true);
    const f = new FormData(e.target);
    try {
      await api("/auth/password/", { method: "POST", body: { current_password: f.get("current_password"), new_password: f.get("new_password") } });
      e.target.reset(); setDone(true);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="card max-w-md space-y-3">
      <h1 className="text-xl font-bold">Change password</h1>
      <input name="current_password" type="password" autoComplete="current-password" placeholder="Current password" aria-label="Current password" className="input" required />
      <input name="new_password" type="password" autoComplete="new-password" placeholder="New password" aria-label="New password" className="input" required />
      <ErrorText>{error}</ErrorText>
      {done && <p role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-leaf"><SuccessMark size={18} />Password changed.</p>}
      <button className="btn" disabled={busy}>Change password</button>
    </form>
  );
}

function Reviews() {
  useTitle("My reviews and ratings");
  const list = useLoad("/reviews/mine/");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">My reviews and ratings</h1>
      {list.error && <ErrorText>{list.error}</ErrorText>}
      {list.data?.length === 0 && <Empty icon={StarIcon} action={<Link to="/orders" className="btn">See my orders</Link>}>You have not reviewed anything yet. After an order is delivered you can rate it from the product page.</Empty>}
      {list.data?.map((r) => (
        <Link key={r.id} to={`/product/${r.product_id}`} className="card flex gap-4 hover:border-brand/50">
          <Image src={r.image_url} alt="" className="size-20 shrink-0 rounded-lg" />
          <div className="min-w-0 space-y-1">
            <p className="truncate font-bold">{r.product_name}</p>
            <Stars value={r.rating} />
            {r.comment && <p className="text-sm text-slate-600">{r.comment}</p>}
            <p className="text-xs text-slate-400">{date(r.created_at)}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}

// My Orders, My Wishlist and the account pages all sit in this one frame, with the account menu on the left.
export function AccountShell({ children }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[17rem_1fr]">
      <Sidebar />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export default function Account() {
  const { user } = useAuth();
  if (user.role !== "customer") return <Navigate to="/" replace />;
  return (
    <AccountShell>
        <Routes>
          <Route index element={<Profile />} />
          <Route path="addresses" element={<Addresses />} />
          <Route path="password" element={<Password />} />
          <Route path="reviews" element={<Reviews />} />
          <Route path="*" element={<Navigate to="/account" replace />} />
        </Routes>
    </AccountShell>
  );
}
