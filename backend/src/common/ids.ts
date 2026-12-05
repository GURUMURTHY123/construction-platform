const OBJECT_ID = /^[0-9a-f]{24}$/i;

/** Strict 24-hex check (Mongoose's own isValid also accepts any 12-character string). */
export function isValidId(value: unknown): value is string {
  return typeof value === 'string' && OBJECT_ID.test(value);
}
