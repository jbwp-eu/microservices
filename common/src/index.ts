import type { Request, Response, NextFunction } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { validationResult } from "express-validator";

type ApiErrorItem = { message: string; field?: string };
export class RequestValidationError extends Error {
  readonly statusCode = 400;
  constructor(public readonly errors: ApiErrorItem[]) {
    super("Invalid request");
  }
}
export class BadRequestError extends Error {
  readonly statusCode = 400;
}
export class NotAuthorizedError extends Error {
  readonly statusCode = 401;
}
export class NotFoundError extends Error {
  readonly statusCode = 404;
}
export class DatabaseConnectionError extends Error {
  readonly statusCode = 500;
}
declare global {
  namespace Express {
    interface Request {
      currentUser?: { id: string; email: string };
    }
  }
}
export const currentUser = (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const token = (req as any).session?.jwt;
    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_KEY!) as JwtPayload;
      if (typeof decoded.id === "string" && typeof decoded.email === "string")
        req.currentUser = { id: decoded.id, email: decoded.email };
    }
  } catch {
    req.currentUser = undefined;
  }
  next();
};
export const requireAuth = (
  req: Request,
  _res: Response,
  next: NextFunction,
) => (req.currentUser ? next() : next(new NotAuthorizedError()));
export const validateRequest = (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  const result = validationResult(req);
  if (!result.isEmpty())
    return next(
      new RequestValidationError(
        result.array().map((e) => ({
          message: e.msg,
          field: e.type === "field" ? e.path : undefined,
        })),
      ),
    );
  next();
};
export const errorHandler = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction,
) => {
  const status = Number(err.statusCode) || 500;
  const errors: ApiErrorItem[] = Array.isArray(err.errors)
    ? err.errors
    : [
        {
          message:
            status === 500
              ? "Something went wrong"
              : err.message || "Request failed",
        },
      ];
  res.status(status).json({ errors });
};
export enum Subjects {
  TicketCreated = "ticket.created",
  TicketUpdated = "ticket.updated",
  OrderCreated = "order.created",
  OrderCancelled = "order.cancelled",
  ExpirationComplete = "expiration.complete",
  PaymentCreated = "payment.created",
}
export type TicketSnapshot = {
  id: string;
  title: string;
  price: number;
  userId: string;
  version: number;
  orderId?: string;
};
export type OrderSnapshot = {
  id: string;
  userId: string;
  status: "created" | "cancelled" | "awaiting:payment" | "completed";
  expiresAt: string;
  ticket: TicketSnapshot;
};
export type EventEnvelope<T = unknown> = {
  subject: Subjects;
  data: T;
  version: number;
};
export class JetStreamPublisher<T> {
  constructor(
    private readonly js: any,
    private readonly subject: Subjects,
  ) {}
  publish(data: T) {
    return this.js.publish(
      this.subject,
      new TextEncoder().encode(
        JSON.stringify({ subject: this.subject, data, version: 1 }),
      ),
    );
  }
}
export abstract class JetStreamListener<T> {
  protected constructor(
    private readonly js: any,
    private readonly stream: string,
    private readonly durable: string,
  ) {}
  protected abstract onMessage(event: EventEnvelope<T>): Promise<void>;
  async listen() {
    const consumer = await this.js.consumers.get(this.stream, this.durable);
    for await (const msg of await consumer.consume()) {
      try {
        await this.onMessage(JSON.parse(new TextDecoder().decode(msg.data)));
        msg.ack();
      } catch (err) {
        console.error(`Listener ${this.durable} failed`, err);
        msg.nak();
      }
    }
  }
}
