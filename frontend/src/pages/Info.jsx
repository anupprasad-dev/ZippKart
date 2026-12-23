import { Link } from "react-router-dom";
import { SITE, useTitle } from "../lib/site.js";

function Doc({ title, intro, updated, children }) {
  useTitle(title, intro);
  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2 border-b border-slate-200 pb-5">
        <h1 className="text-3xl font-extrabold sm:text-4xl">{title}</h1>
        {intro && <p className="text-lg text-slate-600">{intro}</p>}
        {updated && <p className="text-sm text-slate-500">Last updated {updated}</p>}
      </header>
      <div className="space-y-6 leading-relaxed text-slate-700 [&_a]:font-semibold [&_a]:text-brand [&_a]:underline [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">
        {children}
      </div>
    </article>
  );
}

const S = ({ title, children }) => <section><h2>{title}</h2>{children}</section>;

export function About() {
  return (
    <Doc title="About Zippkart" intro="A marketplace for independent sellers, built so that you never pay before you hold the product.">
      <S title="What we do">
        <p>Zippkart brings small shops from across India onto one site. You fill one cart with products from different sellers, place one order, and pay in cash when it reaches your door.</p>
      </S>
      <S title="How an order works">
        <ul>
          <li>You place the order. Each seller in it gets their own part to pack.</li>
          <li>A Zippkart delivery partner picks the parcel up from the seller and brings it to you.</li>
          <li>You pay the delivery partner in cash. Nothing is paid online.</li>
          <li>Within {SITE.returnDays} days you can return a product, and we pay your money back.</li>
        </ul>
      </S>
      <S title="Why you can trust what you see">
        <p>Every shop is approved by our team before its products appear. Only people who have received a product can review it, so ratings come from real buyers.</p>
      </S>
      <S title="Sell with us">
        <p>Open a shop, add products with at least six photos, make your own coupons and let our partners handle delivery. <Link to="/register">Create a seller account</Link>.</p>
      </S>
    </Doc>
  );
}

export function Help() {
  return (
    <Doc title="Help and contact" intro="Answers to the questions we hear most, and how to reach us.">
      <S title="Contact us">
        <ul>
          <li>Email: <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a></li>
          <li>Phone: {SITE.supportPhone} ({SITE.supportHours})</li>
          <li>Address: {SITE.address}</li>
        </ul>
        <p className="mt-2">Please keep your order number ready. It is shown on the My Orders page.</p>
      </S>
      <S title="Where is my order?"><p>Open <Link to="/orders">My Orders</Link>. Each seller's part has a tracker that shows if it is placed, confirmed, shipped or delivered.</p></S>
      <S title="Can I cancel an order?"><p>Yes, until your delivery partner picks the parcel up from the seller. After that the parcel is on its way and cannot be cancelled, but you can still return it within {SITE.returnDays} days of delivery.</p></S>
      <S title="How do I return something?"><p>On My Orders, choose Return items on a delivered order and tell us why. The seller reviews it. If it is accepted, your refund is created and Zippkart pays it back to you. Read the full <Link to="/returns">return and refund policy</Link>.</p></S>
      <S title="How do I pay?"><p>All orders are cash on delivery. Keep the exact amount ready for the delivery partner. Your invoice is available from My Orders once the order is delivered.</p></S>
      <S title="I am a seller. Why can I not add products?"><p>A new seller account must be approved by our team first. After approval, refresh the page. A product also needs at least six photos before customers can see it.</p></S>
    </Doc>
  );
}

export function Returns() {
  return (
    <Doc title="Return and refund policy" intro={`You can return a delivered product within ${SITE.returnDays} days.`} updated="December 2026">
      <S title="Who can return">
        <p>Any customer whose order was delivered, for {SITE.returnDays} days counted from the delivery date. After that the Return button is no longer shown.</p>
      </S>
      <S title="How it works">
        <ul>
          <li>Choose Return items on the order and write the reason.</li>
          <li>The seller accepts or rejects the request. A rejected request is closed and the seller keeps the order as delivered.</li>
          <li>When a return is accepted the items go back into the seller's stock and a refund is created for you.</li>
          <li>Zippkart pays your refund back in cash or UPI. The order page shows when it has been paid.</li>
        </ul>
      </S>
      <S title="How much you get back">
        <p>You get back what you paid for the returned part of the order, after any coupon discount that was applied to it. Delivery is free, so there is no delivery fee to return.</p>
      </S>
      <S title="Cancelling instead">
        <p>An order can be cancelled until the delivery partner has picked it up. You never paid anything yet, so there is nothing to refund.</p>
      </S>
      <S title="Need help?"><p>Write to <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a> with your order number.</p></S>
    </Doc>
  );
}

export function Terms() {
  return (
    <Doc title="Terms of use" intro={`The rules for using ${SITE.name} as a customer or a seller.`} updated="December 2026">
      <S title="Using the site">
        <p>You must give true details when you register and keep your password private. You are responsible for what happens under your account.</p>
      </S>
      <S title="Orders and payment">
        <ul>
          <li>All orders are cash on delivery. You agree to pay the amount shown on your order when it is delivered.</li>
          <li>Prices and stock are set by sellers and can change. The price you see at checkout is the price you pay.</li>
        </ul>
      </S>
      <S title="Sellers">
        <ul>
          <li>A seller account needs approval from Zippkart. We can hide products or switch off a shop that breaks these terms.</li>
          <li>Sellers must list only products they can really supply, with true photos and descriptions.</li>
          <li>Zippkart keeps a commission on each sold product. The rate is shown in your Earnings page and is fixed per order when it is placed.</li>
          <li>Sellers who add a GSTIN are responsible for its correctness.</li>
        </ul>
      </S>
      <S title="Reviews">
        <p>Only customers whose order was delivered can review a product. Reviews must be honest and respectful. We can remove a review that is abusive or false.</p>
      </S>
      <S title="Returns"><p>Returns follow our <Link to="/returns">return and refund policy</Link>.</p></S>
      <S title="Changes and contact">
        <p>We may update these terms. Questions: <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>.</p>
      </S>
    </Doc>
  );
}

export function Privacy() {
  return (
    <Doc title="Privacy policy" intro="What we keep about you, why, and who sees it." updated="December 2026">
      <S title="What we collect">
        <ul>
          <li>Your name, email and password (the password is stored only in a scrambled form).</li>
          <li>Your delivery addresses and phone numbers, so orders can reach you.</li>
          <li>Your cart, wishlist, orders and reviews.</li>
          <li>For sellers: shop name, shop description and an optional GSTIN.</li>
        </ul>
      </S>
      <S title="Who sees it">
        <ul>
          <li>The seller of a product sees your name and delivery address for that order, and the delivery partner sees it for the parcel they carry.</li>
          <li>Your reviews show your name to other shoppers.</li>
          <li>Our admin team can see accounts and orders to run the site and solve problems.</li>
          <li>Photos you upload as a seller are stored with our image provider, Cloudinary.</li>
        </ul>
      </S>
      <S title="What we do not do">
        <p>We do not sell your data. We do not take card or bank details because we do not take online payments.</p>
      </S>
      <S title="Your choices">
        <p>You can edit or delete your saved addresses on the My Orders and checkout pages. To have your account removed, write to <a href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>. Orders we must keep for records stay in an anonymous form where the law allows.</p>
      </S>
      <S title="Sign-in on your device">
        <p>We keep a sign-in token in your browser's storage so you stay logged in. Logging out removes it. We do not use advertising trackers.</p>
      </S>
    </Doc>
  );
}
