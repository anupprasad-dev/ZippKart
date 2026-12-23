// "Cart, Address, Done": shows where the customer is in buying. current is 0, 1 or 2.
const STEPS = ["Cart", "Address and review", "Order placed"];

export function Steps({ current }) {
  return (
    <ol aria-label="Buying steps" className="flex items-center gap-2 text-sm font-semibold">
      {STEPS.map((name, i) => (
        <li key={name} aria-current={i === current ? "step" : undefined} className="flex items-center gap-2">
          <span className={`grid size-6 place-items-center rounded-full text-xs font-extrabold ${i < current ? "bg-green-600 text-white" : i === current ? "bg-brand text-white" : "bg-slate-200 text-slate-500"}`}>
            {i < current ? "✓" : i + 1}
          </span>
          <span className={i === current ? "text-ink" : "text-slate-500"}>{name}</span>
          {i < STEPS.length - 1 && <span aria-hidden="true" className="mx-1 h-px w-5 bg-slate-300 sm:w-10" />}
        </li>
      ))}
    </ol>
  );
}
