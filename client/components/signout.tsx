"use client";
export default function Signout() {
  return (
    <button
      className="text-sm text-slate-600"
      onClick={async () => {
        await fetch("/api/users/signout", { method: "POST" });
        location.href = "/";
      }}
    >
      Sign out
    </button>
  );
}
