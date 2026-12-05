import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { TableHeaderCell } from '@/components/ui';
import { cn } from '@/lib/cn';

interface SortHeaderProps {
  label: string;
  /** API field name, sent as `sort=<field>:<asc|desc>`. */
  field: string;
  /** Current sort in the API's own format, e.g. "name:asc". */
  sort: string;
  /** The first click sorts descending for fields where "biggest or newest first" is expected. */
  firstDirection?: 'asc' | 'desc';
  onSort: (sort: string) => void;
  className?: string;
}

/** A table header that is a real button, so sorting works with the keyboard and screen readers. */
export function SortHeader({
  label,
  field,
  sort,
  firstDirection = 'asc',
  onSort,
  className,
}: SortHeaderProps) {
  const [activeField, activeDirection] = sort.split(':');
  const active = activeField === field;
  const next = active ? (activeDirection === 'asc' ? 'desc' : 'asc') : firstDirection;
  const Icon = !active ? ArrowUpDown : activeDirection === 'asc' ? ArrowUp : ArrowDown;

  return (
    <TableHeaderCell
      aria-sort={active ? (activeDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={className}
    >
      <button
        type="button"
        onClick={() => onSort(`${field}:${next}`)}
        className={cn(
          '-mx-1 inline-flex items-center gap-1 rounded-sm px-1 uppercase hover:text-ink',
          active && 'text-ink',
        )}
      >
        {label}
        <Icon className="size-3.5" aria-hidden="true" />
        <span className="sr-only">
          {active
            ? `, sorted ${activeDirection === 'asc' ? 'ascending' : 'descending'}`
            : ', not sorted'}
        </span>
      </button>
    </TableHeaderCell>
  );
}
