import { useState } from 'react';
import { History } from 'lucide-react';
import { MOVEMENT_TYPES, type MaterialDto, type StockMovementDto } from '@site/shared';
import {
  Badge,
  Drawer,
  EmptyState,
  ErrorState,
  Pagination,
  Select,
  Skeleton,
} from '@/components/ui';
import { formatDateTime, formatNumber } from '@/lib/format';
import { MOVEMENT_LABELS } from '../labels';
import { useMovementsQuery, useUserNames } from '../queries';

interface LedgerDrawerProps {
  material: MaterialDto;
  onClose: () => void;
}

/** One movement as a compact card: a narrow drawer reads better as a list than as a table. */
function MovementItem({ movement, who }: { movement: StockMovementDto; who: string }) {
  const { label, tone } = MOVEMENT_LABELS[movement.type];
  // ADJUST is the only type whose quantity can be negative, so only it needs an explicit sign.
  const quantity =
    movement.type === 'ADJUST' && movement.quantity > 0
      ? `+${formatNumber(movement.quantity)}`
      : formatNumber(movement.quantity);
  return (
    <li className="rounded-card border bg-surface-raised p-3.5">
      <div className="flex items-center justify-between gap-3">
        <Badge tone={tone}>{label}</Badge>
        <span className="text-lg font-semibold text-ink tabular-nums">{quantity}</span>
      </div>
      <dl className="mt-2.5 grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-xs text-ink-muted">On hand after</dt>
          <dd className="font-medium text-ink tabular-nums">
            {formatNumber(movement.onHandAfter)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-muted">Reserved after</dt>
          <dd className="font-medium text-ink tabular-nums">
            {formatNumber(movement.reservedAfter)}
          </dd>
        </div>
      </dl>
      {movement.reason && <p className="mt-2.5 text-sm text-ink">{movement.reason}</p>}
      <p className="mt-2 text-xs text-ink-muted">
        {who} · {formatDateTime(movement.createdAt)}
      </p>
      {(movement.projectId || movement.requestId) && (
        <p className="mt-1 text-xs break-all text-ink-muted">
          {movement.projectId && <span>Project {movement.projectId}</span>}
          {movement.projectId && movement.requestId && <span> · </span>}
          {movement.requestId && <span>Request {movement.requestId}</span>}
        </p>
      )}
    </li>
  );
}

export function LedgerDrawer({ material, onClose }: LedgerDrawerProps) {
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const movements = useMovementsQuery({ materialId: material.id, type, page });
  const nameOf = useUserNames();

  const rows = movements.data?.data ?? [];

  return (
    <Drawer
      open
      onClose={onClose}
      title="Stock ledger"
      description={`${material.name} (${material.sku}) · every change to the counts, newest first`}
    >
      <div className="mb-4">
        <label htmlFor="ledger-type" className="mb-1.5 block text-sm font-medium text-ink">
          Movement type
        </label>
        <Select
          id="ledger-type"
          value={type}
          onChange={(event) => {
            setType(event.target.value);
            setPage(1);
          }}
        >
          <option value="">All movements</option>
          {MOVEMENT_TYPES.map((value) => (
            <option key={value} value={value}>
              {MOVEMENT_LABELS[value].label}
            </option>
          ))}
        </Select>
      </div>

      {movements.isPending ? (
        <div className="space-y-3" role="status" aria-label="Loading ledger">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-28 w-full" />
          ))}
        </div>
      ) : movements.isError ? (
        <ErrorState
          message="The ledger could not be loaded."
          onRetry={() => void movements.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<History className="size-6" />}
          title="No movements"
          description={
            type ? 'Nothing of this type has happened yet.' : 'Stock changes will be listed here.'
          }
        />
      ) : (
        <div className="space-y-4">
          <ul className="space-y-3">
            {rows.map((movement) => (
              <MovementItem key={movement.id} movement={movement} who={nameOf(movement.actorId)} />
            ))}
          </ul>
          <Pagination
            page={movements.data.page}
            totalPages={movements.data.totalPages}
            total={movements.data.total}
            itemLabel="movements"
            disabled={movements.isPlaceholderData}
            onPageChange={setPage}
          />
        </div>
      )}
    </Drawer>
  );
}
