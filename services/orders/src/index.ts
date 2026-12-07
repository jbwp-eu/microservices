import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import cookieSession from "cookie-session";
import jwt from "jsonwebtoken";
import { body, validationResult } from "express-validator";
import {
  currentUser,
  errorHandler,
  NotAuthorizedError,
  NotFoundError,
  RequestValidationError,
  Subjects,
  type TicketSnapshot,
  type OrderSnapshot,
} from "@twoja-nazwa/common";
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
  } catch {}
  next();
});
interface OrderDoc extends mongoose.Document {
  userId: string;
  ticketId: string;
  ticket: TicketSnapshot;
  status: "created" | "cancelled" | "awaiting:payment" | "completed";
  expiresAt: Date;
  activeReservation: boolean;
}
export const TicketCopy = mongoose.model(
  "TicketCopy",
  new mongoose.Schema({
    id: { type: String, unique: true },
    title: String,
    price: Number,
    userId: String,
    version: Number,
    orderId: String,
  }),
);
const orderSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    ticketId: { type: String, required: true },
    ticket: {
      id: String,
      title: String,
      price: Number,
      userId: String,
      version: Number,
      orderId: String,
    },
    status: {
      type: String,
      enum: ["created", "cancelled", "awaiting:payment", "completed"],
      default: "created",
    },
    expiresAt: { type: Date, required: true },
    activeReservation: { type: Boolean, default: true },
  },
  { timestamps: true },
);
orderSchema.index(
  { ticketId: 1, activeReservation: 1 },
  { unique: true, partialFilterExpression: { activeReservation: true } },
);
export const Order = mongoose.model<OrderDoc>("Order", orderSchema);
export type Publish = (subject: Subjects, data: unknown) => Promise<unknown>;
let publishEvent: Publish = async () => {};
export const setPublisher = (p: Publish) => {
  publishEvent = p;
};
export async function applyTicketEvent(data: TicketSnapshot) {
  const old = await TicketCopy.findOne({ id: data.id });
  if (old && Number(old.version ?? 0) > data.version) return;
  await TicketCopy.updateOne({ id: data.id }, { $set: data }, { upsert: true });
}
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
app.post(
  "/api/orders",
  [body("ticketId").notEmpty().withMessage("Ticket id is required")],
  validate,
  async (req: any, res: any, next: any) => {
    if (!req.currentUser) return next(new NotAuthorizedError());
    const t = await TicketCopy.findOne({ id: req.body.ticketId });
    if (!t) return next(new NotFoundError("Ticket not found"));
    if (t.userId === req.currentUser.id)
      return next(
        Object.assign(new Error("You cannot reserve your own ticket"), {
          statusCode: 400,
        }),
      );
    const taken = await Order.exists({
      ticketId: t.id,
      status: { $in: ["created", "awaiting:payment", "completed"] },
    });
    if (t.orderId || taken)
      return next(
        Object.assign(new Error("Ticket already reserved"), {
          statusCode: 400,
        }),
      );
    const seconds = Math.max(
      1,
      Number(process.env.EXPIRATION_WINDOW_SECONDS) || 60,
    );
    const expiresAt = new Date(Date.now() + seconds * 1000);
    try {
      const order = await Order.create({
        userId: req.currentUser.id,
        ticketId: t.id,
        ticket: {
          id: t.id,
          title: t.title,
          price: t.price,
          userId: t.userId,
          version: t.version,
        },
        status: "created",
        expiresAt,
        activeReservation: true,
      });
      const event: OrderSnapshot = {
        id: order.id,
        userId: order.userId,
        status: order.status,
        expiresAt: order.expiresAt.toISOString(),
        ticket: order.ticket,
      };
      await publishEvent(Subjects.OrderCreated, event);
      res.status(201).send(order);
    } catch (e: any) {
      if (e.code === 11000)
        return next(
          Object.assign(new Error("Ticket already reserved"), {
            statusCode: 400,
          }),
        );
      next(e);
    }
  },
);
app.get("/api/orders", async (req: any, res: any, next: any) => {
  if (!req.currentUser) return next(new NotAuthorizedError());
  res.send(
    await Order.find({ userId: req.currentUser.id }).sort({ createdAt: -1 }),
  );
});
app.get("/api/orders/:id", async (req: any, res: any, next: any) => {
  if (!req.currentUser) return next(new NotAuthorizedError());
  const o = await Order.findById(req.params.id);
  if (!o) return next(new NotFoundError("Order not found"));
  if (o.userId !== req.currentUser.id) return next(new NotAuthorizedError());
  res.send(o);
});
app.delete("/api/orders/:id", async (req: any, res: any, next: any) => {
  if (!req.currentUser) return next(new NotAuthorizedError());
  const o = await Order.findById(req.params.id);
  if (!o) return next(new NotFoundError("Order not found"));
  if (o.userId !== req.currentUser.id) return next(new NotAuthorizedError());
  if (o.status === "created" || o.status === "awaiting:payment") {
    o.status = "cancelled";
    o.activeReservation = false;
    await o.save();
    await publishEvent(Subjects.OrderCancelled, {
      id: o.id,
      userId: o.userId,
      status: o.status,
      expiresAt: o.expiresAt.toISOString(),
      ticket: o.ticket,
    });
  }
  res.send(o);
});
export async function completeOrder(data: { orderId?: string; id?: string }) {
  const o = await Order.findById(data.orderId || data.id);
  if (!o || o.status === "cancelled") return;
  o.status = "completed";
  await o.save();
}
export async function cancelExpiredOrder(data: {
  orderId?: string;
  id?: string;
}) {
  const o = await Order.findById(data.orderId || data.id);
  if (!o || o.status !== "created" || o.expiresAt.getTime() > Date.now())
    return;
  o.status = "cancelled";
  o.activeReservation = false;
  await o.save();
  await publishEvent(Subjects.OrderCancelled, {
    id: o.id,
    userId: o.userId,
    status: o.status,
    expiresAt: o.expiresAt.toISOString(),
    ticket: o.ticket,
  });
}
app.use(errorHandler);
if (process.env.NODE_ENV !== "test") {
  const start = async () => {
    await mongoose.connect(
      process.env.ORDERS_MONGO_URI ||
        process.env.MONGO_URI ||
        "mongodb://orders-mongo:27017/orders",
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
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    const configs = [
      ["orders-ticket-created", "TICKETS", "ticket.created"],
      ["orders-ticket-updated", "TICKETS", "ticket.updated"],
      ["orders-payment-created", "PAYMENTS", "payment.created"],
      ["orders-expiration-complete", "EXPIRATION", "expiration.complete"],
    ];
    for (const [d, stream, subject] of configs) {
      try {
        await jsm.consumers.info(stream, d);
      } catch {
        await jsm.consumers.add(stream, {
          durable_name: d,
          ack_policy: "explicit",
          filter_subject: subject,
        });
      }
    }
    setPublisher((subject, data) =>
      js.publish(
        subject,
        new TextEncoder().encode(JSON.stringify({ subject, data, version: 1 })),
      ),
    );
    const port = Number(process.env.ORDERS_PORT || process.env.PORT) || 3000;
    app.listen(port, () => console.log(`orders listening on :${port}`));
    for (const [d, fn] of [
      ["orders-ticket-created", applyTicketEvent],
      ["orders-ticket-updated", applyTicketEvent],
      ["orders-payment-created", completeOrder],
      ["orders-expiration-complete", cancelExpiredOrder],
    ] as const) {
      void (async () => {
        const c = await js.consumers.get(
          d.startsWith("orders-ticket")
            ? "TICKETS"
            : d === "orders-payment-created"
              ? "PAYMENTS"
              : "EXPIRATION",
          d,
        );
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
export type { OrderSnapshot };
