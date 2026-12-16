import type { Request, Response, NextFunction } from "express";
import { redis } from "../config/redis.js";
import { readFileSync } from "node:fs";
import path from "node:path";

// Load the Lua script once, instead of reading it on every request
const RATE_LIMIT_SCRIPT = readFileSync(
  path.join(process.cwd(), "src", "scripts", "rateLimiter.lua"),
  "utf8",
);

const MAX_REQUESTS = 100;
const WINDOW_SIZE_SECONDS = 60;
const WINDOW_SIZE_MS = WINDOW_SIZE_SECONDS * 1000;
const TTL_SECONDS = WINDOW_SIZE_SECONDS * 2;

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

  // Identify both windows and the elapsed time in the current window
  const now = Date.now();
  const currentWindow = Math.floor(now / WINDOW_SIZE_MS);
  const previousWindow = currentWindow - 1;
  const elapsedTime = now % WINDOW_SIZE_MS;

  const currentKey = `rate-limit:${userId}:${currentWindow}`;
  const previousKey = `rate-limit:${userId}:${previousWindow}`;

  // Calculate how much of the previous window should still count
  const previousWindowWeight = (WINDOW_SIZE_MS - elapsedTime) / WINDOW_SIZE_MS;

  // Atomically check the rate limit and count only accepted requests
  const accepted = await redis.eval(RATE_LIMIT_SCRIPT, {
    keys: [previousKey, currentKey],
    arguments: [
      String(previousWindowWeight),
      String(MAX_REQUESTS),
      String(TTL_SECONDS),
    ],
  });

  // Reject requests that exceed the limit
  if (accepted === 0) {
    return res.status(429).send("Too many requests");
  }

  return next();
}
