import { TTLWindow } from "../types.js";

/**
 * Parse a TTLWindow value into seconds.
 * - Strings like "5m", "1h", "2d" are parsed into seconds.
 * - Numbers are returned as-is (assumed to be seconds).
 */
export function parseWindow(window?: TTLWindow): number {
  if (window === undefined) return 0;
  if (typeof window === "number") return window;

  try {
    const value = parseInt(window.slice(0, -1));
    const unit = window.slice(-1);

    switch (unit) {
      case "s": // seconds
        return value;
      case "m": // minutes
        return value * 60;
      case "h": // hours
        return value * 3600;
      case "d": // days
        return value * 86400;
      case "w": // weeks
        return value * 604800;
      case "M": // months (30 days)
        return value * 2592000;
      default:
        return 0;
    }
  } catch (error) {
    return 0;
  }
}

/**
 * Parse a TTLWindow value into milliseconds.
 * - Strings like "5m", "1h", "2d" are parsed into milliseconds.
 * - Numbers are returned as-is (assumed to be milliseconds).
 * Useful for APIs that expect milliseconds (e.g. setInterval, setTimeout).
 */
export function parseWindowMs(window?: TTLWindow): number {
  return parseWindow(window) * 1000;
}
