import {
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type TextareaHTMLAttributes
} from "react";
import { cn } from "../../utils/cn";
import { CONTROL_HEIGHT, CONTROL_TEXT, type ControlSize } from "./controlSize";

type FieldProps = {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
};

/**
 * Label + control + hint/error, as a labelled group.
 *
 * This deliberately does NOT wrap its children in a `<label>`. It used to, back
 * when every control here was a native input — but `SelectMenu`, `DateField`
 * and `TimeField` are `<button>` triggers, which are labelable elements too, so
 * a wrapping label forwarded every click on the caption straight into the
 * popover. Instead the caption is named explicitly and pushed down to the
 * control, which works for both kinds and leaves the caption inert.
 */
export function Field({ label, hint, error, children, className }: FieldProps) {
  const labelId = useId();
  const descriptionId = useId();
  const description = error ?? hint;

  // A control that already names itself (every `label` prop on our popover
  // controls does) keeps its own name; otherwise it inherits the caption.
  const control =
    isValidElement(children) &&
    !(children.props as { "aria-label"?: string })["aria-label"]
      ? cloneElement(children as ReactElement<Record<string, unknown>>, {
          "aria-labelledby": labelId,
          "aria-describedby": description ? descriptionId : undefined
        })
      : children;

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={cn("grid gap-1.5 text-sm", className)}
    >
      <span id={labelId} className="text-xs font-medium text-muted-foreground">
        {label}
      </span>
      {control}
      {hint && !error ? (
        <span id={descriptionId} className="text-xs text-subtle">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span
          id={descriptionId}
          className="text-xs font-medium text-destructive"
          role="alert"
        >
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** `size` is taken by the native input element, so the scale hook is named
 *  `controlSize` on these three. */
type Sized = { controlSize?: Extract<ControlSize, "sm" | "md" | "lg"> };

const controlBase = [
  "w-full rounded-md border border-input bg-surface text-foreground shadow-xs outline-none",
  "transition-[box-shadow,border-color,background-color] duration-fast",
  "placeholder:text-subtle",
  "hover:border-border-strong",
  // The ring itself is the global offset outline (styles.css); the border
  // change is the field's own "you're editing this" signal.
  "focus:border-ring focus:hover:border-ring",
  "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60"
];

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & Sized
>(function Input({ className, type, controlSize = "md", ...props }, ref) {
  return (
    <input
      ref={ref}
      type={type}
      className={cn(
        controlBase,
        CONTROL_HEIGHT[controlSize],
        CONTROL_TEXT[controlSize],
        "px-3",
        type === "number" && [
          "[appearance:textfield]",
          "[&::-webkit-inner-spin-button]:appearance-none",
          "[&::-webkit-outer-spin-button]:appearance-none"
        ],
        (type === "time" || type === "date") && "cursor-pointer",
        className
      )}
      {...props}
    />
  );
});

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        controlBase,
        "min-h-20 px-3 py-2 text-sm leading-relaxed",
        className
      )}
      {...props}
    />
  );
}
