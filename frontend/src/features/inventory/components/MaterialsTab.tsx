import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { History, PackagePlus, Package, Pencil, Plus, SlidersHorizontal } from 'lucide-react';
import { MATERIAL_UNITS, type MaterialDto, type MaterialUnit } from '@site/shared';
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  IconButton,
  Pagination,
  ProgressBar,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useSocketEvent } from '@/features/realtime/SocketProvider';
import { cn } from '@/lib/cn';
import { formatCurrency, formatNumber } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { DEFAULT_MATERIAL_SORT, MATERIAL_SORT_OPTIONS, UNIT_LABELS } from '../labels';
import { pageFrom, useUrlListState } from '../list-state';
import { useMaterialsQuery } from '../queries';
import { CreateMaterialModal } from './CreateMaterialModal';
import { EditMaterialModal } from './EditMaterialModal';
import { LedgerDrawer } from './LedgerDrawer';
import { SearchBox } from './SearchBox';
import { AdjustStockModal, ReceiveStockModal } from './StockModals';

const FILTER_KEYS = ['q', 'lowStock', 'unit', 'sort', 'page'] as const;
const COLUMNS = 9;

type Dialog =
  { kind: 'create' } | { kind: 'edit' | 'receive' | 'adjust' | 'ledger'; material: MaterialDto };

/** Reserved vs on hand: the bar fills as more of the shelf is promised to requests. */
function AvailabilityCell({ material }: { material: MaterialDto }) {
  return (
    <div className="min-w-36">
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            'font-semibold tabular-nums',
            material.lowStock ? 'text-warning-ink' : 'text-ink',
          )}
        >
          {formatNumber(material.available)}
        </span>
        {material.lowStock && <Badge tone="warning">Low stock</Badge>}
      </div>
      <ProgressBar
        className="mt-1.5"
        value={material.reserved}
        max={material.onHand}
        tone={material.lowStock ? 'warning' : 'brand'}
        label={`${formatNumber(material.reserved)} of ${formatNumber(material.onHand)} on hand is reserved for ${material.name}`}
      />
    </div>
  );
}

function MaterialsHead({ showActions }: { showActions: boolean }) {
  return (
    <TableHead>
      <tr>
        <TableHeaderCell>SKU</TableHeaderCell>
        <TableHeaderCell>Material</TableHeaderCell>
        <TableHeaderCell>Unit</TableHeaderCell>
        <TableHeaderCell className="text-right">Unit cost</TableHeaderCell>
        <TableHeaderCell className="text-right">On hand</TableHeaderCell>
        <TableHeaderCell className="text-right">Reserved</TableHeaderCell>
        <TableHeaderCell>Available</TableHeaderCell>
        <TableHeaderCell>Supplier</TableHeaderCell>
        <TableHeaderCell>
          <span className={showActions ? undefined : 'sr-only'}>Actions</span>
        </TableHeaderCell>
      </tr>
    </TableHead>
  );
}

function SkeletonRows() {
  return (
    <>
      {[0, 1, 2, 3, 4].map((row) => (
        <TableRow key={row}>
          {Array.from({ length: COLUMNS }, (_, column) => (
            <TableCell key={column}>
              <Skeleton className="h-4 w-full min-w-16" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

export function MaterialsTab() {
  const { can } = useAuth();
  const canManage = can('inventory', 'FULL');
  const queryClient = useQueryClient();
  const { values, update } = useUrlListState(FILTER_KEYS);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const sort = values.sort || DEFAULT_MATERIAL_SORT;
  const materials = useMaterialsQuery({
    page: pageFrom(values.page),
    q: values.q ?? '',
    lowStock: values.lowStock === 'true',
    unit: values.unit ?? '',
    sort,
  });

  // Another user's receipt, adjustment or request changes the numbers on this screen.
  useSocketEvent('material.updated', () =>
    queryClient.invalidateQueries({ queryKey: qk.materials.all }),
  );
  useSocketEvent('materialRequest.created', () =>
    queryClient.invalidateQueries({ queryKey: qk.materials.all }),
  );
  useSocketEvent('materialRequest.updated', () =>
    queryClient.invalidateQueries({ queryKey: qk.materials.all }),
  );

  const hasFilters = Boolean(values.q || values.lowStock || values.unit);
  const rows = materials.data?.data ?? [];
  const close = () => setDialog(null);
  // Dialogs show the freshest copy of the row, so a realtime stock change is visible while they are open.
  const live = (material: MaterialDto) => rows.find((row) => row.id === material.id) ?? material;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox
          className="w-full sm:w-72"
          label="Search materials"
          placeholder="Search by name or SKU"
          value={values.q ?? ''}
          onCommit={(q) => update({ q })}
        />
        <div className="w-full sm:w-44">
          <Select
            aria-label="Filter by unit"
            value={values.unit ?? ''}
            onChange={(event) => update({ unit: event.target.value })}
          >
            <option value="">All units</option>
            {MATERIAL_UNITS.map((unit: MaterialUnit) => (
              <option key={unit} value={unit}>
                {UNIT_LABELS[unit]}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-52">
          <Select
            aria-label="Sort materials"
            value={sort}
            onChange={(event) =>
              update({
                sort: event.target.value === DEFAULT_MATERIAL_SORT ? '' : event.target.value,
              })
            }
          >
            {MATERIAL_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
        <Checkbox
          label="Low stock only"
          checked={values.lowStock === 'true'}
          onChange={(event) => update({ lowStock: event.target.checked ? 'true' : '' })}
        />
        {canManage && (
          <Button
            className="w-full sm:ml-auto sm:w-auto"
            leadingIcon={<Plus className="size-4" />}
            onClick={() => setDialog({ kind: 'create' })}
          >
            New material
          </Button>
        )}
      </div>

      {materials.isPending ? (
        <>
          <p role="status" className="sr-only">
            Loading materials
          </p>
          <Table label="Materials (loading)" aria-busy="true">
            <MaterialsHead showActions={canManage} />
            <TableBody>
              <SkeletonRows />
            </TableBody>
          </Table>
        </>
      ) : materials.isError ? (
        <div className="rounded-card border bg-surface-raised">
          <ErrorState
            message="The materials list could not be loaded."
            onRetry={() => void materials.refetch()}
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-card border bg-surface-raised">
          <EmptyState
            icon={<Package className="size-6" />}
            title={hasFilters ? 'No materials match your filters' : 'No materials yet'}
            description={
              hasFilters
                ? 'Try a different search, or clear the filters to see everything.'
                : canManage
                  ? 'Add your first material to start tracking stock.'
                  : 'Materials will appear here once your inventory manager adds them.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => update({ q: '', lowStock: '', unit: '', sort: '' })}
                >
                  Clear filters
                </Button>
              ) : canManage ? (
                <Button
                  leadingIcon={<Plus className="size-4" />}
                  onClick={() => setDialog({ kind: 'create' })}
                >
                  New material
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <div className={cn('transition-opacity', materials.isPlaceholderData && 'opacity-60')}>
            <Table label="Materials">
              <MaterialsHead showActions={canManage} />
              <TableBody>
                {rows.map((material) => (
                  <TableRow key={material.id}>
                    <TableCell className="font-mono text-xs text-ink-muted">
                      {material.sku}
                    </TableCell>
                    <TableCell className="font-medium">{material.name}</TableCell>
                    <TableCell className="text-ink-muted">{UNIT_LABELS[material.unit]}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(material.unitCost)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(material.onHand)}
                    </TableCell>
                    <TableCell className="text-right text-ink-muted tabular-nums">
                      {formatNumber(material.reserved)}
                    </TableCell>
                    <TableCell>
                      <AvailabilityCell material={material} />
                    </TableCell>
                    <TableCell className="text-ink-muted">{material.supplier || '—'}</TableCell>
                    <TableCell>
                      {canManage && (
                        <div className="flex items-center gap-0.5">
                          <IconButton
                            aria-label={`Edit ${material.name}`}
                            title="Edit"
                            icon={<Pencil className="size-4" />}
                            onClick={() => setDialog({ kind: 'edit', material })}
                          />
                          <IconButton
                            aria-label={`Receive delivery for ${material.name}`}
                            title="Receive delivery"
                            icon={<PackagePlus className="size-4" />}
                            onClick={() => setDialog({ kind: 'receive', material })}
                          />
                          <IconButton
                            aria-label={`Adjust stock for ${material.name}`}
                            title="Adjust stock"
                            icon={<SlidersHorizontal className="size-4" />}
                            onClick={() => setDialog({ kind: 'adjust', material })}
                          />
                          <IconButton
                            aria-label={`Ledger for ${material.name}`}
                            title="Ledger"
                            icon={<History className="size-4" />}
                            onClick={() => setDialog({ kind: 'ledger', material })}
                          />
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination
            page={materials.data.page}
            totalPages={materials.data.totalPages}
            total={materials.data.total}
            itemLabel="materials"
            disabled={materials.isPlaceholderData}
            onPageChange={(page) => update({ page: String(page) })}
          />
        </>
      )}

      {dialog?.kind === 'create' && <CreateMaterialModal onClose={close} />}
      {dialog?.kind === 'edit' && <EditMaterialModal material={dialog.material} onClose={close} />}
      {dialog?.kind === 'receive' && (
        <ReceiveStockModal material={live(dialog.material)} onClose={close} />
      )}
      {dialog?.kind === 'adjust' && (
        <AdjustStockModal material={live(dialog.material)} onClose={close} />
      )}
      {dialog?.kind === 'ledger' && (
        <LedgerDrawer material={live(dialog.material)} onClose={close} />
      )}
    </div>
  );
}
