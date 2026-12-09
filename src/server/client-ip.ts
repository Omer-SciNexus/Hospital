import "server-only";
import { serverEnv } from "./env";

/** The header with the visitor's IP: CLIENT_IP_HEADER, or x-forwarded-for. */
export const clientIpHeader = () => serverEnv.CLIENT_IP_HEADER ?? "x-forwarded-for";

/**
 * The visitor's IP address, or null when it can't be trusted. A header with a list
 * ("client, proxy, …") is refused: its first entry can be written by anyone.
 */
export function clientIp(headers: Headers) {
  const value = headers.get(clientIpHeader())?.trim();
  if (!value || value.includes(",")) return null;
  return value;
}
