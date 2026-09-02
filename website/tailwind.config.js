/** Site design tokens — an "agent console" palette shared with index.css. */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: { DEFAULT: "hsl(var(--bg))", 2: "hsl(var(--bg-2))" },
        surface: {
          DEFAULT: "hsl(var(--surface))",
          2: "hsl(var(--surface-2))",
          3: "hsl(var(--surface-3))"
        },
        line: { DEFAULT: "hsl(var(--line))", strong: "hsl(var(--line-strong))" },
        fg: {
          DEFAULT: "hsl(var(--fg))",
          muted: "hsl(var(--fg-muted))",
          subtle: "hsl(var(--fg-subtle))"
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          fg: "hsl(var(--primary-fg))",
          soft: "hsl(var(--primary-soft))"
        },
        accent: { DEFAULT: "hsl(var(--accent))", soft: "hsl(var(--accent-soft))" },
        violet: { DEFAULT: "hsl(var(--violet))", soft: "hsl(var(--violet-soft))" },
        amber: { DEFAULT: "hsl(var(--amber))", soft: "hsl(var(--amber-soft))" },
        danger: { DEFAULT: "hsl(var(--danger))", soft: "hsl(var(--danger-soft))" },
        ok: { DEFAULT: "hsl(var(--ok))", soft: "hsl(var(--ok-soft))" }
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"]
      },
      boxShadow: {
        1: "var(--shadow-1)",
        2: "var(--shadow-2)",
        3: "var(--shadow-3)",
        console: "var(--shadow-console)"
      },
      transitionTimingFunction: { DEFAULT: "var(--ease)", ease: "var(--ease)" },
      maxWidth: { shell: "1200px" }
    }
  },
  plugins: []
};
