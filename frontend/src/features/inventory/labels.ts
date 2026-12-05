import type { MaterialRequestStatus, MaterialUnit, MovementType } from '@site/shared';
import type { Tone } from '@/components/ui';

export const UNIT_LABELS: Record<MaterialUnit, string> = {
  PIECE: 'Piece',
  METER: 'Meter',
  FEET: 'Feet',
  ROLL: 'Roll',
  LITER: 'Liter',
  KILOGRAM: 'Kilogram',
  BAG: 'Bag',
  BOX: 'Box',
  PACK: 'Pack',
  SHEET: 'Sheet',
  SQUARE_FEET: 'Square feet',
  CUBIC_FEET: 'Cubic feet',
  CAN: 'Can',
  TUBE: 'Tube',
  OTHER: 'Other',
};

export const REQUEST_STATUS_LABELS: Record<MaterialRequestStatus, { label: string; tone: Tone }> = {
  PENDING: { label: 'Pending', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'info' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  ISSUED: { label: 'Issued', tone: 'success' },
};

export const MOVEMENT_LABELS: Record<MovementType, { label: string; tone: Tone }> = {
  RESERVE: { label: 'Reserve', tone: 'info' },
  RELEASE: { label: 'Release', tone: 'neutral' },
  ISSUE: { label: 'Issue', tone: 'brand' },
  ADJUST: { label: 'Adjust', tone: 'warning' },
  RECEIPT: { label: 'Receipt', tone: 'success' },
};

/** Sort choices for the materials table: the value is sent as `?sort=`. */
export const MATERIAL_SORT_OPTIONS = [
  { value: 'name:asc', label: 'Name (A to Z)' },
  { value: 'name:desc', label: 'Name (Z to A)' },
  { value: 'sku:asc', label: 'SKU (A to Z)' },
  { value: 'unitCost:asc', label: 'Unit cost (low to high)' },
  { value: 'unitCost:desc', label: 'Unit cost (high to low)' },
  { value: 'onHand:asc', label: 'On hand (low to high)' },
  { value: 'onHand:desc', label: 'On hand (high to low)' },
  { value: 'createdAt:desc', label: 'Newest first' },
] as const;

export const DEFAULT_MATERIAL_SORT = 'name:asc';
