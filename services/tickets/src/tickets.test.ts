import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import jwt from "jsonwebtoken";
import {
  app,
  Ticket,
  setPublisher,
  applyOrderCreated,
  applyOrderCancelled,
} from "./index.js";
let mongo: MongoMemoryServer;
const token = (id: string) =>
  Buffer.from(
    JSON.stringify({
      jwt: jwt.sign({ id, email: `${id}@a.test` }, "test-secret"),
    }),
  )
    .toString("base64")
    .replace(/=+$/, "");
beforeAll(async () => {
  process.env.JWT_KEY = "test-secret";
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterEach(async () => {
  await Ticket.deleteMany({});
  setPublisher(async () => {});
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
it("requires auth, validates price, creates and lists ticket, and permits owner edits only", async () => {
  expect(
    (await request(app).post("/api/tickets").send({ title: "Gig", price: 5 }))
      .status,
  ).toBe(401);
  const cookie = `session=${token("seller")}`;
  expect(
    (
      await request(app)
        .post("/api/tickets")
        .set("Cookie", cookie)
        .send({ title: "Gig", price: 0 })
    ).status,
  ).toBe(400);
  const r = await request(app)
    .post("/api/tickets")
    .set("Cookie", cookie)
    .send({ title: "Gig", price: 50 });
  expect(r.status).toBe(201);
  expect((await request(app).get("/api/tickets")).body).toHaveLength(1);
  expect(
    (await request(app).get(`/api/tickets/${r.body._id}`)).body.title,
  ).toBe("Gig");
  expect(
    (
      await request(app)
        .put(`/api/tickets/${r.body._id}`)
        .set("Cookie", `session=${token("other")}`)
        .send({ title: "New", price: 60 })
    ).status,
  ).toBe(401);
  expect(
    (
      await request(app)
        .put(`/api/tickets/${r.body._id}`)
        .set("Cookie", cookie)
        .send({ title: "New", price: 60 })
    ).body.version,
  ).toBe(1);
});
it("reserves and releases a ticket from order events and refuses edits while reserved", async () => {
  const t = await Ticket.create({
    title: "Gig",
    price: 20,
    userId: "seller",
    version: 0,
  });
  await applyOrderCreated({
    id: "order1",
    ticket: {
      id: t.id,
      title: t.title,
      price: t.price,
      userId: t.userId,
      version: t.version,
    },
  });
  expect((await Ticket.findById(t.id))?.orderId).toBe("order1");
  expect((await request(app).get("/api/tickets")).body).toHaveLength(0);
  expect(
    (
      await request(app)
        .put(`/api/tickets/${t.id}`)
        .set("Cookie", `session=${token("seller")}`)
        .send({ title: "x", price: 21 })
    ).status,
  ).toBe(400);
  await applyOrderCancelled({
    id: "order1",
    ticket: {
      id: t.id,
      title: t.title,
      price: t.price,
      userId: t.userId,
      version: t.version,
    },
  });
  expect((await Ticket.findById(t.id))?.orderId).toBeUndefined();
});
it("reserves a ticket edited after the order was placed and keeps the first order", async () => {
  const t = await Ticket.create({
    title: "Gig",
    price: 20,
    userId: "seller",
    version: 3,
  });
  const ticket = { id: t.id, title: "Old", price: 10, userId: "seller", version: 0 };
  await applyOrderCreated({ id: "order1", ticket });
  await applyOrderCreated({ id: "order2", ticket });
  const saved = await Ticket.findById(t.id);
  expect(saved?.orderId).toBe("order1");
  expect(saved?.version).toBe(4);
});
