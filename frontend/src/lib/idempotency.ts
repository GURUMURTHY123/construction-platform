/**
 * A fresh UUID for the Idempotency-Key header (one per user action, reused if that action is retried).
 * `crypto.randomUUID` only exists in secure contexts (https or localhost), so plain http needs the fallback.
 */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
