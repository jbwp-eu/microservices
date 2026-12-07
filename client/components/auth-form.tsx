"use client";
import { useState } from "react";
export default function AuthForm({ mode }: { mode: "signin" | "signup" }) {
  const [msg, setMsg] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const r = await fetch(`/api/users/${mode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (r.ok) location.href = "/";
    else {
      const body = await r.json().catch(() => null);
      setMsg(
        body?.errors?.[0]?.message ||
          "Please check your details and try again.",
      );
    }
  }
  return (
    <form onSubmit={submit} className="card grid gap-4">
      <label className="grid gap-2 text-sm">
        Email
        <input
          className="field"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
      </label>
      <label className="grid gap-2 text-sm">
        Password
        <input
          className="field"
          name="password"
          type="password"
          minLength={4}
          maxLength={20}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          required
        />
      </label>
      <button className="btn">
        {mode === "signup" ? "Create account" : "Sign in"}
      </button>
      {msg && (
        <p role="alert" className="text-sm text-red-600">
          {msg}
        </p>
      )}
    </form>
  );
}
