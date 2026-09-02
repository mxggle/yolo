import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";

type ScrollToBottomButtonProps = {
  onClick: () => void;
  visible: boolean;
};

export function ScrollToBottomButton({ onClick, visible }: ScrollToBottomButtonProps) {
  return (
    <AnimatePresence>
      {visible ? (
        <motion.button
          type="button"
          onClick={onClick}
          aria-label="Scroll to latest"
          // The centering offset has to live in the animated transform:
          // framer writes `transform` wholesale, so a `-translate-x-1/2` class
          // would be overwritten the moment this animates.
          initial={{ opacity: 0, x: "-50%", y: 4 }}
          animate={{ opacity: 1, x: "-50%", y: 0 }}
          exit={{ opacity: 0, x: "-50%" }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="absolute bottom-4 left-1/2 z-10 flex h-7 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-xs text-foreground shadow-card outline-none transition-colors duration-fast hover:bg-surface-2"
        >
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          Latest
        </motion.button>
      ) : null}
    </AnimatePresence>
  );
}
