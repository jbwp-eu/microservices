import "dotenv/config";
import { connect } from "@nats-io/transport-node";
import { jetstreamManager } from "@nats-io/jetstream";
const nc = await connect({
  servers: process.env.NATS_URL || "nats://nats-srv:4222",
  timeout: 5000,
});
const jsm = await jetstreamManager(nc);
for (const [name, subject] of [
  ["TICKETS", "ticket.>"],
  ["ORDERS", "order.>"],
  ["EXPIRATION", "expiration.>"],
  ["PAYMENTS", "payment.>"],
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
await nc.close();
