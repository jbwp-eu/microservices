import net from "node:net";
const endpoints = [
  ["Mongo auth", "127.0.0.1", 27017],
  ["Mongo tickets", "127.0.0.1", 27018],
  ["Mongo orders", "127.0.0.1", 27019],
  ["Mongo payments", "127.0.0.1", 27020],
  ["NATS", "127.0.0.1", 4222],
  ["Redis", "127.0.0.1", 6379],
] as const;
function ready(host: string, port: number) {
  return new Promise<boolean>((resolve) => {
    const s = net.createConnection({ host, port });
    const done = (ok: boolean) => {
      s.destroy();
      resolve(ok);
    };
    s.setTimeout(800, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}
const deadline = Date.now() + 90000;
const pending = new Set(endpoints.map((x) => x[0]));
while (pending.size && Date.now() < deadline) {
  for (const [name, host, port] of endpoints) {
    if (pending.has(name) && (await ready(host, port))) {
      pending.delete(name);
      console.log(`${name} ready`);
    }
  }
  if (pending.size) await new Promise((r) => setTimeout(r, 1000));
}
if (pending.size)
  throw new Error(
    `Infrastructure did not become ready: ${[...pending].join(", ")}`,
  );
