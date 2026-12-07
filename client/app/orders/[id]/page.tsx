"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Header from "@/components/header";
import StripeCheckout from "@/components/stripe-checkout";
export default function Page() {
  const { id } = useParams<{ id: string }>();
  const [o, setO] = useState<any>();
  const [pk, setPk] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    fetch(`/api/orders/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setO);
    fetch("/api/config")
      .then((r) => r.json())
      .then((x) => setPk(x.stripePublishableKey || ""));
  }, [id]);
  useEffect(() => {
    if (!o?.expiresAt) return;
    const tick = () =>
      setSeconds(
        Math.max(
          0,
          Math.ceil((new Date(o.expiresAt).getTime() - Date.now()) / 1000),
        ),
      );
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [o?.expiresAt]);
  async function cancel() {
    const r = await fetch(`/api/orders/${id}`, { method: "DELETE" });
    if (r.ok) setO(await r.json());
    else setMsg("Could not cancel this order.");
  }
  if (!o)
    return (
      <>
        <Header />
        <main className="mx-auto max-w-3xl px-6 py-12">Loading order…</main>
      </>
    );
  const canPay = o.status === "created" && seconds > 0;
  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl px-6 py-10">
        <a className="text-sm text-indigo-700" href="/orders">
          ← My orders
        </a>
        <section className="card mt-5">
          <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">
            ORDER {String(o._id || o.id).slice(-8)}
          </p>
          <h1 className="mt-2 text-3xl font-bold">{o.ticket?.title}</h1>
          <div className="my-6 flex justify-between border-y py-5">
            <span className="muted">Total</span>
            <strong className="text-2xl">
              ${Number(o.ticket?.price || 0).toFixed(2)}
            </strong>
          </div>
          {o.status === "created" && (
            <div className="mb-6 rounded-xl bg-amber-50 p-4 text-amber-900">
              {seconds > 0 ? (
                <>
                  Reservation expires in{" "}
                  <strong>
                    {Math.floor(seconds / 60)}:
                    {String(seconds % 60).padStart(2, "0")}
                  </strong>
                </>
              ) : (
                <>Reservation expired. This order will be cancelled shortly.</>
              )}
            </div>
          )}
          {canPay && (
            <>
              <h2 className="mb-4 text-lg font-bold">Pay by card</h2>
              <StripeCheckout orderId={o._id || o.id} publishableKey={pk} />
            </>
          )}
          {o.status === "created" && (
            <button
              className="mt-5 text-sm font-semibold text-slate-600"
              onClick={cancel}
            >
              Cancel reservation
            </button>
          )}
          {o.status !== "created" && (
            <p className="rounded-xl bg-slate-100 p-4 font-semibold capitalize">
              Order status: {o.status}
            </p>
          )}
          {msg && <p className="mt-3 text-red-600">{msg}</p>}
        </section>
      </main>
    </>
  );
}
