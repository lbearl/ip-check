import { getClientIp } from "./ip";
import { chooseFormat, type Format } from "./negotiate";

export interface Env {
  /** Optional. Per-client rate limiter (see wrangler.toml). The worker runs without it. */
  RATE_LIMITER?: RateLimit;
}

const ALLOWED_METHODS = "GET, HEAD, OPTIONS";

// Responses depend on the caller's address, so nothing may be cached anywhere.
const BASE_HEADERS: Record<string, string> = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "access-control-allow-origin": "*",
  vary: "Accept",
};

function plain(body: string, status: number, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { ...BASE_HEADERS, "content-type": "text/plain; charset=utf-8", ...extra },
  });
}

function send(data: Record<string, unknown>, format: Format, textBody: string): Response {
  const isJson = format === "json";
  return new Response(isJson ? JSON.stringify(data) + "\n" : textBody, {
    headers: {
      ...BASE_HEADERS,
      "content-type": isJson ? "application/json; charset=utf-8" : "text/plain; charset=utf-8",
    },
  });
}

function detailsText(details: Record<string, unknown>): string {
  return (
    Object.entries(details)
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([key, value]) => `${key}: ${value}`)
      .join("\n") + "\n"
  );
}

function handleRoot(ip: string, format: Format): Response {
  return send({ ip }, format, ip + "\n");
}

function handleDetails(request: Request, ip: string, format: Format): Response {
  const cf = request.cf;
  const details = {
    ip,
    asn: cf?.asn ?? null,
    isp: cf?.asOrganization ?? null,
    continent: cf?.continent ?? null,
    country: cf?.country ?? null,
    region: cf?.region ?? cf?.regionCode ?? null,
    city: cf?.city ?? null,
    postalCode: cf?.postalCode ?? null,
    latitude: cf?.latitude ?? null,
    longitude: cf?.longitude ?? null,
    timezone: cf?.timezone ?? null,
    colo: cf?.colo ?? null,
    clientTcpRtt: cf?.clientTcpRtt ?? null,
    httpProtocol: cf?.httpProtocol ?? null,
    tlsVersion: cf?.tlsVersion ?? null,
  };
  return send(details, format, detailsText(details));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { method } = request;

    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...BASE_HEADERS,
          allow: ALLOWED_METHODS,
          "access-control-allow-methods": ALLOWED_METHODS,
          "access-control-allow-headers": "Accept",
        },
      });
    }

    if (method !== "GET" && method !== "HEAD") {
      return plain("Method Not Allowed\n", 405, { allow: ALLOWED_METHODS });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/" && url.pathname !== "/details") {
      return respondFor(method, plain("Not Found\n", 404));
    }

    const ip = getClientIp(request);
    if (!ip) {
      return respondFor(method, plain("Unable to determine client IP\n", 500));
    }

    if (env.RATE_LIMITER) {
      const { success } = await env.RATE_LIMITER.limit({ key: ip });
      if (!success) {
        return respondFor(method, plain("Too Many Requests\n", 429, { "retry-after": "60" }));
      }
    }

    const accept = request.headers.get("accept");
    const response =
      url.pathname === "/details"
        ? handleDetails(request, ip, chooseFormat(url, accept, "json"))
        : handleRoot(ip, chooseFormat(url, accept, "text"));
    return respondFor(method, response);
  },
} satisfies ExportedHandler<Env>;

/** HEAD gets the same status and headers as GET, without a body. */
function respondFor(method: string, response: Response): Response {
  return method === "HEAD" ? new Response(null, response) : response;
}
