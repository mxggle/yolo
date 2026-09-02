/**
 * Whether an agent-initiated message may also *interrupt*.
 *
 * W7's constraint, in one function: during Zen focus or Rest a trigger may
 * write to the thread but must not raise a notification. The thread is a place
 * you go and look; a notification is something that comes and gets you, and the
 * whole point of a full-screen focus or a break is that nothing does.
 *
 * Pure, so the rule is asserted directly rather than inferred from a rendered
 * toast.
 */
export type PresenceState = {
  /** Full-screen focus stage is up. */
  focusZen: boolean;
  /** A break is running. */
  resting: boolean;
  /** The break is showing full-screen rather than minimized to its card. */
  restZen: boolean;
};

export function shouldNotifyForTrigger(presence: PresenceState): boolean {
  if (presence.focusZen) return false;
  if (presence.resting) return false; // a break is a break, minimized or not
  if (presence.restZen) return false;
  return true;
}
