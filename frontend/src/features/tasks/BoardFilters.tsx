import type { ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { TASK_PRIORITIES, type ProjectMemberDto } from '@site/shared';
import { Button, Input, Select } from '@/components/ui';
import { cn } from '@/lib/cn';
import { isTaskPriority } from './board-logic';
import { TASK_PRIORITY_LABELS } from '@/lib/task-labels';

interface BoardFiltersProps {
  /** What is typed in the search box (the URL only changes after the debounce). */
  search: string;
  onSearchChange: (value: string) => void;
  assignee: string;
  priority: string;
  mine: boolean;
  members: ProjectMemberDto[] | undefined;
  /** Contractors only ever see their own tasks, so assignee filters would be meaningless. */
  showPeopleFilters: boolean;
  /** Search request in flight: shown as a quiet hint, never a blocking spinner. */
  searching: boolean;
  onChange: (patch: { assignee?: string; priority?: string; mine?: boolean }) => void;
  onClear: () => void;
  /** Buttons at the end of the bar, such as "New task". */
  actions?: ReactNode;
}

/** The filter bar above the board. Its values live in the URL, so a filtered board can be shared. */
export function BoardFilters({
  search,
  onSearchChange,
  assignee,
  priority,
  mine,
  members,
  showPeopleFilters,
  searching,
  onChange,
  onClear,
  actions,
}: BoardFiltersProps) {
  const active = Boolean(search || assignee || priority || mine);
  return (
    <div role="search" aria-label="Filter tasks" className="mb-4 flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1 basis-56">
        <label htmlFor="board-search" className="sr-only">
          Search tasks
        </label>
        <Input
          id="board-search"
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search tasks"
          leading={<Search aria-hidden="true" className="size-4" />}
          maxLength={100}
        />
      </div>

      {showPeopleFilters && (
        <div className="w-full sm:w-48">
          <label htmlFor="board-assignee" className="sr-only">
            Assignee
          </label>
          <Select
            id="board-assignee"
            value={assignee}
            onChange={(event) => onChange({ assignee: event.target.value })}
          >
            <option value="">All assignees</option>
            <option value="unassigned">Unassigned</option>
            {members?.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </Select>
        </div>
      )}

      <div className="w-full sm:w-40">
        <label htmlFor="board-priority" className="sr-only">
          Priority
        </label>
        <Select
          id="board-priority"
          value={isTaskPriority(priority) ? priority : ''}
          onChange={(event) => onChange({ priority: event.target.value })}
        >
          <option value="">All priorities</option>
          {TASK_PRIORITIES.map((value) => (
            <option key={value} value={value}>
              {TASK_PRIORITY_LABELS[value]}
            </option>
          ))}
        </Select>
      </div>

      {showPeopleFilters && (
        <button
          type="button"
          aria-pressed={mine}
          onClick={() => onChange({ mine: !mine })}
          className={cn(
            'inline-flex min-h-10 items-center rounded-control border px-3.5 text-sm font-medium transition-colors',
            mine
              ? 'border-brand bg-brand-soft text-brand-strong'
              : 'border-border-strong bg-surface-raised text-ink hover:bg-surface-sunken',
          )}
        >
          Only mine
        </button>
      )}

      {active && (
        <Button
          variant="ghost"
          onClick={onClear}
          leadingIcon={<X aria-hidden="true" className="size-4" />}
        >
          Clear filters
        </Button>
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {searching ? 'Searching' : ''}
      </span>
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  );
}
