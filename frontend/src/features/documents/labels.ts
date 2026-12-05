import type { DocumentCategory, DocumentVisibility } from '@site/shared';
import type { Tone } from '@/components/ui';

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  BLUEPRINT: 'Blueprint',
  INVOICE: 'Invoice',
  PHOTO: 'Photo',
  OTHER: 'Other',
};

export const CATEGORY_TONES: Record<DocumentCategory, Tone> = {
  BLUEPRINT: 'info',
  INVOICE: 'warning',
  PHOTO: 'success',
  OTHER: 'neutral',
};

export const VISIBILITY_LABELS: Record<DocumentVisibility, string> = {
  INTERNAL: 'Internal',
  CONTRACTOR: 'Contractors',
};

export const VISIBILITY_TONES: Record<DocumentVisibility, Tone> = {
  INTERNAL: 'neutral',
  CONTRACTOR: 'brand',
};

export const SORT_FIELDS = [
  { value: 'createdAt', label: 'Date uploaded' },
  { value: 'name', label: 'Name' },
  { value: 'size', label: 'Size' },
  { value: 'category', label: 'Category' },
] as const;
