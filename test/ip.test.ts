import { describe, expect, it } from "vitest";
import { getClientIp, isIPv4, normalizeClientIp } from "../src/ip";

describe("isIPv4", () => {
  it.each(["1.2.3.4", "0.0.0.0", "255.255.255.255", "100.64.0.1", "10.0.0.1"])("accepts %s", (ip) => {
    expect(isIPv4(ip)).toBe(true);
  });

  it.each(["999.1.1.1", "256.1.1.1", "1.2.3", "1.2.3.4.5", "01.2.3.4", "a.b.c.d", "1.2.3.4 ", ""])(
    "rejects %j",
    (ip) => {
      expect(isIPv4(ip)).toBe(false);
    },
  );
});

describe("normalizeClientIp", () => {
  it("returns IPv4 addresses unchanged, including CGNAT space", () => {
    expect(normalizeClientIp("203.0.113.45")).toBe("203.0.113.45");
    expect(normalizeClientIp("100.64.12.34")).toBe("100.64.12.34");
  });

  it("unwraps IPv4-mapped IPv6 addresses", () => {
    expect(normalizeClientIp("::ffff:203.0.113.45")).toBe("203.0.113.45");
    expect(normalizeClientIp("::FFFF:203.0.113.45")).toBe("203.0.113.45");
  });

  it("returns plain IPv6 addresses when no IPv4 is known", () => {
    expect(normalizeClientIp("2001:db8::1")).toBe("2001:db8::1");
  });

  it("rejects empty and malformed values", () => {
    expect(normalizeClientIp(null)).toBeNull();
    expect(normalizeClientIp("")).toBeNull();
    expect(normalizeClientIp("   ")).toBeNull();
    expect(normalizeClientIp("999.1.1.1")).toBeNull();
    expect(normalizeClientIp("::ffff:999.1.1.1")).toBeNull();
    expect(normalizeClientIp("not-an-ip")).toBeNull();
    expect(normalizeClientIp("<script>")).toBeNull();
  });
});

describe("getClientIp", () => {
  it("ignores spoofable headers", () => {
    const request = new Request("https://ip.example/", {
      headers: {
        "cf-connecting-ip": "2001:db8::1",
        "x-forwarded-for": "1.2.3.4",
        "x-real-ip": "5.6.7.8",
      },
    });
    expect(getClientIp(request)).toBe("2001:db8::1");
  });

  it("returns null when cf-connecting-ip is missing, even if other headers exist", () => {
    const request = new Request("https://ip.example/", { headers: { "x-forwarded-for": "1.2.3.4" } });
    expect(getClientIp(request)).toBeNull();
  });
});
