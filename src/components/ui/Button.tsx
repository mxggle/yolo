import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "../../utils/cn";
import { CONTROL_HEIGHT, CONTROL_SQUARE } from "./controlSize";

const buttonVariants = cva(
  [
    // shrink-0 pairs with whitespace-nowrap: without it a squeezed flex row
    // (a justify-between header, a narrow Canvas column) compresses the button
    // below its label, which then spills past the border instead of the row
    // wrapping. A button is a fixed-size control; the text beside it gives.
    "relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-md border font-medium",
    "transition-[background-color,box-shadow,border-color,color,filter] duration-fast",
    // The ring comes from the global :focus-visible outline in styles.css — an
    // offset outline is the only thing that survives where ring and fill are
    // the same hue (the primary). `outline-none` here would suppress it.
    "outline-none",
    // A genuinely muted disabled state (not a faded primary).
    // bg-none also strips the primary variant's gradient image when disabled.
    "disabled:pointer-events-none disabled:border-transparent disabled:bg-muted disabled:bg-none disabled:text-muted-foreground/70 disabled:shadow-none disabled:brightness-100"
  ],
  {
    variants: {
      variant: {
        // bg-primary remains a solid fallback if gradients are unavailable.
        // The gradient is a 20° lean, so this reads as a rich solid.
        primary:
          "yolo-brand-gradient yolo-brand-gradient-hover border-transparent bg-primary text-primary-foreground shadow-sm hover:shadow-glow active:brightness-95",
        secondary:
          "border-border bg-surface text-foreground shadow-xs hover:border-border-strong hover:bg-surface-2 active:bg-muted",
        ghost:
          "border-transparent bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground active:bg-muted/80",
        danger:
          "border-transparent bg-destructive text-destructive-foreground shadow-sm hover:brightness-110 hover:shadow-md active:brightness-95",
        soft:
          "border-transparent bg-primary-soft text-primary-soft-foreground hover:brightness-[0.97] active:brightness-95"
      },
      size: {
        sm: `${CONTROL_HEIGHT.sm} gap-1.5 px-2.5 text-xs`,
        md: `${CONTROL_HEIGHT.md} px-3.5 text-sm`,
        lg: `${CONTROL_HEIGHT.lg} px-5 text-base`,
        icon: `${CONTROL_SQUARE.md} shrink-0`
      }
    },
    defaultVariants: {
      variant: "primary",
      size: "md"
    }
  }
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    loading?: boolean;
  };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  // `type` defaults to "button": HTML defaults it to "submit", so a Cancel or
  // Back button that forgets the attribute silently submits the form it sits in.
  { className, variant, size, loading, disabled, children, type = "button", ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {/* The spinner replaces the label in place instead of being inserted
          before it: adding a 16px glyph mid-click re-measures the button, which
          shoves the row it lives in sideways exactly as the user releases. */}
      {loading ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Loader2
            className={cn("animate-spin", size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4")}
            aria-hidden="true"
          />
        </span>
      ) : null}
      <span
        className={cn(
          "inline-flex min-w-0 items-center justify-center gap-[inherit]",
          loading && "invisible"
        )}
      >
        {children}
      </span>
    </button>
  );
});

export { buttonVariants };
