/**
 * Fake phone numbers. The 555-01xx range is reserved for fiction, so none of these can ring a real person.
 */
export function phoneNumber(index: number): string {
  const lastTwoDigits = String((index * 7 + 11) % 100).padStart(2, '0');
  return `+1 (202) 555-01${lastTwoDigits}`;
}
