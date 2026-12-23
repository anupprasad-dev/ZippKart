import { Link, useParams } from "react-router-dom";
import { date, ErrorText, ListSkeleton, money, useLoad } from "../components/ui.jsx";
import { SITE, useTitle } from "../lib/site.js";

// A bill for one delivered part of an order. "Print or save as PDF" uses the browser's print dialog.
export default function Invoice() {
  const { partId } = useParams();
  const state = useLoad(`/orders/parts/${partId}/invoice/`);
  const inv = state.data;
  useTitle(inv ? `Invoice ${inv.invoice_no}` : "Invoice");
  const a = inv?.address;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to="/orders" className="text-sm font-semibold text-brand">Back to My Orders</Link>
        {inv && <button className="btn" onClick={() => window.print()}>Print or save as PDF</button>}
      </div>
      {state.error && <ErrorText>{state.error}</ErrorText>}
      {!inv && !state.error && <ListSkeleton rows={2} />}
      {inv && (
        <article className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 print:rounded-none print:border-0 print:p-0">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <p className="font-display text-2xl font-extrabold text-brand">{SITE.name}</p>
              <p className="text-sm text-slate-500">{SITE.address}</p>
            </div>
            <div className="text-right">
              <h1 className="text-2xl font-extrabold">Invoice</h1>
              <p className="text-sm font-semibold">{inv.invoice_no}</p>
              <p className="text-sm text-slate-500">Order #{inv.order_id} · placed {date(inv.ordered_at)}</p>
              <p className="text-sm text-slate-500">Delivered {date(inv.delivered_at)}</p>
            </div>
          </header>

          <div className="grid gap-5 text-sm sm:grid-cols-2">
            <div>
              <h2 className="mb-1 font-bold">Sold by</h2>
              <p className="font-semibold">{inv.seller.shop_name}</p>
              <p className="text-slate-600">{inv.seller.gstin ? `GSTIN: ${inv.seller.gstin}` : "GSTIN: not provided by the seller"}</p>
            </div>
            <div>
              <h2 className="mb-1 font-bold">Delivered to</h2>
              <p className="font-semibold">{a.full_name}</p>
              <p className="text-slate-600">{a.line}, {a.city}, {a.state} {a.pincode}</p>
              <p className="text-slate-600">Phone {a.phone}</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-300 text-slate-500">
                <tr><th className="py-2 pr-2 font-semibold">Product</th><th className="px-2 text-right font-semibold">Price</th><th className="px-2 text-right font-semibold">Qty</th><th className="py-2 pl-2 text-right font-semibold">Amount</th></tr>
              </thead>
              <tbody>
                {inv.items.map((i, n) => (
                  <tr key={n} className="border-b border-slate-100">
                    <td className="py-2 pr-2">{i.name}<span className="block text-xs text-slate-500">{i.variant}</span></td>
                    <td className="px-2 text-right">{money(i.price)}</td>
                    <td className="px-2 text-right">{i.quantity}</td>
                    <td className="py-2 pl-2 text-right">{money(i.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <dl className="ml-auto w-full max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><dt>Items total</dt><dd>{money(inv.items_total)}</dd></div>
            {Number(inv.discount) > 0 && <div className="flex justify-between text-green-700"><dt>Coupon {inv.coupon_code}</dt><dd>− {money(inv.discount)}</dd></div>}
            <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-extrabold"><dt>Amount to pay</dt><dd>{money(inv.subtotal)}</dd></div>
            <p className="pt-1 text-xs text-slate-500">Payment: {inv.payment}. Prices include all taxes. Delivery is free.</p>
          </dl>

          <p className="border-t border-slate-200 pt-4 text-xs text-slate-500">
            This is a computer-generated invoice and needs no signature. Returns accepted within {SITE.returnDays} days of delivery. Questions: {SITE.supportEmail}.
          </p>
        </article>
      )}
    </div>
  );
}
