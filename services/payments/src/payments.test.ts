import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import jwt from "jsonwebtoken";
import {
  app,
  OrderCopy,
  Payment,
  applyOrderCreated,
  applyOrderCancelled,
  setPaymentProcessor,
  setPublisher,
} from "./index.js";
let mongo: MongoMemoryServer;
const cookie = (id: string) =>
  `session=${Buffer.from(
    JSON.stringify({
      jwt: jwt.sign({ id, email: id + "@x.test" }, "test-secret"),
    }),
  )
    .toString("base64")
    .replace(/=+$/, "")}`;
beforeAll(async () => {
  process.env.JWT_KEY = "test-secret";
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterEach(async () => {
  await OrderCopy.deleteMany({});
  await Payment.deleteMany({});
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
it("processes a Stripe payment for an order owner and publishes payment.created", async () => {
  await applyOrderCreated({
    id: "o1",
    userId: "buyer",
    status: "created",
    expiresAt: new Date(Date.now() + 30000).toISOString(),
    ticket: {
      id: "t1",
      title: "Gig",
      price: 25.5,
      userId: "seller",
      version: 1,
    },
  });
  let published = false;
  setPublisher(async (s) => {
    published = s === "payment.created";
  });
  setPaymentProcessor(async ({ amount, paymentMethod }) => {
    expect(amount).toBe(2550);
    expect(paymentMethod).toBe("pm_card_visa");
    return { id: "pi_test", status: "succeeded" };
  });
  const r = await request(app)
    .post("/api/payments")
    .set("Cookie", cookie("buyer"))
    .send({ orderId: "o1", token: "pm_card_visa" });
  expect(r.status).toBe(201);
  expect(published).toBe(true);
  expect((await Payment.findOne({ orderId: "o1" }))?.stripeId).toBe("pi_test");
});
it("rejects cancelled orders and orders belonging to another user", async () => {
  const e = {
    id: "o1",
    userId: "buyer",
    status: "created" as const,
    expiresAt: new Date(Date.now() + 30000).toISOString(),
    ticket: { id: "t1", title: "Gig", price: 25, userId: "seller", version: 1 },
  };
  await applyOrderCreated(e);
  expect(
    (
      await request(app)
        .post("/api/payments")
        .set("Cookie", cookie("stranger"))
        .send({ orderId: "o1", token: "pm" })
    ).status,
  ).toBe(401);
  await applyOrderCancelled({ id: "o1" });
  expect(
    (
      await request(app)
        .post("/api/payments")
        .set("Cookie", cookie("buyer"))
        .send({ orderId: "o1", token: "pm" })
    ).status,
  ).toBe(400);
});
