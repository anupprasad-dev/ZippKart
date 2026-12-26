import { useEffect, useSyncExternalStore } from "react";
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

export function Spinner({ className = "size-8" }) {
  return <span role="status" aria-label="Loading" className={`inline-block animate-spin rounded-full border-4 border-brand/20 border-t-brand ${className}`} />;
}

// Shown in the page area while the code of the next page is still arriving (the header and menu stay put).
export function Pending() {
  useEffect(() => { startBusy(); return endBusy; }, []);
  return <div className="grid min-h-[40vh] place-items-center"><Spinner /></div>;
}
