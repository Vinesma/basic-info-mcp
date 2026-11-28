import { test } from "node:test";
import assert from "node:assert/strict";

import { notify } from "../src/tools/notify.js";
import { tools } from "../src/tools/index.js";

test("returns the notification id on success", async () => {
  const fetched = globalThis.fetch;
  globalThis.fetch = async () =>
    ({
      ok: true,
      status: 201,
      text: async () => JSON.stringify({ id: 42, date: "2026-01-01T00:00:00Z" }),
    }) as Response;
  try {
    const out = await notify("https://gotify.example/", "token", {
      message: "done",
    });
    assert.equal(out, "Notification sent (id: 42).");
  } finally {
    globalThis.fetch = fetched;
  }
});

test("sends the app token in the X-Gotify-Key header and a JSON body", async () => {
  const fetched = globalThis.fetch;
  let init: any;
  let capturedUrl = "";
  globalThis.fetch = async (input: any, options: any) => {
    capturedUrl = String(input);
    init = options;
    return {
      ok: true,
      status: 201,
      text: async () => JSON.stringify({ id: 1 }),
    } as Response;
  };
  try {
    await notify("https://gotify.example/", "secret-token", {
      message: "task complete",
      title: "Build finished",
      priority: 5,
    });
    assert.equal(capturedUrl, "https://gotify.example/message");
    assert.equal(init.headers["X-Gotify-Key"], "secret-token");
    assert.equal(init.headers["Content-Type"], "application/json");
    const body = JSON.parse(init.body);
    assert.equal(body.message, "task complete");
    assert.equal(body.title, "Build finished");
    assert.equal(body.priority, 5);
  } finally {
    globalThis.fetch = fetched;
  }
});

test("omits priority when not supplied and defaults the title", async () => {
  const fetched = globalThis.fetch;
  let body: Record<string, unknown> = {};
  globalThis.fetch = async (_input: any, options: any) => {
    body = JSON.parse(options.body);
    return { ok: true, status: 201, text: async () => JSON.stringify({ id: 2 }) } as Response;
  };
  try {
    await notify("https://gotify.example/", "token", { message: "hi" });
    assert.equal(body?.title, "basic-info-mcp");
    assert.equal("priority" in body!, false);
    assert.equal("extras" in body!, false);
  } finally {
    globalThis.fetch = fetched;
  }
});

test("adds the client::display markdown extra when requested", async () => {
  const fetched = globalThis.fetch;
  let body: Record<string, unknown> = {};
  globalThis.fetch = async (_input: any, options: any) => {
    body = JSON.parse(options.body);
    return { ok: true, status: 201, text: async () => JSON.stringify({ id: 3 }) } as Response;
  };
  try {
    await notify("https://gotify.example/", "token", {
      message: "# Heading",
      markdown: true,
    });
    assert.equal((body?.extras as any)["client::display"].contentType, "text/markdown");
  } finally {
    globalThis.fetch = fetched;
  }
});

test("throws on a non-2xx response with status and body excerpt", async () => {
  const fetched = globalThis.fetch;
  globalThis.fetch = async () =>
    ({
      ok: false,
      status: 400,
      text: async () => '{"error":"Bad Request","error_code":10,"message":"invalid"}',
    }) as Response;
  try {
    await assert.rejects(
      () => notify("https://gotify.example/", "token", { message: "x" }),
      /status 400/,
    );
  } finally {
    globalThis.fetch = fetched;
  }
});

test("handler returns a friendly message when env vars are missing", async () => {
  const tool = tools.find((t) => t.name === "notify");
  assert.ok(tool);
  const savedUrl = process.env.GOTIFY_URL;
  const savedToken = process.env.GOTIFY_TOKEN;
  delete process.env.GOTIFY_URL;
  delete process.env.GOTIFY_TOKEN;
  try {
    const result = await (tool.handler as (i: any) => any)({ message: "done" });
    assert.match(result.content[0].text, /GOTIFY_URL and GOTIFY_TOKEN/);
  } finally {
    if (savedUrl === undefined) {
      delete process.env.GOTIFY_URL;
    } else {
      process.env.GOTIFY_URL = savedUrl;
    }
    if (savedToken === undefined) {
      delete process.env.GOTIFY_TOKEN;
    } else {
      process.env.GOTIFY_TOKEN = savedToken;
    }
  }
});
