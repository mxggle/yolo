import { format } from "date-fns";
import { ArrowRight, Hourglass, Pencil } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import { useUiStore } from "../../stores/uiStore";
import {
  loadLifeWeekFocus,
  peakDay,
  type LifeWeekFocus
} from "../../services/lifeService";
import { toDateKey } from "../../utils/date";
import { formatDurationCompact } from "../../utils/duration";
import { computeLifeProgress, weekRange } from "../../utils/lifeWeeks";
import { Button } from "../ui/Button";
import { CategoryDot } from "../ui/CategoryDot";
import { PageHeader } from "../ui/PageHeader";
import { Skeleton } from "../ui/Skeleton";
import { LifeSetup } from "./LifeSetup";
import { LifeWeeksGrid } from "./LifeWeeksGrid";
import { surfaceCard } from "../ui/Card";

export type LifeNavTarget = "today" | "history" | "plan";

type LifePageProps = {
  onNavigate?: (route: LifeNavTarget) => void;
};

const EMPTY_FOCUS: LifeWeekFocus = { byWeek: new Map(), maxSeconds: 0 };

export function LifePage({ onNavigate }: LifePageProps) {
  const settings = useSettingsStore((state) => state.settings);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const setSelectedDate = useTaskStore((state) => state.setSelectedDate);
  const addToast = useUiStore((state) => state.addToast);
  const { birthDate, lifeExpectancyYears } = settings;

  const [editing, setEditing] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [hoveredWeek, setHoveredWeek] = useState<number | null>(null);

  const progress = useMemo(
    () => computeLifeProgress(birthDate, lifeExpectancyYears),
    [birthDate, lifeExpectancyYears]
  );

  // Pull real tracked focus onto the grid (re-runs whenever this page mounts).
  const focusResource = useAsyncResource<LifeWeekFocus>(
    () => loadLifeWeekFocus(birthDate),
    EMPTY_FOCUS,
    [birthDate, progress],
    {
      enabled: Boolean(progress),
      onError: (error) => {
        console.error("Failed to load life focus", error);
        addToast({
          kind: "error",
          title: "Couldn't load your focus history",
          description: "The grid is showing without tracked focus. Try again."
        });
      }
    }
  );
  const focus = focusResource.data;

  async function handleSave(nextDate: string, nextYears: number) {
    if (nextDate !== birthDate) await updateSetting("birthDate", nextDate);
    if (nextYears !== lifeExpectancyYears) {
      await updateSetting("lifeExpectancyYears", nextYears);
    }
    setSelectedWeek(null);
    setEditing(false);
  }

  function inspectInHistory(weekIndex: number) {
    const week = focus.byWeek.get(weekIndex);
    const range = weekRange(birthDate, weekIndex);
    const day = peakDay(week) ?? (range ? toDateKey(range.start) : toDateKey());
    void setSelectedDate(day);
    onNavigate?.("history");
  }

  // First run (or invalid stored data): collect the inputs first.
  if (!progress) {
    return (
      <div className="h-full overflow-y-auto px-6 py-7">
        <div className="mx-auto max-w-2xl">
          <PageHeader
            icon={Hourglass}
            eyebrow="Memento Mori"
            title="Your life in weeks"
            description="Set your details to see every week of your life as a grid."
          />
          <section className={`${surfaceCard} p-5`}>
            <LifeSetup
              birthDate={birthDate}
              lifeExpectancyYears={lifeExpectancyYears}
              onSave={handleSave}
            />
          </section>
        </div>
      </div>
    );
  }

  const defaultWeek =
    progress.currentWeekIndex >= 0
      ? progress.currentWeekIndex
      : Math.max(0, progress.weeksLived - 1);
  const activeWeek = hoveredWeek ?? selectedWeek ?? defaultWeek;

  return (
    // `@container`: the grid/aside split below reflows against this column, not
    // the window — the canvas sits beside the thread, so a 1400px window can
    // still leave this page ~500px wide.
    <div className="@container flex h-full flex-col px-6 py-5">
      <PageHeader
        icon={Hourglass}
        eyebrow="Memento Mori"
        title="Your life in weeks"
        actions={
          <Button variant="secondary" size="sm" onClick={() => setEditing((value) => !value)}>
            <Pencil className="h-3.5 w-3.5" />
            Adjust
          </Button>
        }
      />

      {editing ? (
        <section className={`mb-4 ${surfaceCard} p-5`}>
          <LifeSetup
            birthDate={birthDate}
            lifeExpectancyYears={lifeExpectancyYears}
            submitLabel="Save"
            onSave={handleSave}
            onCancel={() => setEditing(false)}
          />
        </section>
      ) : null}

      {/* Side by side only while the column can hold both: the fixed 300px
          aside plus a grid narrow enough to need panning is worse than reading
          them one under the other, so below that the pair stacks and this
          wrapper becomes the page's scroll container. */}
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto @[780px]:flex-row @[780px]:overflow-hidden">
        {/* The grid */}
        <section
          className={`flex min-h-[360px] min-w-0 flex-1 flex-col ${surfaceCard} p-4 @[780px]:min-h-0`}
        >
          <div className="min-h-0 flex-1">
            <LifeWeeksGrid
              birthDate={birthDate}
              lifeExpectancyYears={lifeExpectancyYears}
              weeksLived={progress.weeksLived}
              currentWeekIndex={progress.currentWeekIndex}
              selectedWeek={selectedWeek}
              focusByWeek={focus.byWeek}
              maxFocusSeconds={focus.maxSeconds}
              onSelectWeek={setSelectedWeek}
              onHoverWeek={setHoveredWeek}
            />
          </div>
        </section>

        {/* Context + inspector. Both cards run the same rhythm — a micro-caps
            heading with a tabular counterweight, a rule, then the content —
            so the column reads as one panel split in two. Full width when the
            pair is stacked; it only scrolls on its own once it is a column. */}
        <aside className="flex w-full shrink-0 flex-col gap-4 @[780px]:w-[300px] @[780px]:overflow-y-auto">
          <AsideCard
            title="Weeks"
            meta={`Age ${progress.ageYears}`}
          >
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Lived" value={progress.weeksLived.toLocaleString()} />
              <Stat
                label="Left"
                value={progress.weeksRemaining.toLocaleString()}
                accent
              />
              <Stat label="Spent" value={`${progress.percentLived.toFixed(1)}%`} />
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="yolo-brand-gradient h-full rounded-full bg-primary transition-[width] duration-normal"
                style={{ width: `${progress.percentLived}%` }}
              />
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
              About{" "}
              <span className="font-semibold text-foreground">
                {progress.yearsRemaining}
              </span>{" "}
              {progress.yearsRemaining === 1 ? "year" : "years"} left. Don't waste
              the squares.
            </p>
          </AsideCard>

          <WeekInspector
            birthDate={birthDate}
            weekIndex={activeWeek}
            currentWeekIndex={progress.currentWeekIndex}
            weeksLived={progress.weeksLived}
            focus={focus}
            focusLoading={focusResource.loading}
            onOpenToday={() => onNavigate?.("today")}
            onInspectHistory={() => inspectInHistory(activeWeek)}
          />
        </aside>
      </div>
    </div>
  );
}

function WeekInspector({
  birthDate,
  weekIndex,
  currentWeekIndex,
  weeksLived,
  focus,
  focusLoading,
  onOpenToday,
  onInspectHistory
}: {
  birthDate: string;
  weekIndex: number;
  currentWeekIndex: number;
  weeksLived: number;
  focus: LifeWeekFocus;
  focusLoading: boolean;
  onOpenToday: () => void;
  onInspectHistory: () => void;
}) {
  const range = weekRange(birthDate, weekIndex);
  if (!range) return null;

  const isCurrent = weekIndex === currentWeekIndex;
  const isPast = !isCurrent && weekIndex < weeksLived;
  const inclusiveEnd = new Date(range.end.getTime() - 1);
  const week = focus.byWeek.get(weekIndex);

  const distance =
    currentWeekIndex >= 0 ? Math.abs(weekIndex - currentWeekIndex) : 0;
  const status = isCurrent
    ? "This week"
    : isPast
      ? `${distance} ${distance === 1 ? "week" : "weeks"} ago`
      : `In ${distance} ${distance === 1 ? "week" : "weeks"}`;

  return (
    <AsideCard title={status} meta={`Week ${weekIndex + 1} · age ${Math.floor(weekIndex / 52)}`}>
      <div className="text-sm font-medium text-foreground">
        {format(range.start, "MMM d")} – {format(inclusiveEnd, "MMM d, yyyy")}
      </div>

      {/* Real tracked focus for this week */}
      <div className="mt-3">
        {focusLoading ? (
          <div className="grid gap-2">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        ) : week ? (
          <div className="grid gap-2">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-muted-foreground">Focus logged</span>
              <span className="text-lg font-semibold tabular-nums text-foreground">
                {formatDurationCompact(week.seconds)}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              {week.sessions} {week.sessions === 1 ? "session" : "sessions"}
            </div>
            {week.categories.length > 0 ? (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {week.categories.slice(0, 3).map((category) => (
                  <span
                    key={category.name}
                    className="flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                  >
                    <CategoryDot color={category.color} className="h-1.5 w-1.5" />
                    {category.name}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {isCurrent
              ? "No focus tracked yet this week. Make it count."
              : isPast
                ? "No focus tracked these days."
                : "Not here yet — what will you make of it?"}
          </p>
        )}
      </div>

      {/* Connection to the rest of the app */}
      {isCurrent ? (
        <Button size="sm" className="mt-3 w-full" onClick={onOpenToday}>
          Open Today
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      ) : isPast ? (
        <Button
          size="sm"
          variant="secondary"
          className="mt-3 w-full"
          onClick={onInspectHistory}
        >
          Inspect in History
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      ) : null}
    </AsideCard>
  );
}

/**
 * The one card shape the side column uses. Everything in here is "a heading, a
 * counterweight, then content", which is what keeps two unrelated panels from
 * reading as two unrelated designs.
 */
function AsideCard({
  title,
  meta,
  children
}: {
  title: string;
  meta?: string;
  children: ReactNode;
}) {
  return (
    <section className={`${surfaceCard} p-4`}>
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-border pb-2.5">
        <h2 className="text-micro font-semibold uppercase text-muted-foreground">
          {title}
        </h2>
        {meta ? (
          <span className="text-xs tabular-nums text-subtle">{meta}</span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Stat({
  label,
  value,
  accent = false
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div>
      <div className="text-micro font-semibold uppercase text-muted-foreground">
        {label}
      </div>
      <div
        className={`mt-0.5 text-base font-semibold tabular-nums ${
          accent ? "text-primary" : "text-foreground"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
