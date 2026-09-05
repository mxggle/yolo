import type { CalendarEventWithCalendar } from "../../types";

/**
 * Event color, and the two derived tints the surfaces use.
 *
 * Calendar colors come from Google, so they are arbitrary — a saturated
 * "Tomato" red next to Yolo's own accent. They are therefore used the way the
 * category colors are: as a *rail and a wash*, never as a fill behind text.
 * That keeps contrast under our control while the color still does its job of
 * telling two calendars apart at a glance.
 */

/** Used when a calendar has no color of its own. */
const FALLBACK = "hsl(var(--muted-foreground))";

export function eventColor(event: Pick<CalendarEventWithCalendar, "color" | "calendar_color">): string {
  return event.color ?? event.calendar_color ?? FALLBACK;
}

/**
 * The same color at `alpha`, for washes and hairlines.
 *
 * Only hex input can be converted here; anything else (a CSS variable, a named
 * color) is returned untouched, which degrades to a solid tint rather than to
 * an invalid style declaration.
 */
export function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!hex) return color;

  const digits = hex[1];
  const full =
    digits.length === 3
      ? digits
          .split("")
          .map((character) => character + character)
          .join("")
      : digits;

  const value = Number.parseInt(full, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
