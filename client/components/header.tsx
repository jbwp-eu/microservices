"use client";
import { useEffect, useState } from "react";
type User = { id: string; email: string };
export default function Header() {
  const [u, setU] = useState<User | null>(null);
  useEffect(() => {
    fetch("/api/users/currentuser")
      .then((r) => r.json())
      .then((x) => setU(x.currentUser))
      .catch(() => setU(null));
  }, []);
  async function signout() {
    await fetch("/api/users/signout", { method: "POST" });
    location.href = "/";
  }
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
      <a href="/" className="text-2xl font-black tracking-tight">
        Git<span className="text-indigo-600">Tix</span>
      </a>
      <nav className="flex items-center gap-5 text-sm font-medium">
        <a href="/">Explore</a>
        {u ? (
          <>
            <a href="/tickets/new">Sell tickets</a>
            <a href="/orders">My orders</a>
            <button onClick={signout} className="text-slate-600">
              Sign out ({u.email})
            </button>
          </>
        ) : (
          <>
            <a href="/signin">Sign in</a>
            <a
              href="/signup"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-white"
            >
              Sign up
            </a>
          </>
        )}
      </nav>
    </header>
  );
}
