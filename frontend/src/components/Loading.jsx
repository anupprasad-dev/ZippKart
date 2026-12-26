import { useEffect, useSyncExternalStore } from "react";
import { Logo } from "./icons.jsx";
import { busyStore, endBusy, startBusy } from "../api.js";

// A thin bar across the top while anything is loading, like YouTube or GitHub.
// It waits 150 ms first, so quick requests do not make it flash.
export function TopLoader() {
  const busy = useSyncExternalStore(busyStore.subscribe, busyStore.get) > 0;
  return (
    <div aria-hidden="true" className={`pointer-events-none fixed inset-x-0 top-0 z-[60] h-1 overflow-hidden transition-opacity duration-300 ${busy ? "opacity-100 delay-150" : "opacity-0"}`}>
      <div className="zk-bar h-full w-1/3 rounded-r-full bg-accent shadow-[0_0_8px_var(--color-accent)]" />
    </div>
  );
}

// The page loader: the Zippkart mark hops while a ring circles it. Replaces grey placeholder shapes.
export function BrandLoader({ label = "Loading", className = "min-h-[45vh]" }) {
  return (
    <div role="status" aria-label={label} className={`grid place-items-center ${className}`}>
      <div className="relative grid size-24 place-items-center">
        <svg viewBox="0 0 96 96" className="zk-orbit absolute inset-0" aria-hidden="true">
          <circle cx="48" cy="48" r="44" fill="none" stroke="var(--color-brand)" strokeOpacity="0.12" strokeWidth="4" />
          <circle cx="48" cy="48" r="44" fill="none" stroke="var(--color-brand)" strokeWidth="4" strokeLinecap="round" strokeDasharray="70 207" />
          <circle cx="48" cy="4" r="5" fill="var(--color-accent)" />
        </svg>
        <div className="zk-hop"><Logo size={44} /></div>
      </div>
    </div>
  );
}

export function Spinner({ className = "size-8" }) {
  return <span role="status" aria-label="Loading" className={`inline-block animate-spin rounded-full border-4 border-brand/20 border-t-brand ${className}`} />;
}

// Shown in the page area while the code of the next page is still arriving (the header and menu stay put).
export function Pending() {
  useEffect(() => { startBusy(); return endBusy; }, []);
  return <BrandLoader />;
}
