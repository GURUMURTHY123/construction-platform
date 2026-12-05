import { ACCESS_LEVELS, type AccessLevel, type ModuleName, type PermissionMap } from '@site/shared';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { LEVEL_INFO, MATRIX_MODULES, MODULE_INFO } from '../permission-labels';

interface PermissionMatrixProps {
  value: PermissionMap;
  onChange: (module: ModuleName, level: AccessLevel) => void;
  readOnly?: boolean;
}

/** What each level means, in plain words. Shown above the matrix so nobody has to guess. */
function Legend() {
  return (
    <dl className="grid gap-x-6 gap-y-2 rounded-control bg-surface-sunken p-3 text-sm sm:grid-cols-2">
      {ACCESS_LEVELS.map((level) => (
        <div key={level}>
          <dt className="inline font-semibold text-ink">{LEVEL_INFO[level].label}: </dt>
          <dd className="inline text-ink-muted">{LEVEL_INFO[level].meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * One segmented control per module. Each is a group of native radio buttons, so arrow keys,
 * Tab and screen readers work without any custom keyboard code.
 */
function LevelControl({
  module,
  value,
  onChange,
  disabled,
}: {
  module: ModuleName;
  value: AccessLevel;
  onChange: (level: AccessLevel) => void;
  disabled: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={MODULE_INFO[module].label}
      className="inline-flex rounded-control border bg-surface-sunken p-0.5"
    >
      {ACCESS_LEVELS.map((level) => (
        <label
          key={level}
          className={cn(
            'cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors select-none',
            'hover:text-ink has-checked:bg-brand has-checked:text-brand-ink has-checked:shadow-xs',
            'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
            disabled && 'cursor-not-allowed opacity-60 hover:text-ink-muted',
          )}
        >
          <input
            type="radio"
            className="sr-only"
            name={`permission-${module}`}
            value={level}
            checked={value === level}
            disabled={disabled}
            onChange={() => onChange(level)}
          />
          {LEVEL_INFO[level].label}
        </label>
      ))}
    </div>
  );
}

export function PermissionMatrix({ value, onChange, readOnly = false }: PermissionMatrixProps) {
  return (
    <div className="flex flex-col gap-3">
      <Legend />
      <ul className="divide-y divide-border rounded-control border">
        {MATRIX_MODULES.map((module) => {
          const platformOnly = module === 'organizations';
          return (
            <li
              key={module}
              className="grid gap-2 px-3 py-3 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-medium text-ink">
                  {MODULE_INFO[module].label}
                  {platformOnly && <Badge>Platform only</Badge>}
                </p>
                <p className="text-sm text-ink-muted">{MODULE_INFO[module].description}</p>
              </div>
              <LevelControl
                module={module}
                // Organizations are managed by the platform, so a role can never hold access to it.
                value={platformOnly ? 'NONE' : value[module]}
                onChange={(level) => onChange(module, level)}
                disabled={readOnly || platformOnly}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
