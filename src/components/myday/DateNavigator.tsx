import { addDays } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSettingsStore } from "../../stores/settingsStore";
import { parseDateKey, toDateKey } from "../../utils/date";
import { Button } from "../ui/Button";
import { DateField } from "../ui/DateField";
import { IconButton } from "../ui/IconButton";

type DateNavigatorProps = {
  date: string;
  today: string;
  onChange: (date: string) => void;
};

/**
 * Steps through days for the My Day review. "Next" is disabled once the view
 * reaches today — there is no future day to debrief — and the "Today" button
 * only appears once you've wandered off it.
 */
export function DateNavigator({ date, today, onChange }: DateNavigatorProps) {
  const startWeekOnMonday = useSettingsStore(
    (state) => state.settings.startWeekOnMonday
  );
  const isToday = date === today;
  const atFuture = date >= today;

  const go = (delta: number) =>
    onChange(toDateKey(addDays(parseDateKey(date), delta)));

  return (
    <div className="flex items-center gap-1.5">
      {!isToday ? (
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange(today)}>
          Today
        </Button>
      ) : null}
      <div className="flex items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5 shadow-xs">
        <IconButton
          icon={ChevronLeft}
          label="Previous day"
          size="sm"
          onClick={() => go(-1)}
        />
        {/* The field carries the weekday itself, so the arrows don't need a
            separate caption beside them. */}
        <DateField
          value={date}
          onChange={(next) => {
            if (next) onChange(next > today ? today : next);
          }}
          label="Pick a day to review"
          size="sm"
          startWeekOnMonday={startWeekOnMonday}
          className="border-transparent bg-transparent shadow-none"
        />
        <IconButton
          icon={ChevronRight}
          label="Next day"
          size="sm"
          disabled={atFuture}
          onClick={() => go(1)}
        />
      </div>
    </div>
  );
}
