"use client";
import { useEffect, useState } from "react";
import Header from "@/components/header";
import TicketForm from "@/components/ticket-form";
import { useParams } from "next/navigation";
export default function Page() {
  const { id } = useParams<{ id: string }>();
  const [t, setT] = useState<any>();
  const [u, setU] = useState<any>();
  const [msg, setMsg] = useState("");
  useEffect(() => {
    fetch(`/api/tickets/${id}`)
      .then((r) => r.json())
      .then(setT);
    fetch("/api/users/currentuser")
      .then((r) => r.json())
      .then((x) => setU(x.currentUser));
  }, [id]);
  async function reserve() {
    const r = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticketId: id }),
    });
    const d = await r.json();
    if (r.ok) location.href = `/orders/${d._id || d.id}`;
    else setMsg(d.errors?.[0]?.message || "Could not reserve ticket.");
  }
  if (!t)
    return (
      <>
        <Header />
        <main className="mx-auto max-w-3xl px-6 py-12">Loading ticket…</main>
      </>
    );
  const owner = u?.id === t.userId;
  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl px-6 py-10">
        <a className="text-sm text-indigo-700" href="/">
          ← All tickets
        </a>
        <section className="card mt-5">
          <div className="mb-8 flex h-48 items-center justify-center rounded-2xl bg-indigo-50 text-7xl">
            🎟️
          </div>
          {owner && !t.orderId ? (
            <>
              <h1 className="mb-4 text-3xl font-bold">Edit your listing</h1>
              <TicketForm ticket={t} />
            </>
          ) : (
            <>
              <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">
                EVENT TICKET
              </p>
              <h1 className="mt-2 text-3xl font-bold">{t.title}</h1>
              <p className="muted mt-2">
                Listed by a fan · Secure timed reservation
              </p>
              <div className="my-7 flex items-center justify-between border-y py-5">
                <span className="muted">Ticket price</span>
                <strong className="text-3xl">
                  ${Number(t.price).toFixed(2)}
                </strong>
              </div>
              {t.orderId ? (
                <p className="rounded-lg bg-amber-50 p-4 text-amber-800">
                  This ticket is currently reserved.
                </p>
              ) : (
                <button
                  className="btn"
                  onClick={reserve}
                  disabled={!u || owner}
                >
                  {owner
                    ? "Your listing"
                    : u
                      ? "Reserve and continue"
                      : "Sign in to reserve"}
                </button>
              )}
              {!u && (
                <a className="ml-4 text-sm text-indigo-700" href="/signin">
                  Sign in
                </a>
              )}
            </>
          )}
          {msg && <p className="mt-4 text-sm text-red-600">{msg}</p>}
        </section>
      </main>
    </>
  );
}
