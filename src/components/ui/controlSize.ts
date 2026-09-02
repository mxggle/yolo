/**
 * The app's single control-height scale.
 *
 * Every control that can share a row — Button, IconButton, Input, Select,
 * SelectMenu, DateField, TimeField, SegmentedControl — measures itself from
 * here. Before this existed the same size token meant different pixels per
 * component (`Button size="sm"` was 32px while `IconButton size="md"` was also
 * 32px), so any toolbar mixing them drifted by a few pixels on both edges —
 * the kind of thing you can't name but can always see.
 *
 * `xs` is deliberately outside the shared row scale: it exists for icon rails
 * that sit *inside* another control (a hover toolbar over a message, the month
 * stepper in a calendar popover), never for controls lined up beside a button.
 */
export const CONTROL_HEIGHT = {
  xs: "h-7",
  sm: "h-8",
  md: "h-9",
  lg: "h-11"
} as const;

/** Square footprint for icon-only controls, matched to CONTROL_HEIGHT. */
export const CONTROL_SQUARE = {
  xs: "h-7 w-7",
  sm: "h-8 w-8",
  md: "h-9 w-9",
  lg: "h-11 w-11"
} as const;

/** Type ramp paired with each height, so text never crowds its control. */
export const CONTROL_TEXT = {
  xs: "text-xs",
  sm: "text-xs",
  md: "text-sm",
  lg: "text-base"
} as const;

/** Icon size paired with each height. */
export const CONTROL_ICON = {
  xs: "h-3.5 w-3.5",
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
  lg: "h-4 w-4"
} as const;

export type ControlSize = keyof typeof CONTROL_HEIGHT;
