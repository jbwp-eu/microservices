import "dotenv/config";
import express from "express";
import { Redis } from "ioredis";
import { Queue, Worker } from "bullmq";
import { connect } from "@nats-io/transport-node";
import { jetstream, jetstreamManager } from "@nats-io/jetstream";
import { Subjects } from "@twoja-nazwa/common";
const redisUrl = process.env.REDIS_URL || "redis://redis-srv:6379";
const redis = new Redis(redisUrl, { maxRetriesPerRequest: null });
const queue = new Queue("order-expiration", {
  connection: new Redis(redisUrl, { maxRetriesPerRequest: null }),
});
const nc = await connect({
  servers: process.env.NATS_URL || "nats://nats-srv:4222",
});
const js = jetstream(nc);
const jsm = await jetstreamManager(nc);
for (;;) {
  try {
    for (const [name, subject] of [
      ["ORDERS", "order.>"],
      ["EXPIRATION", "expiration.>"],
    ] as const) {
      try {
        await jsm.streams.info(name);
      } catch {
        await jsm.streams.add({
          name,
          subjects: [subject],
          storage: "file",
          retention: "limits",
        });
      }
    }
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 1000));
  }
}
for (const [d, s] of [
  ["expiration-order-created", "order.created"],
  ["expiration-order-cancelled", "order.cancelled"],
] as const) {
  try {
    await jsm.consumers.info("ORDERS", d);
  } catch {
    await jsm.consumers.add("ORDERS", {
      durable_name: d,
      ack_policy: "explicit",
      filter_subject: s,
    });
  }
}
new Worker(
  "order-expiration",
  async (job) => {
    await js.publish(
      Subjects.ExpirationComplete,
      new TextEncoder().encode(
        JSON.stringify({
          subject: Subjects.ExpirationComplete,
          data: { id: job.data.id },
          version: 1,
        }),
      ),
    );
  },
  { connection: new Redis(redisUrl, { maxRetriesPerRequest: null }) },
);
async function consume(durable: string, handler: (d: any) => Promise<void>) {
  const c = await js.consumers.get("ORDERS", durable);
  for await (const m of await c.consume()) {
    try {
      const e = JSON.parse(new TextDecoder().decode(m.data));
      await handler(e.data);
      m.ack();
    } catch (e) {
      console.error(e);
      m.nak();
    }
  }
}
void consume("expiration-order-created", async (o) => {
  const delay = Math.max(0, new Date(o.expiresAt).getTime() - Date.now());
  await queue.add(
    "expire",
    { id: o.id },
    { delay, jobId: o.id, removeOnComplete: true, removeOnFail: 1000 },
  );
});
void consume("expiration-order-cancelled", async (o) => {
  await queue.remove(o.id);
});
const health = express();
health.get("/health", (_req, res) => res.send({ ok: true }));
const port = Number(process.env.EXPIRATION_PORT || process.env.PORT) || 3000;
health.listen(port, () => console.log(`expiration worker healthy on :${port}`));
void redis.ping();
