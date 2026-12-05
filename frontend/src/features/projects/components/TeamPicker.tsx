import { useId, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { PROJECT_ROLES, ROLE_LABELS, type ProjectRole, type RoleKey } from '@site/shared';
import { Badge, Checkbox, Input, Select } from '@/components/ui';
import type { TeamEntry } from '../project-form';
import { PROJECT_ROLE_LABELS } from '../status';

export interface TeamOption {
  id: string;
  name: string;
  roleKey: string;
}

interface TeamPickerProps {
  /** Label for the whole group, announced by screen readers. */
  label: string;
  options: TeamOption[];
  value: TeamEntry[];
  onChange: (next: TeamEntry[]) => void;
  disabled?: boolean;
}

/** Site engineers join as engineers; everyone else who can be on a team manages. */
function defaultProjectRole(roleKey: string): ProjectRole {
  return roleKey === 'SITE_ENGINEER' ? 'ENGINEER' : 'MANAGER';
}

/**
 * A checklist of people with a role picker for each person who is ticked. Used by the "New project"
 * and "Manage team" dialogs; the parent owns the selected list.
 */
export function TeamPicker({ label, options, value, onChange, disabled }: TeamPickerProps) {
  const [filter, setFilter] = useState('');
  const groupId = useId();
  const selected = useMemo(() => new Map(value.map((entry) => [entry.userId, entry])), [value]);

  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase();
    return term ? options.filter((option) => option.name.toLowerCase().includes(term)) : options;
  }, [options, filter]);

  const toggle = (option: TeamOption, checked: boolean) => {
    if (checked) {
      onChange([...value, { userId: option.id, projectRole: defaultProjectRole(option.roleKey) }]);
    } else {
      onChange(value.filter((entry) => entry.userId !== option.id));
    }
  };

  const setRole = (userId: string, projectRole: ProjectRole) =>
    onChange(value.map((entry) => (entry.userId === userId ? { ...entry, projectRole } : entry)));

  return (
    <div role="group" aria-labelledby={groupId} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span id={groupId} className="text-sm font-medium text-ink">
          {label}
        </span>
        <span className="text-xs text-ink-muted">{value.length} selected</span>
      </div>
      <Input
        aria-label={`Filter ${label.toLowerCase()}`}
        placeholder="Filter people by name"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        leading={<Search className="size-4" />}
        disabled={disabled}
      />
      <ul className="max-h-60 divide-y divide-border overflow-y-auto rounded-control border">
        {visible.length === 0 && (
          <li className="px-3 py-4 text-center text-sm text-ink-muted">
            {options.length === 0 ? 'No people available to add.' : 'Nobody matches that filter.'}
          </li>
        )}
        {visible.map((option) => {
          const entry = selected.get(option.id);
          return (
            <li
              key={option.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Checkbox
                  label={option.name}
                  checked={Boolean(entry)}
                  disabled={disabled}
                  onChange={(event) => toggle(option, event.target.checked)}
                />
                <Badge className="hidden sm:inline-flex">
                  {ROLE_LABELS[option.roleKey as RoleKey] ?? option.roleKey}
                </Badge>
              </div>
              {entry && (
                <div className="w-36">
                  <Select
                    aria-label={`Project role for ${option.name}`}
                    value={entry.projectRole}
                    disabled={disabled}
                    onChange={(event) => setRole(option.id, event.target.value as ProjectRole)}
                  >
                    {PROJECT_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {PROJECT_ROLE_LABELS[role]}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
