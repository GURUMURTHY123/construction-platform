export interface FieldChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

/** The fields (from `fields`) whose values differ between two objects; used for audit trails. */
export function diffFields(
  before: object,
  after: object,
  fields: readonly string[],
): FieldChange[] {
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  return fields
    .filter((field) => !same(b[field], a[field]))
    .map((field) => ({ field, oldValue: b[field], newValue: a[field] }));
}
