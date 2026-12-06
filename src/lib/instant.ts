// A timestamp as an instant (Feature 011 design §2). Shared by the slideshow's
// ordering and the Library's day filter (Feature 013 §2b).

/**
 * A timestamp as an instant in milliseconds, or null if it does not parse.
 * The REST API and Realtime may format one instant differently (design §2), so
 * it is normalised first: a space between date and time becomes `T`, a bare
 * `±HH` offset gains `:00`, and fractional seconds are cut to three digits.
 */
export function instantOf(value: string): number | null {
  let s = value.trim().replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, "$1T");
  if (/T\d{2}:\d{2}/.test(s)) {
    s = s.replace(/(\d)([+-]\d{2})$/, "$1$2:00");
    s = s.replace(/(\.\d{3})\d+/, "$1");
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}
