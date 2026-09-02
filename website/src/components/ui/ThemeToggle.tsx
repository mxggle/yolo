import { Moon, Sun } from "lucide-react";
import { useTheme } from "../../hooks/useTheme";

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const Icon = theme === "dark" ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      className="grid h-9 w-9 place-items-center rounded-lg border border-line text-fg-muted outline-none transition-colors hover:border-line-strong hover:text-fg focus-visible:border-primary"
    >
      <Icon className="h-[15px] w-[15px]" aria-hidden="true" />
    </button>
  );
}
