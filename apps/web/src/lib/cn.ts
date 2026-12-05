export type ClassValue = string | false | null | undefined | 0;

/** Joins class names, skipping falsy values: cn('a', isActive && 'b') -> 'a b'. */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(' ');
}
