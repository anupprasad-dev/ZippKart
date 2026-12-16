import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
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
    <form onSubmit={submit} className="card mx-auto max-w-sm space-y-3">
      <h1 className="text-xl font-bold">Login</h1>
      <input className="input" name="email" type="email" placeholder="Email" required />
      <input className="input" name="password" type="password" placeholder="Password" required />
      <ErrorText>{error}</ErrorText>
      <button className="btn w-full" disabled={busy}>Login</button>
      <p className="text-center text-sm">New here? <Link className="font-semibold text-brand" to="/register">Create account</Link></p>
    </form>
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
    <form onSubmit={submit} className="card mx-auto max-w-sm space-y-3">
      <h1 className="text-xl font-bold">Create account</h1>
      <select className="input" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
        <option value="customer">I want to buy (Customer)</option>
        <option value="seller">I want to sell (Seller)</option>
      </select>
      <input className="input" name="name" placeholder="Your name" required />
      {role === "seller" && <input className="input" name="shop_name" placeholder="Shop name" required />}
      <input className="input" name="email" type="email" placeholder="Email" required />
      <input className="input" name="password" type="password" placeholder="Password (min 8 characters)" minLength={8} required />
      <ErrorText>{error}</ErrorText>
      <button className="btn w-full" disabled={busy}>Register</button>
      <p className="text-center text-sm">Have an account? <Link className="font-semibold text-brand" to="/login">Login</Link></p>
    </form>
  );
}
