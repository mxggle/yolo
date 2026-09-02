import { useEffect, useMemo, useState } from "react";
import { debriefRepository } from "../../db/debriefRepository";
import {
  buildThreadItems,
  groupThreadItems,
  type ThreadGroup
} from "../../services/ai/assistant/threadItems";
import { useAssistantStore } from "../../stores/assistantStore";
import { useRestStore } from "../../stores/restStore";
import { useTaskStore } from "../../stores/taskStore";
import { useTimerStore } from "../../stores/timerStore";
import { startOfDateKey, toDateKey } from "../../utils/date";
import { useDayBriefing } from "./useDayBriefing";

/**
 * The thread's contents: the conversation *and* the day (W5).
 *
 * All four sources are already in stores or on disk — task lifecycle events,
 * rest sessions, the deterministic day briefing, and the day's debrief — so
 * this hook only gathers them and hands them to the pure merge. Everything that
 * decides *order* lives in `threadItems.ts` where it can be tested.
 *
 * The system half needs no API key, which is the point: with no key configured
 * the thread is still a complete timeline of the day.
 */
export function useThreadItems(): ThreadGroup[] {
  const messages = useAssistantStore((state) => state.messages);
  const events = useTaskStore((state) => state.todayTimelineEvents);
  const restSessions = useRestStore((state) => state.todayRestSessions);
  const now = useTimerStore((state) => state.now);
  const briefing = useDayBriefing();

  // `now` ticks only while a timer runs; the date key is what matters here, and
  // deriving it from the ticker means a rollover mid-session is picked up.
  const today = toDateKey(now);
  const debrief = useTodayDebrief(today, messages.length);

  return useMemo(() => {
    const hasDay = messages.length + events.length + restSessions.length > 0;
    return groupThreadItems(
      buildThreadItems({
        messages,
        events,
        restSessions,
        // The day-opening line only earns its place once the day has something
        // in it; on an empty thread the empty state says more.
        briefing: hasDay
          ? { date: today, at: startOfDateKey(today).toISOString(), briefing }
          : null,
        debrief: debrief ? { date: today, at: debrief.at, content: debrief.content } : null
      })
    );
  }, [messages, events, restSessions, briefing, debrief, today]);
}

/**
 * Today's debrief, if one has been written.
 *
 * It is produced elsewhere (the scheduled runner, or My Day), so there is no
 * event to subscribe to. Re-reading on day change, on new messages, and when
 * the window regains focus covers every way it can appear while the thread is
 * open, at the cost of one indexed lookup on a one-row-per-day table.
 */
function useTodayDebrief(today: string, messageCount: number): { at: string; content: string } | null {
  const [debrief, setDebrief] = useState<{ at: string; content: string } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const row = await debriefRepository.getForDate(today);
        if (cancelled) return;
        setDebrief(row ? { at: row.updated_at ?? row.created_at, content: row.content } : null);
      } catch {
        if (!cancelled) setDebrief(null); // no database (or no debrief) — the rest of the thread stands
      }
    }

    void load();
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", load);
    };
  }, [today, messageCount]);

  return debrief;
}
