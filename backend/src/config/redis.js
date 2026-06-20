/**
 * redis.js — ioredis client singleton
 */
"use strict";

const Redis = require("ioredis");

let client;

function getRedisClient() {
  if (client) return client;

  client = new Redis({
    host:     process.env.REDIS_HOST     || "localhost",
    port:     parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    retryStrategy: (times) => {
      if (times > 5) {
        console.error("[Redis] Max retry attempts reached. Giving up.");
        return null;
      }
      return Math.min(times * 200, 2000);
    },
    lazyConnect: false,
  });

  client.on("connect",   () => console.log("[Redis] Connected"));
  client.on("ready",     () => console.log("[Redis] Ready"));
  client.on("error",     (err) => console.error("[Redis] Error:", err.message));
  client.on("close",     () => console.warn("[Redis] Connection closed"));
  client.on("reconnecting", () => console.warn("[Redis] Reconnecting..."));

  return client;
}

module.exports = { getRedisClient };
