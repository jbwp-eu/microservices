"use client";
import { useState } from "react";
export default function TicketForm({ ticket }: { ticket?: any }) {
  const [msg, setMsg] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const r = await fetch(
      ticket ? `/api/tickets/${ticket._id || ticket.id}` : "/api/tickets",
      {
        method: ticket ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    );
    if (r.ok)
      location.href = ticket ? `/tickets/${ticket._id || ticket.id}` : "/";
    else setMsg("Sign in and provide a title and positive price.");
  }
  return (
    <form onSubmit={submit} className="card grid gap-4">
      <label className="grid gap-2 text-sm">
        Event title
        <input
          name="title"
          className="field"
          defaultValue={ticket?.title}
          placeholder="Concert, match or show"
          required
        />
      </label>
      <label className="grid gap-2 text-sm">
        Price (USD)
        <input
          name="price"
          className="field"
          type="number"
          min="0.01"
          step="0.01"
          defaultValue={ticket?.price}
          required
        />
      </label>
      <button className="btn">{ticket ? "Save changes" : "List ticket"}</button>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
    </form>
  );
}
