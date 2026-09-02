import {
  CalendarDays,
  Columns3,
  LayoutGrid,
  Package,
  Rows3,
  Search,
  Table2,
  X
} from "lucide-react";
import type { ReactNode } from "react";
import type { Category, TaskPriority } from "../../types";
import {
  hasActiveBacklogFilters,
  type BacklogFilters,
  type BacklogGroupBy,
  type BacklogSortBy,
  type BacklogViewMode
} from "../../utils/backlogView";
import { cn } from "../../utils/cn";
import { PRIORITY_LABEL, PRIORITY_ORDER } from "../../utils/taskLabels";
import { Button } from "../ui/Button";
import { CategoryDot } from "../ui/CategoryDot";
import { Input } from "../ui/Field";
import { SegmentedControl } from "../ui/SegmentedControl";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu";
import { surfaceCard } from "../ui/Card";


const SORT_OPTIONS: SelectOption<BacklogSortBy>[] = [
  { value: "priority", label: "Priority" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "shortest", label: "Shortest" },
  { value: "date", label: "Due date" }
];

const GROUP_OPTIONS: SelectOption<BacklogGroupBy>[] = [
  { value: "none", label: "None" },
  { value: "category", label: "Category" },
  { value: "priority", label: "Priority" },
  { value: "date", label: "Date" }
];

const PRIORITY_OPTIONS: SelectOption<TaskPriority | "all">[] = [
  { value: "all", label: "All priorities" },
  ...PRIORITY_ORDER.map((priority) => ({
    value: priority,
    label: PRIORITY_LABEL[priority]
  }))
];

type BacklogToolbarProps = {
  filters: BacklogFilters;
  onFiltersChange: (patch: Partial<BacklogFilters>) => void;
  viewMode: BacklogViewMode;
  groupBy: BacklogGroupBy;
  sortBy: BacklogSortBy;
  onViewChange: (patch: {
    viewMode?: BacklogViewMode;
    groupBy?: BacklogGroupBy;
    sortBy?: BacklogSortBy;
  }) => void;
  categories: Category[];
  shownCount: number;
  totalCount: number;
};

/**
 * One bar, two bands: *what you're looking at* on top and *how it's arranged*
 * underneath. Every control is the same height and shares the bar's surface,
 * so the page reads as a single instrument instead of a stack of loose widgets.
 */
export function BacklogToolbar({
  filters,
  onFiltersChange,
  viewMode,
  groupBy,
  sortBy,
  onViewChange,
  categories,
  shownCount,
  totalCount
}: BacklogToolbarProps) {
  const filtersActive = hasActiveBacklogFilters(filters);

  const categoryOptions: SelectOption<string>[] = [
    { value: "all", label: "All categories" },
    ...categories.map((category) => ({
      value: category.id,
      label: category.name,
      adornment: <CategoryDot color={category.color} />
    }))
  ];

  return (
    <div className={`${surfaceCard}`}>
      <div className="flex flex-wrap items-center gap-2 px-2.5 py-2">
        <SegmentedControl
          size="sm"
          value={filters.scope}
          onChange={(scope) => onFiltersChange({ scope })}
          segments={[
            { value: "all", label: "All" },
            { value: "backlog", label: "Backlog", icon: Package },
            { value: "scheduled", label: "Scheduled", icon: CalendarDays }
          ]}
        />

        <div className="relative ml-1 min-w-[160px] flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <Input
            value={filters.search}
            onChange={(event) => onFiltersChange({ search: event.target.value })}
            placeholder="Search tasks…"
            aria-label="Search backlog tasks"
            className="h-8 pl-8 text-xs"
          />
        </div>

        <SelectMenu
          size="sm"
          fitContent
          label="Filter by category"
          value={filters.categoryId}
          onChange={(categoryId) => onFiltersChange({ categoryId })}
          options={categoryOptions}
          className={cn(filters.categoryId !== "all" && "border-primary/60")}
        />
        <SelectMenu
          size="sm"
          fitContent
          label="Filter by priority"
          value={filters.priority}
          onChange={(priority) => onFiltersChange({ priority })}
          options={PRIORITY_OPTIONS}
          className={cn(filters.priority !== "all" && "border-primary/60")}
        />

        {filtersActive ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              onFiltersChange({ search: "", categoryId: "all", priority: "all" })
            }
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-2.5 py-2">
        <span className="pl-1 text-xs tabular-nums text-muted-foreground">
          {filtersActive || filters.scope !== "all"
            ? `${shownCount} of ${totalCount} shown`
            : `${totalCount} ${totalCount === 1 ? "task" : "tasks"}`}
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          <LabeledControl label="Group">
            <SelectMenu
              size="sm"
              fitContent
              label="Group tasks by"
              value={groupBy}
              onChange={(value) => onViewChange({ groupBy: value })}
              options={GROUP_OPTIONS}
            />
          </LabeledControl>
          <LabeledControl label="Sort">
            <SelectMenu
              size="sm"
              fitContent
              label="Sort tasks by"
              value={sortBy}
              onChange={(value) => onViewChange({ sortBy: value })}
              options={SORT_OPTIONS}
            />
          </LabeledControl>
          <SegmentedControl
            size="sm"
            value={viewMode}
            onChange={(mode) => onViewChange({ viewMode: mode })}
            segments={[
              { value: "cards", label: "Cards", icon: LayoutGrid },
              { value: "list", label: "List", icon: Rows3 },
              { value: "board", label: "Board", icon: Columns3 },
              { value: "table", label: "Table", icon: Table2 }
            ]}
          />
        </div>
      </div>
    </div>
  );
}

/** A control that needs a word in front of it to be readable out of context. */
function LabeledControl({
  label,
  children
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-micro font-semibold uppercase text-subtle">{label}</span>
      {children}
    </div>
  );
}
