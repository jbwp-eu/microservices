"use client";
import { useState } from "react";
import {
  CardElement,
  Elements,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";

const stripeByKey = new Map<string, Promise<Stripe | null>>();

function stripeFor(publishableKey: string) {
  const existing = stripeByKey.get(publishableKey);
  if (existing) return existing;
  const created = loadStripe(publishableKey);
  stripeByKey.set(publishableKey, created);
  return created;
}

function Checkout({ orderId }: { orderId: string }) {
  const stripe = useStripe(),
    elements = useElements();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function pay() {
    if (!stripe || !elements) return;
    setBusy(true);
    setMsg("");
    const result = await stripe.createPaymentMethod({
      type: "card",
      card: elements.getElement(CardElement)!,
    });
    if (result.error) {
      setMsg(result.error.message || "Card details are invalid.");
      setBusy(false);
      return;
    }
    const r = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, token: result.paymentMethod.id }),
    });
    const d = await r.json();
    if (r.ok) location.reload();
    else setMsg(d.errors?.[0]?.message || "Payment was not completed.");
    setBusy(false);
  }
  return (
    <div className="grid gap-4">
      <div className="rounded-xl border p-4">
        <CardElement options={{ hidePostalCode: true }} />
      </div>
      <button className="btn" disabled={!stripe || busy} onClick={pay}>
        {busy ? "Processingâ€¦" : "Pay securely"}
      </button>
      {msg && (
        <p role="alert" className="text-sm text-red-600">
          {msg}
        </p>
      )}
    </div>
  );
}
export default function StripeCheckout({
  orderId,
  publishableKey,
}: {
  orderId: string;
  publishableKey: string;
}) {
  const stripePromise = publishableKey ? stripeFor(publishableKey) : null;
  if (!stripePromise)
    return (
      <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
        Add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to the client environment to
        enable card checkout.
      </p>
    );
  return (
    <Elements stripe={stripePromise}>
      <Checkout orderId={orderId} />
    </Elements>
  );
}
