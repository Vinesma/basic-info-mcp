// Fetch a markdown document and return its raw text.
// Dependency-light: uses undici's fetch (same realm as the pinned dispatcher)
// so the dispatcher from resolveAndValidate() is accepted by fetch().
//
// Unlike fetch-page, this returns the body verbatim (no HTML parsing). It is
// meant for raw .md files, which raw.githubusercontent.com serves as
// text/plain; the content-type gate accepts any text/* response.

import { closeDispatcher, resolveAndValidate } from "./ssrf.js";
import { truncateToBytes } from "./truncate.js";
import undici, { type RequestInit as UndiciInit } from "undici";

type FetchInit = UndiciInit;

export interface FetchMarkdownParams {
  max_bytes?: number;
}

const BOM = "\uFEFF";

export async function fetchMarkdown(
  url: string,
  params: FetchMarkdownParams = {},
): Promise<string> {
  const maxBytes = params.max_bytes ?? 100_000;
  const { dispatcher } = await resolveAndValidate(url);

  const init: FetchInit = dispatcher ? { dispatcher } : {};
  let response: Awaited<ReturnType<typeof undici.fetch>>;
  try {
    response = await undici.fetch(url, init);
  } catch (err) {
    await closeDispatcher(dispatcher);
    throw new Error(`fetch failed: ${url} (${(err as Error).message})`, {
      cause: err,
    });
  }

  try {
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("text/")) {
      throw new Error(
        `response is ${contentType || "unknown type"}, not text; ` +
          `use fetch-page for HTML, fetch-json for JSON, or download-file for raw bytes: ${url}`,
      );
    }

    let body = await response.text();
    if (body.startsWith(BOM)) {
      body = body.slice(1);
    }

    const byteLength = new TextEncoder().encode(body).length;
    if (byteLength > maxBytes) {
      const truncated = truncateToBytes(body, maxBytes);
      return `${truncated}\n\n[truncated: exceeds ${maxBytes} bytes (${byteLength} bytes)]`;
    }

    return body;
  } finally {
    await closeDispatcher(dispatcher);
  }
}
