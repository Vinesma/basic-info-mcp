// Push a completion notification to a Gotify server.
//
// Gotify's push endpoint is POST /message on the server's base URL. Auth is the
// app token sent in the X-Gotify-Key header (not Bearer, not a query param).
// Extras such as client::display are only honored on POST /message with an
// application/json body, so we always send JSON.
//
// Dependency-free: uses the global fetch API (Node >= 18). No SSRF guard: the
// base URL comes from the environment (user-trusted), same as web-search's
// SEARX_URL.

interface NotifyParams {
  message: string;
  title?: string;
  priority?: number;
  markdown?: boolean;
}

interface GotifyResponse {
  id?: number;
  date?: string;
}

const DEFAULT_TITLE = "basic-info-mcp";
const TIMEOUT_MS = 10_000;

export async function notify(
  baseUrl: string,
  token: string,
  params: NotifyParams,
): Promise<string> {
  const base = new URL(baseUrl);
  base.pathname = "/message";

  const body: Record<string, unknown> = {
    message: params.message,
    title: params.title ?? DEFAULT_TITLE,
  };

  // Only include priority when supplied; Gotify then falls back to the app's
  // default. 0 = silent, 1-3 = icon, 4-7 = +sound, 8-10 = +vibration.
  if (params.priority !== undefined) {
    body.priority = params.priority;
  }

  // client::display with a markdown content type is only applied when requested.
  if (params.markdown) {
    body.extras = {
      "client::display": {
        contentType: "text/markdown",
      },
    };
  }

  let response: Response;
  try {
    response = await fetch(base.href, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Gotify-Key": token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new Error(`Gotify request failed: ${base.href} (${(err as Error).message})`, {
      cause: err,
    });
  }

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Gotify returned status ${response.status}: ${text.slice(0, 200).trim()}`);
  }

  let data: GotifyResponse;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error(`Gotify response was not valid JSON (${(err as Error).message}).`, {
      cause: err,
    });
  }

  const id = data.id;
  if (typeof id === "number") {
    return `Notification sent (id: ${id}).`;
  }
  return "Notification sent.";
}
