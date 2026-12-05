/** Text search through a MongoDB text index; an empty or missing query adds no condition. */
export function textFilter(q: string | undefined): Record<string, unknown> {
  const term = q?.trim();
  return term ? { $text: { $search: term } } : {};
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
