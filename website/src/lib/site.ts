/**
 * Single source of truth for product copy, links, and download targets.
 * Keep this in sync with the app's release version.
 */
export const SITE = {
  name: "Yolo",
  tagline: "An agent that changes your day — and a record of where it went.",
  description:
    "Yolo is a desktop agent for your time. It reads your real schedule, calls tools to rearrange it, and leaves an honest record of where the day went. Every change it makes can be undone.",
  throughline: "Plan the day. Run one focus. Review the truth.",
  version: "0.7.2",
  repo: "https://github.com/mxggle/yolo"
} as const;

/** Download entry points — wired to the v0.7.2 release assets. */
const REL = "https://github.com/mxggle/yolo/releases/download/v0.7.2";
export const DOWNLOAD = {
  releases: "https://github.com/mxggle/yolo/releases/latest",
  mac: `${REL}/Yolo_0.7.2_universal.dmg`,
  windows: `${REL}/Yolo_0.7.2_x64-setup.exe`,
  // No Linux artifact is published yet — send Linux users to the releases page.
  linux: "https://github.com/mxggle/yolo/releases/latest"
} as const;

export const NAV_LINKS = [
  { label: "The agent", href: "#agent" },
  { label: "The record", href: "#product" },
  { label: "Autonomy", href: "#autonomy" },
  { label: "Tools", href: "#tools" },
  { label: "Memory", href: "#memory" },
  { label: "Developers", href: "#interop" }
] as const;
