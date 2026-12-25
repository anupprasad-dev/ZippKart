import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { CashIcon, ReturnIcon, StarIcon } from "../components/icons.jsx";
import { Wordmark } from "../components/Layout.jsx";
import { ErrorText } from "../components/ui.jsx";

const HOME = { customer: "/", seller: "/seller/products", admin: "/admin", delivery: "/delivery" };

function useSubmit(action) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await action(Object.fromEntries(new FormData(e.target)));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, submit };
}

// Both forms share one frame: a brand panel on wide screens, the form on its own on a phone.
function AuthFrame({ title, intro, children }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand p-12 text-white lg:flex">
        <span aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-white/10" />
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-20 -left-16 size-64 rounded-full bg-accent/20" />
        <Link to="/" className="relative text-white"><Wordmark size={38} /></Link>
        <div className="relative space-y-6">
          <p className="max-w-md font-display text-5xl font-extrabold leading-[1.05]">Buy from independent sellers. Pay at your door.</p>
          <ul className="space-y-3 text-white/90">
            <li className="flex items-center gap-3"><CashIcon className="text-accent" />Cash on delivery on every order</li>
            <li className="flex items-center gap-3"><ReturnIcon className="text-accent" />7-day returns with a refund</li>
            <li className="flex items-center gap-3"><StarIcon className="text-accent" />Reviews only from real buyers</li>
          </ul>
        </div>
        <p className="text-sm text-white/60">© {new Date().getFullYear()} Zippkart</p>
      </aside>
      <main className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm space-y-6">
          <Link to="/" className="inline-block lg:hidden"><Wordmark /></Link>
          <div className="space-y-1">
            <h1 className="text-3xl font-extrabold">{title}</h1>
            <p className="text-slate-600">{intro}</p>
          </div>
          {children}
          <Link to="/" className="inline-block text-sm font-semibold text-slate-500 hover:text-brand">Back to the shop</Link>
        </div>
      </main>
    </div>
  );
}

function Field({ label, type, ...props }) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  return (
    <label className="block space-y-1.5 text-sm font-semibold">
      {label}
      <span className="relative block">
        <input className={`input font-normal ${isPassword ? "pr-16" : ""}`} type={isPassword && shown ? "text" : type} {...props} />
        {isPassword && (
          <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-brand hover:underline">{shown ? "Hide" : "Show"}</button>
        )}
      </span>
    </label>
  );
}

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const { error, busy, submit } = useSubmit(async ({ email, password }) => {
    const user = await login(email, password);
    // go back to the page they wanted, but only if their role is allowed there
    const allowed = from && (user.role === "customer" ? !/^\/(admin|seller)/.test(from) : from.startsWith("/" + user.role));
    navigate(allowed ? from : HOME[user.role], { replace: true });
  });
  return (
    <AuthFrame title="Welcome back" intro="Log in to see your orders, cart and wishlist.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full py-3" disabled={busy}>{busy ? "Logging in…" : "Login"}</button>
        <p className="text-center text-sm text-slate-600">New to Zippkart? <Link className="font-bold text-brand" to="/register">Create an account</Link></p>
      </form>
    </AuthFrame>
  );
}

export function Register() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState("customer");
  const { error, busy, submit } = useSubmit(async (form) => {
    await api("/auth/register/", { method: "POST", body: form });
    const user = await login(form.email, form.password);
    navigate(HOME[user.role], { replace: true });
  });
  return (
    <AuthFrame title="Create your account" intro={role === "seller" ? "Open your shop. An admin approves new sellers before products go live." : "Shop from independent sellers and pay in cash on delivery."}>
      <form onSubmit={submit} className="space-y-4">
        <input type="hidden" name="role" value={role} />
        <div className="grid grid-cols-2 gap-1 rounded-full bg-slate-100 p-1" role="group" aria-label="Account type">
          {[["customer", "I want to buy"], ["seller", "I want to sell"]].map(([value, text]) => (
            <button key={value} type="button" aria-pressed={role === value} onClick={() => setRole(value)}
              className={`rounded-full px-3 py-2 text-sm font-semibold ${role === value ? "bg-white text-brand shadow-sm" : "text-slate-600"}`}>{text}</button>
          ))}
        </div>
        <Field label="Your name" name="name" autoComplete="name" required />
        {role === "seller" && <Field label="Shop name" name="shop_name" required />}
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={8} placeholder="At least 8 characters" required />
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full py-3" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        <p className="text-center text-sm text-slate-600">Already have an account? <Link className="font-bold text-brand" to="/login">Login</Link></p>
      </form>
    </AuthFrame>
  );
}
