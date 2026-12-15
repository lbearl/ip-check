# ip.bearl.me 🌐

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Deploys from GitHub](https://img.shields.io/badge/Deploy-Cloudflare%20Git%20Integration-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/ci-cd/)

A small Cloudflare Worker that returns your public IP address. It is meant for scripts, diagnostics, and quick checks.

It answers in plain text or JSON, and has a `/details` endpoint with ASN, ISP, and approximate location data from Cloudflare.

---

## Features

- **IP lookup:** Returns the address the request came from, as plain text or JSON.
- **IPv4 when available:** If the connection is IPv4 (a native address, or a carrier or NAT gateway address such as CGNAT), you get that IPv4 address. An IPv4-mapped IPv6 address (`::ffff:a.b.c.d`) is returned as plain IPv4.
- **IPv6 fallback:** If the client connects over IPv6, the worker has no way to see an IPv4 address for it, so it returns the IPv6 address.
- **Trustworthy:** The address comes only from Cloudflare's `cf-connecting-ip` header. `X-Forwarded-For` and `X-Real-IP` are ignored because callers can set them to anything.
- **Content negotiation:** `?type=json` or `?type=text` wins. Otherwise the `Accept` header decides, using q-values. The request's `Content-Type` is not used.
- **`/details` endpoint:** Extended metadata: ASN, ISP, region, approximate geolocation, and some connection diagnostics.
- **CORS:** `Access-Control-Allow-Origin: *`, so you can call it from any web page.
- **No caching:** Every response sends `Cache-Control: no-store`, so a changed address (for example after connecting to a VPN) shows up on the next request.
- **Rate limited:** Clients are limited per location (see [Rate limiting](#rate-limiting)).

---

## Usage

### Default (plain text)

```bash
curl https://ip.bearl.me
# → 203.0.113.45
```

### JSON via header

```bash
curl -H "Accept: application/json" https://ip.bearl.me
# → {"ip":"203.0.113.45"}
```

### JSON or text via query parameter

```bash
curl "https://ip.bearl.me?type=json"
# → {"ip":"203.0.113.45"}

curl -H "Accept: application/json" "https://ip.bearl.me?type=text"
# → 203.0.113.45
```

### Details

`/details` returns JSON by default.

```bash
curl https://ip.bearl.me/details
# → {"ip":"203.0.113.45","asn":64500,"isp":"Example ISP","continent":"NA","country":"US","region":"Illinois","city":"Chicago","postalCode":null,"latitude":"41.88","longitude":"-87.63","timezone":"America/Chicago","colo":"ORD","clientTcpRtt":12,"httpProtocol":"HTTP/2","tlsVersion":"TLSv1.3"}
```

With `?type=text` (or `Accept: text/plain`) you get one `key: value` line per field. Fields Cloudflare does not provide are left out of the text output. In JSON they are `null`.

```bash
curl "https://ip.bearl.me/details?type=text"
# → ip: 203.0.113.45
#   asn: 64500
#   isp: Example ISP
#   continent: NA
#   country: US
#   region: Illinois
#   city: Chicago
#   latitude: 41.88
#   longitude: -87.63
#   timezone: America/Chicago
#   colo: ORD
#   clientTcpRtt: 12
#   httpProtocol: HTTP/2
#   tlsVersion: TLSv1.3
```

### From a web page

```js
const { ip } = await fetch("https://ip.bearl.me", {
  headers: { Accept: "application/json" },
}).then((r) => r.json());
```

---

## Responses

| Status | When |
| --- | --- |
| `200` | `GET` or `HEAD` on `/` or `/details`. `HEAD` returns the same headers as `GET` with no body. |
| `204` | `OPTIONS` (CORS preflight). |
| `404` | Any other path, including `/details/`. |
| `405` | Any other method. The `Allow` header lists the supported ones. |
| `429` | Rate limit exceeded. `Retry-After` is set. |
| `500` | The client address could not be determined. |

All responses include `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `Access-Control-Allow-Origin: *`.

---

## Rate limiting

`wrangler.toml` binds a [Workers rate limiter](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) that allows 100 requests per 60 seconds per client address, counted separately in each Cloudflare location. The limit is approximate.

A request rejected by the worker still counts as a worker request for billing. To stop abusive traffic before it reaches the worker, also add a [WAF rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/) for `ip.bearl.me` in the Cloudflare dashboard. That rule is not part of this repository.

---

## Development

```bash
npm install
npm run dev        # local dev server (wrangler dev)
npm run typecheck  # tsc --noEmit
npm test           # unit tests (vitest)
npm run check      # typecheck and tests
```

## Deploy

Pushing to `main` deploys automatically through [Cloudflare's Git integration](https://developers.cloudflare.com/workers/ci-cd/).

To deploy by hand:

1. Clone the repo
2. `npm install`
3. `npm run deploy`

## License

[MIT](./LICENSE)
