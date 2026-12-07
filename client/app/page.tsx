import Header from "@/components/header";
import { serverApi } from "@/lib/server-api";
export default async function Home() {
  const result = await serverApi("/api/tickets");
  const tickets = Array.isArray(result) ? result : [];
  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-6 pb-20">
        <section className="my-10 rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-700 px-8 py-14 text-white md:px-14">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[.2em] text-indigo-200">
            The night is yours
          </p>
          <h1 className="max-w-2xl text-4xl font-black md:text-6xl">
            Your next great night starts here.
          </h1>
          <p className="mt-5 max-w-xl text-indigo-100">
            Find tickets from fans. Reserve securely and check out before your
            hold expires.
          </p>
          <a
            className="mt-7 inline-flex rounded-xl bg-white px-5 py-3 font-semibold text-indigo-700"
            href="#tickets"
          >
            Explore tickets
          </a>
        </section>
        <div id="tickets" className="mb-5 flex items-end justify-between">
          <div>
            <p className="text-sm font-semibold text-indigo-600">FAN TO FAN</p>
            <h2 className="mt-1 text-3xl font-bold">Tickets up for grabs</h2>
          </div>
          <a
            href="/tickets/new"
            className="text-sm font-semibold text-indigo-700"
          >
            Sell a ticket →
          </a>
        </div>
        {tickets.length ? (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tickets.map((t: any) => (
              <a
                key={t._id || t.id}
                href={`/tickets/${t._id || t.id}`}
                className="card transition hover:-translate-y-1 hover:shadow-lg"
              >
                <div className="mb-6 flex h-32 items-center justify-center rounded-xl bg-indigo-50 text-5xl">
                  🎟️
                </div>
                <h3 className="text-lg font-bold">{t.title}</h3>
                <div className="mt-3 flex justify-between">
                  <span className="muted">Available now</span>
                  <strong>${Number(t.price).toFixed(2)}</strong>
                </div>
              </a>
            ))}
          </section>
        ) : (
          <div className="card py-12 text-center">
            <p className="text-lg font-semibold">No tickets listed yet</p>
            <p className="muted mt-2">Be the first to share a great event.</p>
          </div>
        )}
      </main>
    </>
  );
}
