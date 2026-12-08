import type { Request, Response, NextFunction } from "express";
import { redis } from "../config/redis.js";
import { readFileSync } from "node:fs";
import path from "node:path";

const RATE_LIMIT_SCRIPT = readFileSync(
  path.join(process.cwd(), "src", "scripts", "rateLimiter.lua"),
  "utf8",
);

const MAX_REQUESTS = 100;
const WINDOW_SIZE_SECONDS = 60; // 60 seconds

export async function rateLimiter(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const userId = req.header("x-user-id");

  // if there is no user in the headers
  if (!userId) {
    return res.status(400).send("User ID is required");
  }

  const key = `rate-limit:${userId}`;

  // Execute INCR and EXPIRE atomically using Lua
  const count = (await redis.eval(RATE_LIMIT_SCRIPT, {
    keys: [key],
    arguments: [String(WINDOW_SIZE_SECONDS)],
  })) as number;

  // Reject requests that exceed the limit
  if (count > MAX_REQUESTS) {
    const retryAfterSeconds = await redis.ttl(key);
    return res
      .status(429)
      .set("Retry-After", String(retryAfterSeconds))
      .send("Too many requests");
  }
  return next();
}
