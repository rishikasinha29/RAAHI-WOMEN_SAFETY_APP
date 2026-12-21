import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  requestId,
  createRateLimiter,
  notFoundHandler,
  errorHandler,
} from "../server/middleware.js";

async function createTestServer(configure) {
  const app = express();
  app.use(requestId);
  configure(app);
  app.use(notFoundHandler);
  app.use(errorHandler);

  const server = app.listen(0, "127.0.0.1");

  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      }),
  };
}

test("request ID middleware adds a valid unique response header", async () => {
  const app = await createTestServer((server) => {
    server.get("/test", (req, res) => {
      res.json({ requestId: req.requestId });
    });
  });

  try {
    const first = await fetch(`${app.baseUrl}/test`);
    const second = await fetch(`${app.baseUrl}/test`);

    const firstBody = await first.json();
    const secondBody = await second.json();

    const firstId = first.headers.get("x-request-id");
    const secondId = second.headers.get("x-request-id");

    assert.match(firstId, /^[0-9a-f-]{36}$/i);
    assert.equal(firstBody.requestId, firstId);
    assert.notEqual(firstId, secondId);
  } finally {
    await app.close();
  }
});

test("unknown endpoint returns structured 404 response", async () => {
  const app = await createTestServer(() => {});

  try {
    const response = await fetch(`${app.baseUrl}/missing`);
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.equal(body.error, "Endpoint not found.");
    assert.equal(body.requestId, response.headers.get("x-request-id"));
  } finally {
    await app.close();
  }
});

test("internal errors return a safe response without exposing details", async () => {
  const app = await createTestServer((server) => {
    server.get("/failure", (req, res, next) => {
      const error = new Error("Sensitive database connection detail");
      error.status = 500;
      next(error);
    });
  });

  try {
    const response = await fetch(`${app.baseUrl}/failure`);
    const body = await response.json();

    assert.equal(response.status, 500);
    assert.equal(body.error, "Internal server error.");
    assert.equal(body.requestId, response.headers.get("x-request-id"));
    assert.equal(JSON.stringify(body).includes("Sensitive database"), false);
  } finally {
    await app.close();
  }
});

test("known client errors preserve their safe status and message", async () => {
  const app = await createTestServer((server) => {
    server.get("/bad-request", (req, res, next) => {
      const error = new Error("Invalid request.");
      error.status = 400;
      next(error);
    });
  });

  try {
    const response = await fetch(`${app.baseUrl}/bad-request`);
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.error, "Invalid request.");
    assert.ok(body.requestId);
  } finally {
    await app.close();
  }
});

test("rate limiter rejects requests after its configured limit", async () => {
  const app = await createTestServer((server) => {
    server.use(createRateLimiter({
      windowMs: 60000,
      max: 2,
    }));

    server.get("/limited", (req, res) => {
      res.json({ status: "ok" });
    });
  });

  try {
    const first = await fetch(`${app.baseUrl}/limited`);
    const second = await fetch(`${app.baseUrl}/limited`);
    const third = await fetch(`${app.baseUrl}/limited`);
    const body = await third.json();

    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(third.status, 429);
    assert.equal(body.error, "Too many requests. Please try again later.");
  } finally {
    await app.close();
  }
});
