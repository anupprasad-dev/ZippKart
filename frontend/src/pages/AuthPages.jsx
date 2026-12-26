import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { CashIcon, ReturnIcon, StarIcon } from "../components/icons.jsx";
import { Wordmark } from "../components/Layout.jsx";
import { ErrorText } from "../components/ui.jsx";

const HOME = { customer: "/", seller: "/seller/products", admin: "/admin", delivery: "/delivery" };

function useSubmit(action, onFail) {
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
      onFail?.();
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, submit, clear: () => setError("") };
}

// Login and sign-up open as a popup over the shop, like on Flipkart: brand panel on the left, form on the right.
function Modal({ onClose, title, intro, shake, children }) {
  const box = useRef(null);
  useEffect(() => { // wrong details: shake the box (restart the animation each time)
    const el = box.current;
    if (!shake || !el) return;
    el.classList.remove("zk-shake");
    void el.offsetWidth;
    el.classList.add("zk-shake");
  }, [shake]);
  useEffect(() => {
    const previous = document.activeElement;
    box.current?.querySelector("input")?.focus();
    const key = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; previous?.focus?.(); };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <button className="absolute inset-0 bg-ink/60" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div ref={box} className="relative grid max-h-[94vh] w-full max-w-3xl overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl md:grid-cols-[0.85fr_1.15fr]">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand p-8 text-white md:flex">
          <span aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-white/10" />
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-16 -left-12 size-52 rounded-full bg-glow/25" />
          <div className="relative space-y-3">
            <Wordmark size={32} />
            <p className="pt-4 font-display text-3xl font-extrabold leading-tight">Buy from independent sellers. Pay at your door.</p>
          </div>
          <ul className="relative space-y-2.5 text-sm text-white/90">
            <li className="flex items-center gap-3"><CashIcon className="text-glow" />Cash on delivery on every order</li>
            <li className="flex items-center gap-3"><ReturnIcon className="text-glow" />7-day returns with a refund</li>
            <li className="flex items-center gap-3"><StarIcon className="text-glow" />Reviews only from real buyers</li>
          </ul>
        </aside>
        <div className="overflow-y-auto p-6 sm:p-8">
          <button onClick={onClose} aria-label="Close" className="absolute right-4 top-3 text-3xl leading-none text-slate-400 hover:text-ink">×</button>
          <div className="mb-5 space-y-1 pr-6">
            <h2 id="auth-title" className="text-2xl font-extrabold">{title}</h2>
            <p className="text-sm text-slate-600">{intro}</p>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function Field({ label, type, invalid, ...props }) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  return (
    <label className="block space-y-1.5 text-sm font-semibold">
      {label}
      <span className="relative block">
        <input aria-invalid={invalid || undefined} className={`input font-normal ${isPassword ? "pr-16" : ""}`} type={isPassword && shown ? "text" : type} {...props} />
        {isPassword && (
          <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-brand hover:underline">{shown ? "Hide" : "Show"}</button>
        )}
      </span>
    </label>
  );
}

function LoginForm({ onDone, switchMode, onFail }) {
  const { login } = useAuth();
  const { error, busy, submit, clear } = useSubmit(async ({ email, password }) => onDone(await login(email, password)), onFail);
  return (
    <form onSubmit={submit} onInput={() => error && clear()} className="space-y-4">
      <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@example.com" invalid={!!error} required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" invalid={!!error} required />
      <ErrorText>{error}</ErrorText>
      <button className="btn w-full py-3" disabled={busy}>Login</button>
      <p className="text-center text-sm text-slate-600">New to Zippkart? <button type="button" className="font-bold text-brand hover:underline" onClick={() => switchMode("register")}>Create an account</button></p>
    </form>
  );
}

function RegisterForm({ onDone, switchMode, role, setRole, onFail }) {
  const { login } = useAuth();
  const { error, busy, submit } = useSubmit(async (form) => {
    await api("/auth/register/", { method: "POST", body: form });
    onDone(await login(form.email, form.password));
  }, onFail);
  return (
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
      <button className="btn w-full py-3" disabled={busy}>Create account</button>
      <p className="text-center text-sm text-slate-600">Already have an account? <button type="button" className="font-bold text-brand hover:underline" onClick={() => switchMode("login")}>Login</button></p>
    </form>
  );
}

/**
 * The login / sign-up popup.
 * - mode: which form to start on
 * - from: the page the person wanted before being asked to log in (they go back there afterwards)
 * - onClose: closes the popup without logging in
 */
export function AuthModal({ mode: first = "login", from, onClose }) {
  const [mode, setMode] = useState(first);
  const [role, setRole] = useState("customer");
  const [fails, setFails] = useState(0);
  const onFail = () => setFails((n) => n + 1);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const done = (user) => {
    onClose(true);
    // back to the page they wanted, but only if their role is allowed there
    const allowed = from && (user.role === "customer" ? !/^\/(admin|seller)/.test(from) : from.startsWith("/" + user.role));
    if (user.role !== "customer" || pathname === "/login" || pathname === "/register") navigate(allowed ? from : HOME[user.role], { replace: true });
    else if (allowed && from !== pathname) navigate(from, { replace: true });
  };
  const login = mode === "login";
  return (
    <Modal onClose={() => onClose(false)} key={mode} shake={fails}
      title={login ? "Welcome back" : "Create your account"}
      intro={login ? "Log in to see your orders, cart and wishlist." : role === "seller" ? "Open your shop. An admin approves new sellers before products go live." : "Shop from independent sellers and pay in cash on delivery."}>
      {login ? <LoginForm onDone={done} switchMode={setMode} onFail={onFail} /> : <RegisterForm onDone={done} switchMode={setMode} role={role} setRole={setRole} onFail={onFail} />}
    </Modal>
  );
}
