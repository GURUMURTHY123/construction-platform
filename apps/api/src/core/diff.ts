export interface FieldChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

/** The fields (from `fields`) whose values differ between two objects; used for audit trails. */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: readonly string[],
): FieldChange[] {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  return fields
    .filter((field) => !same(before[field], after[field]))
    .map((field) => ({ field, oldValue: before[field], newValue: after[field] }));
}
