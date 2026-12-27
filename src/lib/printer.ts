// Allow only private LAN IPv4 printer addresses (blocks SSRF to public/metadata hosts)
const PRIVATE_IPV4_RE =
  /^(?:10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})$/;

export function isValidPrinterAddress(ip: unknown, port: unknown): boolean {
  if (typeof ip !== "string" || !PRIVATE_IPV4_RE.test(ip.trim())) return false;
  const octets = ip.trim().split(".").map(Number);
  if (octets.some((o) => o < 0 || o > 255)) return false;
  const p = port === undefined || port === null || port === "" ? 9100 : Number(port);
  return Number.isInteger(p) && p >= 1 && p <= 65535;
}
