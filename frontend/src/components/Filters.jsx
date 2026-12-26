import { useEffect, useState } from "react";
import { StarIcon } from "./icons.jsx";

const KEYS = ["min_price", "max_price", "min_rating", "in_stock"];
export const activeFilters = (params) => KEYS.filter((k) => params.get(k)).length;

// Price, rating and stock filters. They live in the page address, so a filtered list can be shared or reloaded.
export function Filters({ params, update, clear }) {
  const [open, setOpen] = useState(false);
  const count = activeFilters(params);
  // The page address updates a moment after a click, so the ticks are kept here to react at once.
  const [rating, setRating] = useState(params.get("min_rating") || "");
  const [inStock, setInStock] = useState(params.get("in_stock") === "1");
  useEffect(() => {
    setRating(params.get("min_rating") || "");
    setInStock(params.get("in_stock") === "1");
  }, [params]);
  const apply = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    update({ min_price: f.get("min_price"), max_price: f.get("max_price") });
  };
  const heading = "mb-2 font-display text-base font-bold";

  return (
    <aside className="lg:sticky lg:top-36 lg:self-start">
      <button type="button" className="btn-light w-full justify-between lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>Filters{count > 0 && ` (${count})`}</span><span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      <div className={`${open ? "mt-3" : "hidden"} space-y-6 rounded-xl border border-slate-200 bg-white p-4 lg:mt-0 lg:block`}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Filters</h2>
          {count > 0 && <button type="button" className="text-sm font-semibold text-brand hover:underline" onClick={clear}>Clear all</button>}
        </div>

        <form onSubmit={apply} key={`${params.get("min_price")}-${params.get("max_price")}`}>
          <h3 className={heading}>Price</h3>
          <div className="flex items-center gap-2">
            <input className="input px-2.5" name="min_price" type="number" min="0" inputMode="numeric" placeholder="Min ₹" aria-label="Minimum price" defaultValue={params.get("min_price") || ""} />
            <span className="text-slate-400">to</span>
            <input className="input px-2.5" name="max_price" type="number" min="0" inputMode="numeric" placeholder="Max ₹" aria-label="Maximum price" defaultValue={params.get("max_price") || ""} />
          </div>
          <button className="btn-light mt-2 w-full">Apply price</button>
        </form>

        <fieldset>
          <legend className={heading}>Customer rating</legend>
          <div className="space-y-1.5">
            {[["", "Any rating"], ["4", "4 stars and up"], ["3", "3 stars and up"]].map(([value, label]) => (
              <label key={value} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="rating" className="accent-brand" checked={rating === value} onChange={() => { setRating(value); update({ min_rating: value }); }} />
                {value && <StarIcon width={14} height={14} className="text-amber-400" fill="currentColor" />}{label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="size-4 accent-brand" checked={inStock} onChange={(e) => { setInStock(e.target.checked); update({ in_stock: e.target.checked ? "1" : "" }); }} />
          Show only products in stock
        </label>
      </div>
    </aside>
  );
}
