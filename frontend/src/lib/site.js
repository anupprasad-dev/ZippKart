import { useEffect } from "react";

// Change these before you go live. They are shown on the Help, Terms and Privacy pages and on invoices.
export const SITE = {
  name: "Zippkart",
  supportEmail: "support@zippkart.example",
  supportPhone: "+91 00000 00000",
  supportHours: "Mon to Sat, 10 am to 6 pm IST",
  address: "Bhubaneswar, Odisha, India",
  deliveryDays: [3, 5], // the estimate shown on product pages
  returnDays: 7, // keep in step with SellerOrder.RETURN_DAYS in the backend
};

const DESCRIPTION = "Buy from independent sellers across India and pay cash on delivery.";

// Sets the browser tab title and the page description. Search engines and link previews read these.
export function useTitle(title, description = DESCRIPTION) {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE.name}` : `${SITE.name}: independent sellers, cash on delivery`;
    const tag = document.querySelector('meta[name="description"]');
    tag?.setAttribute("content", description.slice(0, 160));
    return () => {
      document.title = `${SITE.name}: independent sellers, cash on delivery`;
      tag?.setAttribute("content", DESCRIPTION);
    };
  }, [title, description]);
}
