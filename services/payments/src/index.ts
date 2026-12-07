import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import cookieSession from "cookie-session";
import jwt from "jsonwebtoken";
import Stripe from "stripe";
import { body, validationResult } from "express-validator";
import {
  errorHandler,
  NotAuthorizedError,
  NotFoundError,
  RequestValidationError,
  Subjects,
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
interface PaymentOrder extends mongoose.Document {
  orderId: string;
  userId: string;
  status: string;
  expiresAt: Date;
  ticket: {
    id: string;
    title: string;
    price: number;
    userId: string;
    version: number;
  };
}
export const OrderCopy = mongoose.model<PaymentOrder>(
  "PaymentOrder",
  new mongoose.Schema({
    orderId: { type: String, unique: true },
    userId: String,
    status: String,
    expiresAt: Date,
    ticket: {
      id: String,
      title: String,
      price: Number,
      userId: String,
      version: Number,
    },
  }),
);
export const Payment = mongoose.model(
  "Payment",
  new mongoose.Schema(
    {
      orderId: { type: String, unique: true },
      userId: String,
      stripeId: String,
      amount: Number,
    },
    { timestamps: true },
  ),
);
export async function applyOrderCreated(data: OrderSnapshot) {
  await OrderCopy.updateOne(
    { orderId: data.id },
    {
      $set: {
        userId: data.userId,
        status: data.status,
        expiresAt: data.expiresAt,
        ticket: data.ticket,
      },
    },
    { upsert: true },
  );
}
export async function applyOrderCancelled(data: { id: string }) {
  await OrderCopy.updateOne(
    { orderId: data.id },
    { $set: { status: "cancelled" } },
  );
}
export type Processor = (input: {
  amount: number;
  paymentMethod: string;
  orderId: string;
}) => Promise<{ id: string; status: string }>;
let processPayment: Processor = async ({ amount, paymentMethod, orderId }) => {
  const secret = process.env.STRIPE_SECRET;
  if (!secret)
    throw Object.assign(new Error("Payments are not configured"), {
      statusCode: 500,
    });
  const stripe = new Stripe(secret);
  const pi = await stripe.paymentIntents.create(
    {
      amount,
      currency: "usd",
      payment_method: paymentMethod,
      confirm: true,
      return_url:
        process.env.STRIPE_RETURN_URL || "http://localhost:3000/orders",
    },
    { idempotencyKey: `gittix-${orderId}` },
  );
  return { id: pi.id, status: pi.status };
};
export const setPaymentProcessor = (fn: Processor) => {
  processPayment = fn;
};
let publishEvent = async (_s: Subjects, _d: unknown) => {};
export const setPublisher = (fn: typeof publishEvent) => {
  publishEvent = fn;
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
app.post(
  "/api/payments",
  [
    body("token").notEmpty().withMessage("Payment method is required"),
    body("orderId").notEmpty().withMessage("Order id is required"),
  ],
  validate,
  async (req: any, res: any, next: any) => {
    if (!req.currentUser) return next(new NotAuthorizedError());
    const order = await OrderCopy.findOne({ orderId: req.body.orderId });
    if (!order) return next(new NotFoundError("Order not found"));
    if (order.userId !== req.currentUser.id)
      return next(new NotAuthorizedError());
    if (order.status === "cancelled" || order.expiresAt.getTime() <= Date.now())
      return next(
        Object.assign(new Error("Order is cancelled or expired"), {
          statusCode: 400,
        }),
      );
    if (
      order.status !== "created" &&
      order.status !== "awaiting:payment" &&
      order.status !== "completed"
    )
      return next(
        Object.assign(new Error("Order is not payable"), { statusCode: 400 }),
      );
    if (order.status === "completed")
      return next(
        Object.assign(new Error("Order is already paid"), { statusCode: 400 }),
      );
    try {
      const amount = Math.round(order.ticket.price * 100);
      const result = await processPayment({
        amount,
        paymentMethod: req.body.token,
        orderId: order.orderId,
      });
      if (result.status !== "succeeded")
        throw Object.assign(
          new Error("Payment requires additional confirmation"),
          { statusCode: 400 },
        );
      const payment = await Payment.findOneAndUpdate(
        { orderId: order.orderId },
        { $set: { userId: req.currentUser.id, stripeId: result.id, amount } },
        { upsert: true, new: true },
      );
      await publishEvent(Subjects.PaymentCreated, {
        id: payment.id,
        orderId: order.orderId,
        userId: req.currentUser.id,
        stripeId: result.id,
        amount,
      });
      res
        .status(201)
        .send({ id: payment.id, stripeId: result.id, status: result.status });
    } catch (e) {
      next(e);
    }
  },
);
app.use(errorHandler);
if (process.env.NODE_ENV !== "test") {
  const start = async () => {
    await mongoose.connect(
      process.env.PAYMENTS_MONGO_URI ||
        process.env.MONGO_URI ||
        "mongodb://payments-mongo:27017/payments",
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
          ["ORDERS", "order.>"],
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
    for (const [d, s] of [
      ["payments-order-created", "order.created"],
      ["payments-order-cancelled", "order.cancelled"],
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
    setPublisher(async (subject, data) => {
      await js.publish(
        subject,
        new TextEncoder().encode(JSON.stringify({ subject, data, version: 1 })),
      );
    });
    const port = Number(process.env.PAYMENTS_PORT || process.env.PORT) || 3000;
    app.listen(port, () => console.log(`payments listening on :${port}`));
    for (const [d, fn] of [
      ["payments-order-created", applyOrderCreated],
      ["payments-order-cancelled", applyOrderCancelled],
    ] as const) {
      void (async () => {
        const c = await js.consumers.get("ORDERS", d);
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
