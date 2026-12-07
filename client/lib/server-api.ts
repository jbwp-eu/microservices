import { headers } from "next/headers";
export async function serverApi(path: string) {
  const h = await headers();
  const host = h.get("host");
  const proto = h.get("x-forwarded-proto") || "http";
  let base: string;
  if (proto === "https" && host) base = `https://${host}`;
  else if (
    process.env.NODE_ENV === "development" &&
    !process.env.API_INTERNAL_URL
  ) {
    const port = path.startsWith("/api/users")
      ? "3001"
      : path.startsWith("/api/tickets")
        ? "3002"
        : path.startsWith("/api/orders")
          ? "3003"
          : "3004";
    base = `http://localhost:${port}`;
  } else
    base =
      process.env.API_INTERNAL_URL ||
      "http://ingress-nginx-controller.ingress-nginx.svc.cluster.local";
  const forwarded = new Headers();
  for (const [k, v] of h.entries()) {
    if (
      !["host", "connection", "content-length", "accept-encoding"].includes(
        k.toLowerCase(),
      )
    )
      forwarded.set(k, v);
  }
  if (base.startsWith("http://ingress-nginx-controller"))
    forwarded.set("host", process.env.INTERNAL_INGRESS_HOST || "ticketing.dev");
  try {
    const r = await fetch(`${base}${path}`, {
      headers: forwarded,
      cache: "no-store",
    });
    return await r.json();
  } catch {
    return null;
  }
}
