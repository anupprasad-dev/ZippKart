import { Link } from "react-router-dom";
import { SearchIcon } from "../components/icons.jsx";
import { useTitle } from "../lib/site.js";

export default function NotFound() {
  useTitle("Page not found");
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-brand-soft text-brand"><SearchIcon width={30} height={30} /></span>
      <p className="font-display text-6xl font-extrabold text-brand">404</p>
      <h1 className="text-2xl font-bold">We could not find that page</h1>
      <p className="text-slate-600">The link may be old, or the product may have been removed. Try the shop or the help page.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/" className="btn">Go to the shop</Link>
        <Link to="/help" className="btn-light">Help and contact</Link>
      </div>
    </div>
  );
}
