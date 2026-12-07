import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import cookieSession from "cookie-session";
import { body, validationResult } from "express-validator";
import {
  errorHandler,
  NotAuthorizedError,
  NotFoundError,
  RequestValidationError,
  Subjects,
  type TicketSnapshot,
} from "@twoja-nazwa/common";
import jwt from "jsonwebtoken";
export const app = express();
app.set("trust proxy", true);
app.use(express.json());
app.use(
  cookieSession({
    signed: false,
    httpOnly: true,
    secure: process.env.NODE_ENV !== "test",
  }),
);
app.use((req: any, _res, next) => {
  try {
    const d = jwt.verify(req.session?.jwt, process.env.JWT_KEY!) as any;
    if (d?.id && d?.email) req.currentUser = { id: d.id, email: d.email };
  } catch {
    req.currentUser = undefined;
  }
  next();
});
export interface TicketDoc extends mongoose.Document {
  title: string;
  price: number;
  userId: string;
  version: number;
  orderId?: string;
}
export const Ticket = mongoose.model<TicketDoc>(
  "Ticket",
  new mongoose.Schema(
    {
      title: { type: String, required: true },
      price: { type: Number, required: true, min: 0.01 },
      userId: { type: String, required: true },
      version: { type: Number, required: true, default: 0 },
      orderId: { type: String },
    },
    { timestamps: true },
  ),
);
export type Publish = (subject: Subjects, data: unknown) => Promise<unknown>;
let publishEvent: Publish = async () => {};
export const setPublisher = (publisher: Publish) => {
  publishEvent = publisher;
};
const validate = (req: any, _res: any, next: any) => {
  const e = validationResult(req);
  if (!e.isEmpty())
    return next(
      new RequestValidationError(
        e
          .array()
          .map((x) => ({
            message: x.msg,
            field: x.type === "field" ? x.path : undefined,
          })),
      ),
    );
  next();
};
const snapshot = (t: TicketDoc): TicketSnapshot => ({
  id: t.id,
  title: t.title,
  price: t.price,
  userId: t.userId,
  version: t.version,
  ...(t.orderId ? { orderId: t.orderId } : {}),
});
app.get("/api/tickets", async (_req, res) =>
  res.send(
    await Ticket.find({
      $or: [{ orderId: { $exists: false } }, { orderId: null }],
    }),
  ),
);
app.get("/api/tickets/:id", async (req, res, next) => {
  const t = await Ticket.findById(req.params.id);
  if (!t) return next(new NotFoundError("Ticket not found"));
  res.send(t);
});
app.post(
  "/api/tickets",
  [
    body("title").trim().notEmpty().withMessage("Title is required"),
    body("price")
      .isFloat({ gt: 0 })
      .withMessage("Price must be greater than zero"),
  ],
  validate,
  async (req: any, res: any, next: any) => {
    if (!req.currentUser) return next(new NotAuthorizedError());
    const t = await Ticket.create({
      title: req.body.title,
      price: Number(req.body.price),
      userId: req.currentUser.id,
      version: 0,
    });
    await publishEvent(Subjects.TicketCreated, snapshot(t));
    res.status(201).send(t);
  },
);
app.put(
  "/api/tickets/:id",
  [
    body("title").trim().notEmpty().withMessage("Title is required"),
    body("price")
      .isFloat({ gt: 0 })
      .withMessage("Price must be greater than zero"),
  ],
  validate,
  async (req: any, res: any, next: any) => {
    if (!req.currentUser) return next(new NotAuthorizedError());
    const t = await Ticket.findById(req.params.id);
    if (!t) return next(new NotFoundError("Ticket not found"));
    if (t.userId !== req.currentUser.id) return next(new NotAuthorizedError());
    if (t.orderId)
      return next(
        Object.assign(new Error("Ticket is reserved"), { statusCode: 400 }),
      );
    t.title = req.body.title;
    t.price = Number(req.body.price);
    t.version += 1;
    await t.save();
    await publishEvent(Subjects.TicketUpdated, snapshot(t));
    res.send(t);
  },
);
export async function applyOrderCreated(data: {
  id: string;
  ticket: TicketSnapshot;
}) {
  const t = await Ticket.findById(data.ticket.id);
  if (!t || t.version > data.ticket.version) return;
  if (t.orderId && t.orderId !== data.id) return;
  t.orderId = data.id;
  t.version = Math.max(t.version, data.ticket.version) + 1;
  await t.save();
  await publishEvent(Subjects.TicketUpdated, snapshot(t));
}
export async function applyOrderCancelled(data: {
  id: string;
  ticket: TicketSnapshot;
}) {
  const t = await Ticket.findById(data.ticket.id);
  if (!t || t.orderId !== data.id) return;
  t.orderId = undefined;
  t.version += 1;
  await t.save();
  await publishEvent(Subjects.TicketUpdated, snapshot(t));
}
app.use(errorHandler);
if (process.env.NODE_ENV !== "test") {
  const start = async () => {
    await mongoose.connect(
      process.env.TICKETS_MONGO_URI ||
        process.env.MONGO_URI ||
        "mongodb://tickets-mongo:27017/tickets",
    );
    const { connect } = await import("@nats-io/transport-node");
    const { jetstream, jetstreamManager } = await import("@nats-io/jetstream");
    const nc = await connect({
      servers: process.env.NATS_URL || "nats://nats-srv:4222",
    });
    const js = jetstream(nc);
    const jsm = await jetstreamManager(nc);
    for (;;) {
      try {
        for (const [name, subject] of [
          ["TICKETS", "ticket.>"],
          ["ORDERS", "order.>"],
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
    for (const durable of [
      "tickets-order-created",
      "tickets-order-cancelled",
    ]) {
      const subj = durable.endsWith("created")
        ? "order.created"
        : "order.cancelled";
      try {
        await jsm.consumers.info("ORDERS", durable);
      } catch {
        await jsm.consumers.add("ORDERS", {
          durable_name: durable,
          ack_policy: "explicit",
          filter_subject: subj,
        });
      }
    }
    setPublisher((subject, data) =>
      js.publish(
        subject,
        new TextEncoder().encode(JSON.stringify({ subject, data, version: 1 })),
      ),
    );
    const port = Number(process.env.TICKETS_PORT || process.env.PORT) || 3000;
    app.listen(port, () => console.log(`tickets listening on :${port}`));
    for (const [durable, fn] of [
      ["tickets-order-created", applyOrderCreated],
      ["tickets-order-cancelled", applyOrderCancelled],
    ] as const) {
      void (async () => {
        const c = await js.consumers.get("ORDERS", durable);
        for await (const m of await c.consume()) {
          try {
            const e = JSON.parse(new TextDecoder().decode(m.data));
            await fn(e.data);
            m.ack();
          } catch (err) {
            console.error(err);
            m.nak();
          }
        }
      })();
    }
  };
  start();
}
export { snapshot };
