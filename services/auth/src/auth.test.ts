import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { app, User } from "./index.js";
let mongo: MongoMemoryServer;
beforeAll(async () => {
  process.env.JWT_KEY = "test-secret";
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterEach(async () => {
  await User.deleteMany({});
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
it("registers, signs in, returns current user, signs out and rejects bad credentials", async () => {
  const agent = request.agent(app);
  const signup = await agent
    .post("/api/users/signup")
    .send({ email: "a@example.com", password: "pass1" });
  expect(signup.status).toBe(201);
  expect(signup.headers["set-cookie"]).toBeDefined();
  expect(signup.body.password).toBeUndefined();
  expect(
    (await agent.get("/api/users/currentuser")).body.currentUser.email,
  ).toBe("a@example.com");
  expect((await agent.post("/api/users/signout")).status).toBe(200);
  expect(
    (await agent.get("/api/users/currentuser")).body.currentUser,
  ).toBeNull();
  expect(
    (
      await agent
        .post("/api/users/signin")
        .send({ email: "a@example.com", password: "pass1" })
    ).status,
  ).toBe(200);
  expect(
    (
      await request(app)
        .post("/api/users/signin")
        .send({ email: "a@example.com", password: "wrong" })
    ).status,
  ).toBe(400);
});
it("rejects invalid signup data and tolerates a malformed jwt", async () => {
  expect(
    (
      await request(app)
        .post("/api/users/signup")
        .send({ email: "bad", password: "x" })
    ).status,
  ).toBe(400);
  const res = await request(app)
    .get("/api/users/currentuser")
    .set("Cookie", "session=bad");
  expect(res.body.currentUser).toBeNull();
});
