import { useTimerStore } from "../stores/timerStore";

/**
 * The current time, rounded down to the minute.
 *
 * The app's ticker fires every second, which is right for a running focus
 * clock and wrong for everything calendar-shaped: whether a meeting is
 * happening now, or how many minutes until the next one, changes sixty times
 * less often than the store does. Selecting the minute bucket means Zustand
 * re-renders these components once a minute instead of once a second, which
 * matters when a busy day puts twenty event rows on screen at once.
 */
export function useMinuteNow(): Date {
  const minute = useTimerStore((state) => Math.floor(state.now.getTime() / 60_000));
  return new Date(minute * 60_000);
}
