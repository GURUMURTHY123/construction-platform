import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { TableHeaderCell } from '@/components/ui';

interface SortHeaderProps {
  label: string;
  field: string;
  /** Current sort in the API's "field:direction" form. */
  sort: string;
  onSort: (next: string) => void;
}

/** A column header that sorts when clicked: first ascending, then toggling direction. */
export function SortHeader({ label, field, sort, onSort }: SortHeaderProps) {
  const [activeField, direction] = sort.split(':');
  const active = activeField === field;
  const Icon = !active ? ChevronsUpDown : direction === 'desc' ? ArrowDown : ArrowUp;
  return (
    <TableHeaderCell
      aria-sort={active ? (direction === 'desc' ? 'descending' : 'ascending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onSort(`${field}:${active && direction === 'asc' ? 'desc' : 'asc'}`)}
        className="-mx-1 inline-flex items-center gap-1 rounded-control px-1 py-0.5 uppercase hover:text-ink"
      >
        {label}
        <Icon aria-hidden="true" className="size-3.5" />
        <span className="sr-only">, sort by {label.toLowerCase()}</span>
      </button>
    </TableHeaderCell>
  );
}
