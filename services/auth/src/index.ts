import "dotenv/config";
import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import mongoose from "mongoose";
import cookieSession from "cookie-session";
import { body, validationResult } from "express-validator";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import {
  currentUser,
  errorHandler,
  RequestValidationError,
} from "@twoja-nazwa/common";
export const app = express();
app.set("trust proxy", true);
app.use(express.json());
app.use(
  cookieSession({
    signed: false,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  }),
);
app.use(currentUser);
export const User = mongoose.model(
  "User",
  new mongoose.Schema(
    {
      email: { type: String, required: true, unique: true },
      password: { type: String, required: true },
    },
    {
      toJSON: {
        transform(_d, r) {
          const safe: any = r;
          delete safe.password;
          return safe;
        },
      },
    },
  ),
);
function validation(req: any, res: any, next: any) {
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
}
app.post(
  "/api/users/signup",
  [
    body("email").isEmail().withMessage("Email must be valid"),
    body("password")
      .trim()
      .isLength({ min: 4, max: 20 })
      .withMessage("Password must be between 4 and 20 characters"),
  ],
  validation,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (await User.findOne({ email: req.body.email }))
        throw Object.assign(new Error("Email in use"), { statusCode: 400 });
      const password = await bcrypt.hash(req.body.password, 10);
      const user = await User.create({ email: req.body.email, password });
      req.session = {
        jwt: jwt.sign({ id: user.id, email: user.email }, process.env.JWT_KEY!),
      };
      res.status(201).send({ id: user.id, email: user.email });
    } catch (e) {
      next(e);
    }
  },
);
app.post(
  "/api/users/signin",
  [
    body("email").isEmail().withMessage("Email must be valid"),
    body("password").notEmpty().withMessage("Password is required"),
  ],
  validation,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await User.findOne({ email: req.body.email });
      if (!user || !(await bcrypt.compare(req.body.password, user.password)))
        throw Object.assign(new Error("Invalid credentials"), {
          statusCode: 400,
        });
      req.session = {
        jwt: jwt.sign({ id: user.id, email: user.email }, process.env.JWT_KEY!),
      };
      res.send({ id: user.id, email: user.email });
    } catch (e) {
      next(e);
    }
  },
);
app.post("/api/users/signout", (req, res) => {
  req.session = null;
  res.send({});
});
app.get("/api/users/currentuser", (req, res) =>
  res.send({ currentUser: req.currentUser || null }),
);
app.use(errorHandler);
if (process.env.NODE_ENV !== "test") {
  const start = async () => {
    if (!process.env.JWT_KEY) throw Error("JWT_KEY is required");
    await mongoose.connect(
      process.env.AUTH_MONGO_URI ||
        process.env.MONGO_URI ||
        "mongodb://auth-mongo:27017/auth",
    );
    const port = Number(process.env.AUTH_PORT || process.env.PORT) || 3000;
    app.listen(port, () => console.log(`auth listening on :${port}`));
  };
  start();
}
