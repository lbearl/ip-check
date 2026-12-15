const IPV4_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV4_MAPPED_RE = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;
const IPV6_CHARS_RE = /^[0-9a-f:.]+$/i;

export function isIPv4(value: string): boolean {
  return IPV4_RE.test(value);
}

/**
 * Normalizes the address Cloudflare reports for the connecting client.
 *
 * - A valid IPv4 address (public, or a carrier/NAT gateway address) is returned as-is.
 * - An IPv4-mapped IPv6 address (::ffff:a.b.c.d) is unwrapped to its IPv4 form.
 * - Any other IPv6 address is returned as-is, because no IPv4 address is known.
 * - Anything else (empty, malformed) returns null.
 */
export function normalizeClientIp(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;

  if (isIPv4(value)) return value;

  const mapped = value.match(IPV4_MAPPED_RE)?.[1];
  if (mapped && isIPv4(mapped)) return mapped;

  // A dot is only valid in the IPv4-mapped form handled above.
  if (value.includes(":") && !value.includes(".") && IPV6_CHARS_RE.test(value)) return value;

  return null;
}

/**
 * Only `cf-connecting-ip` is trusted. Cloudflare sets it itself and overwrites any
 * client-supplied value. `x-forwarded-for` and `x-real-ip` can be forged by the caller.
 */
export function getClientIp(request: Request): string | null {
  return normalizeClientIp(request.headers.get("cf-connecting-ip"));
}
