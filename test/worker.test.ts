import { describe, expect, it, vi } from "vitest";
import worker, { type Env } from "../src/index";

type Init = {
  method?: string;
  headers?: Record<string, string>;
  cf?: Record<string, unknown>;
  env?: Env;
};

async function call(path: string, { method = "GET", headers = {}, cf, env = {} }: Init = {}) {
  const request = new Request(`https://ip.example${path}`, { method, headers });
  if (cf) Object.defineProperty(request, "cf", { value: cf });
  return worker.fetch(request as never, env);
}

const withIp = (ip: string, extra: Record<string, string> = {}) => ({ "cf-connecting-ip": ip, ...extra });

describe("GET /", () => {
  it("returns the IP as plain text by default", async () => {
    const res = await call("/", { headers: withIp("203.0.113.45") });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await res.text()).toBe("203.0.113.45\n");
  });

  it("returns JSON when Accept asks for it", async () => {
    const res = await call("/", { headers: withIp("203.0.113.45", { accept: "application/json" }) });
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(await res.json()).toEqual({ ip: "203.0.113.45" });
  });

  it("lets ?type=text override a JSON Accept header", async () => {
    const res = await call("/?type=text", { headers: withIp("203.0.113.45", { accept: "application/json" }) });
    expect(await res.text()).toBe("203.0.113.45\n");
  });

  it("ignores the request Content-Type", async () => {
    const res = await call("/", { headers: withIp("203.0.113.45", { "content-type": "application/json" }) });
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });

  it("returns a CGNAT address as is", async () => {
    const res = await call("/", { headers: withIp("100.64.1.2") });
    expect(await res.text()).toBe("100.64.1.2\n");
  });

  it("unwraps an IPv4-mapped IPv6 address", async () => {
    const res = await call("/", { headers: withIp("::ffff:203.0.113.45") });
    expect(await res.text()).toBe("203.0.113.45\n");
  });

  it("returns IPv6 when no IPv4 is known", async () => {
    const res = await call("/", { headers: withIp("2001:db8::1") });
    expect(await res.text()).toBe("2001:db8::1\n");
  });

  it("cannot be spoofed with forwarded headers", async () => {
    const res = await call("/", {
      headers: withIp("2001:db8::1", { "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8" }),
    });
    expect(await res.text()).toBe("2001:db8::1\n");
  });

  it("returns 500 instead of a placeholder when the IP is unknown", async () => {
    const res = await call("/", { headers: { "x-forwarded-for": "1.2.3.4" } });
    expect(res.status).toBe(500);
  });
});

describe("response headers", () => {
  it.each(["/", "/details", "/nope"])("are safe and uncached on %s", async (path) => {
    const res = await call(path, { headers: withIp("203.0.113.45") });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("vary")).toBe("Accept");
  });
});

describe("GET /details", () => {
  const cf = {
    asn: 64500,
    asOrganization: "Example ISP",
    country: "US",
    city: "Chicago",
    latitude: "41.88",
    longitude: "-87.63",
    colo: "ORD",
  };

  it("returns JSON by default with nulls for missing fields", async () => {
    const res = await call("/details", { headers: withIp("203.0.113.45"), cf });
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(await res.json()).toMatchObject({
      ip: "203.0.113.45",
      asn: 64500,
      isp: "Example ISP",
      country: "US",
      city: "Chicago",
      postalCode: null,
    });
  });

  it("returns key/value text for ?type=text and omits missing fields", async () => {
    const res = await call("/details?type=text", { headers: withIp("203.0.113.45"), cf });
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    const text = await res.text();
    expect(text).toContain("ip: 203.0.113.45\n");
    expect(text).toContain("asn: 64500\n");
    expect(text).toContain("isp: Example ISP\n");
    expect(text).not.toContain("postalCode");
    expect(text).not.toContain("null");
  });

  it("honors Accept: text/plain", async () => {
    const res = await call("/details", { headers: withIp("203.0.113.45", { accept: "text/plain" }), cf });
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });

  it("works without Cloudflare metadata", async () => {
    const res = await call("/details", { headers: withIp("203.0.113.45") });
    expect(await res.json()).toMatchObject({ ip: "203.0.113.45", asn: null });
  });
});

describe("routing and methods", () => {
  it.each(["/foo", "/details/", "/favicon.ico", "/DETAILS"])("returns 404 for %s", async (path) => {
    const res = await call(path, { headers: withIp("203.0.113.45") });
    expect(res.status).toBe(404);
  });

  it("returns 405 with Allow for other methods", async () => {
    const res = await call("/", { method: "POST", headers: withIp("203.0.113.45") });
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("GET, HEAD, OPTIONS");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("answers CORS preflight with 204", async () => {
    const res = await call("/", { method: "OPTIONS" });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-methods")).toBe("GET, HEAD, OPTIONS");
    expect(res.headers.get("access-control-allow-headers")).toBe("Accept");
  });

  it("answers HEAD with the same headers as GET and no body", async () => {
    const headers = withIp("203.0.113.45", { accept: "application/json" });
    const get = await call("/", { headers });
    const head = await call("/", { method: "HEAD", headers });
    expect(head.status).toBe(200);
    expect(head.headers.get("content-type")).toBe(get.headers.get("content-type"));
    expect(head.headers.get("cache-control")).toBe("no-store");
    expect(await head.text()).toBe("");
  });

  it("matches GET content type on HEAD /details", async () => {
    const headers = withIp("203.0.113.45", { accept: "text/plain" });
    const head = await call("/details", { method: "HEAD", headers });
    expect(head.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  });
});

describe("rate limiting", () => {
  it("returns 429 when the limiter rejects the client", async () => {
    const limit = vi.fn().mockResolvedValue({ success: false });
    const res = await call("/", { headers: withIp("203.0.113.45"), env: { RATE_LIMITER: { limit } } });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(limit).toHaveBeenCalledWith({ key: "203.0.113.45" });
  });

  it("serves the request when the limiter allows it", async () => {
    const limit = vi.fn().mockResolvedValue({ success: true });
    const res = await call("/", { headers: withIp("203.0.113.45"), env: { RATE_LIMITER: { limit } } });
    expect(res.status).toBe(200);
  });
});
