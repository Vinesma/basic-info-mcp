import { test, before, after } from "node:test";
import assert from "node:assert/strict";

import { fetchMarkdown } from "../src/tools/fetch-markdown.js";
import { tools } from "../src/tools/index.js";
import undici from "undici";
import { mockDns, restoreDns } from "./dns-mock.js";

before(mockDns);
after(restoreDns);

function markdownResponse(body: string, contentType = "text/markdown"): undici.Response {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    headers: { get: (_name: string) => contentType },
    text: async () => body,
  } as undici.Response;
}

test("returns raw markdown text verbatim", async () => {
  const md = "# Title\n\nSome **bold** text with a [link](https://example.com).";
  undici.fetch = async () => markdownResponse(md) as undici.Response;
  try {
    const out = await fetchMarkdown("https://example.com/readme.md");
    assert.equal(out, md);
  } finally {
    undici.fetch = async () => markdownResponse("") as undici.Response;
  }
});

test("strips a leading BOM", async () => {
  const md = "\uFEFF# Heading";
  undici.fetch = async () => markdownResponse(md) as undici.Response;
  try {
    const out = await fetchMarkdown("https://example.com/readme.md");
    assert.equal(out, "# Heading");
    assert.equal(out.startsWith("\uFEFF"), false);
  } finally {
    undici.fetch = async () => markdownResponse("") as undici.Response;
  }
});

test("accepts text/plain (raw GitHub)", async () => {
  undici.fetch = async () => markdownResponse("plain markdown", "text/plain") as undici.Response;
  try {
    const out = await fetchMarkdown(
      "https://raw.githubusercontent.com/example/repo/main/README.md",
    );
    assert.equal(out, "plain markdown");
  } finally {
    undici.fetch = async () => markdownResponse("") as undici.Response;
  }
});

test("rejects non-text content types", async () => {
  undici.fetch = async () => markdownResponse('{"a":1}', "application/json") as undici.Response;
  try {
    await assert.rejects(() => fetchMarkdown("https://example.com/data.json"), /not text/);
  } finally {
    undici.fetch = async () => markdownResponse("") as undici.Response;
  }
});

test("throws on non-2xx responses", async () => {
  undici.fetch = async () =>
    ({
      ok: false,
      status: 404,
      statusText: "Not Found",
      headers: { get: () => "text/markdown" },
      text: async () => "",
    }) as unknown as undici.Response;
  try {
    await assert.rejects(() => fetchMarkdown("https://example.com/missing.md"), /HTTP 404/);
  } finally {
    undici.fetch = async () => markdownResponse("") as undici.Response;
  }
});

test("truncates body over max_bytes", async () => {
  undici.fetch = async () => markdownResponse("word ".repeat(5000)) as undici.Response;
  try {
    const out = await fetchMarkdown("https://example.com/big.md", { max_bytes: 200 });
    assert.match(out, /\[truncated: exceeds 200 bytes/);
  } finally {
    undici.fetch = async () => markdownResponse("") as undici.Response;
  }
});

test("truncates multibyte body at a byte boundary", async () => {
  const cjk = "字".repeat(500); // 3 UTF-8 bytes each
  undici.fetch = async () => markdownResponse(cjk) as undici.Response;
  try {
    const out = await fetchMarkdown("https://example.com/big.md", { max_bytes: 200 });
    const noteIdx = out.indexOf("[truncated:");
    const truncated = out.slice(0, noteIdx);
    const byteLength = new TextEncoder().encode(truncated).length;
    assert.ok(byteLength <= 200, `truncated is ${byteLength} bytes, expected <= 200`);
    assert.match(out, /\[truncated: exceeds 200 bytes/);
  } finally {
    undici.fetch = async () => markdownResponse("") as undici.Response;
  }
});

test("is registered in the tool list", async () => {
  const tool = tools.find((t) => t.name === "fetch-markdown");
  assert.ok(tool, "fetch-markdown should be registered");
  assert.equal(tool?.title, "Fetch Markdown");
  assert.ok(tool?.inputSchema);
});
