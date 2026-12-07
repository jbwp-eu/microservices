import Header from "@/components/header";
import { serverApi } from "@/lib/server-api";
export default async function Page() {
  const result = await serverApi("/api/orders");
  const orders = Array.isArray(result) ? result : [];
  return (
    <>
      <Header />
      <main className="mx-auto max-w-4xl px-6 py-10">
        <h1 className="text-3xl font-bold">My orders</h1>
        <p className="muted mb-7 mt-2">Your reservations and purchases.</p>
        {orders.length ? (
          <div className="grid gap-4">
            {orders.map((o: any) => (
              <a
                className="card flex items-center justify-between"
                href={`/orders/${o._id || o.id}`}
                key={o._id || o.id}
              >
                <div>
                  <h2 className="font-bold">{o.ticket?.title}</h2>
                  <p className="muted mt-1">
                    {new Date(o.createdAt || o.expiresAt).toLocaleString()}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold">
                    ${Number(o.ticket?.price || 0).toFixed(2)}
                  </p>
                  <p className="mt-1 text-sm capitalize text-indigo-600">
                    {o.status}
                  </p>
                </div>
              </a>
            ))}
          </div>
        ) : (
          <div className="card py-14 text-center">
            <p className="font-semibold">No orders yet</p>
            <a className="mt-3 inline-block text-indigo-700" href="/">
              Find a ticket →
            </a>
          </div>
        )}
      </main>
    </>
  );
}
