import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import jwt from "jsonwebtoken";
import {
  app,
  Order,
  TicketCopy,
  setPublisher,
  applyTicketEvent,
  completeOrder,
  cancelExpiredOrder,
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
  process.env.EXPIRATION_WINDOW_SECONDS = "30";
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterEach(async () => {
  await Order.deleteMany({});
  await TicketCopy.deleteMany({});
  setPublisher(async () => {});
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
it("reserves a ticket once and limits order visibility to its owner", async () => {
  await applyTicketEvent({
    id: "ticket1",
    title: "Gig",
    price: 40,
    userId: "seller",
    version: 1,
  });
  expect(
    (
      await request(app)
        .post("/api/orders")
        .set("Cookie", cookie("seller"))
        .send({ ticketId: "ticket1" })
    ).status,
  ).toBe(400);
  const r = await request(app)
    .post("/api/orders")
    .set("Cookie", cookie("buyer"))
    .send({ ticketId: "ticket1" });
  expect(r.status).toBe(201);
  expect(
    (
      await request(app)
        .post("/api/orders")
        .set("Cookie", cookie("buyer2"))
        .send({ ticketId: "ticket1" })
    ).status,
  ).toBe(400);
  expect(
    (await request(app).get("/api/orders").set("Cookie", cookie("buyer2")))
      .body,
  ).toHaveLength(0);
  expect(
    (
      await request(app)
        .get(`/api/orders/${r.body._id}`)
        .set("Cookie", cookie("buyer2"))
    ).status,
  ).toBe(401);
});
it("publishes cancellation and consumes payment and expiration events", async () => {
  const events: any[] = [];
  setPublisher(async (s, d) => {
    events.push([s, d]);
  });
  const t = {
    id: "ticket1",
    title: "Gig",
    price: 40,
    userId: "seller",
    version: 1,
  };
  const o = await Order.create({
    userId: "buyer",
    ticketId: t.id,
    ticket: t,
    status: "created",
    expiresAt: new Date(Date.now() - 1000),
    activeReservation: true,
  });
  await cancelExpiredOrder({ id: o.id });
  expect((await Order.findById(o.id))?.status).toBe("cancelled");
  expect(events.length).toBe(1);
  const o2 = await Order.create({
    userId: "buyer",
    ticketId: "ticket2",
    ticket: t,
    status: "created",
    expiresAt: new Date(Date.now() + 60000),
    activeReservation: true,
  });
  await completeOrder({ id: o2.id });
  expect((await Order.findById(o2.id))?.status).toBe("completed");
});

it("refuses a ticket that was already bought even if the ticket copy has no order", async () => {
  await applyTicketEvent({
    id: "ticket4",
    title: "Match",
    price: 10,
    userId: "seller",
    version: 0,
  });
  const first = await request(app)
    .post("/api/orders")
    .set("Cookie", cookie("buyer"))
    .send({ ticketId: "ticket4" });
  expect(first.status).toBe(201);
  await completeOrder({ id: first.body._id });
  for (const buyer of ["buyer", "buyer2"]) {
    const again = await request(app)
      .post("/api/orders")
      .set("Cookie", cookie(buyer))
      .send({ ticketId: "ticket4" });
    expect(again.status).toBe(400);
  }
});

it("allows the owner to cancel and publishes order.cancelled", async () => {
  const events: any[] = [];
  setPublisher(async (s, d) => {
    events.push([s, d]);
  });
  const t = {
    id: "ticket3",
    title: "Play",
    price: 30,
    userId: "seller",
    version: 1,
  };
  const o = await Order.create({
    userId: "buyer",
    ticketId: t.id,
    ticket: t,
    status: "created",
    expiresAt: new Date(Date.now() + 60000),
    activeReservation: true,
  });
  const r = await request(app)
    .delete(`/api/orders/${o.id}`)
    .set("Cookie", cookie("buyer"));
  expect(r.status).toBe(200);
  expect(r.body.status).toBe("cancelled");
  expect(events[0][0]).toBe("order.cancelled");
});
