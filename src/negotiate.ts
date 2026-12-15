export type Format = "json" | "text";

type MediaRange = { type: string; subtype: string; q: number };

function parseAccept(header: string): MediaRange[] {
  const ranges: MediaRange[] = [];
  for (const part of header.split(",")) {
    const [mediaRaw, ...params] = part.split(";").map((s) => s.trim().toLowerCase());
    const [type, subtype] = (mediaRaw ?? "").split("/");
    if (!type || !subtype) continue;

    let q = 1;
    for (const param of params) {
      const match = param.match(/^q\s*=\s*(\d(?:\.\d{0,3})?)$/);
      if (match) q = Math.min(1, Math.max(0, Number(match[1])));
    }
    ranges.push({ type, subtype, q });
  }
  return ranges;
}

/** Returns the q-value of the most specific range matching the media type, or 0. */
function qualityFor(ranges: MediaRange[], type: string, subtype: string): number {
  let bestSpecificity = -1;
  let q = 0;
  for (const range of ranges) {
    let specificity = -1;
    if (range.type === type && range.subtype === subtype) specificity = 2;
    else if (range.type === type && range.subtype === "*") specificity = 1;
    else if (range.type === "*" && range.subtype === "*") specificity = 0;

    if (specificity > bestSpecificity) {
      bestSpecificity = specificity;
      q = range.q;
    }
  }
  return q;
}

/**
 * Picks the response format.
 * 1. `?type=json` or `?type=text` wins. Other values are ignored.
 * 2. Otherwise the `Accept` header decides, using q-values. JSON is returned only when
 *    `application/json` is preferred strictly over `text/plain`.
 * 3. Otherwise `fallback` (also used when Accept has no preference between the two).
 */
export function chooseFormat(url: URL, accept: string | null, fallback: Format = "text"): Format {
  const type = url.searchParams.get("type")?.toLowerCase();
  if (type === "json" || type === "text") return type;

  if (!accept) return fallback;
  const ranges = parseAccept(accept);
  const json = qualityFor(ranges, "application", "json");
  const text = qualityFor(ranges, "text", "plain");
  if (json === text) return fallback;
  return json > text ? "json" : "text";
}
