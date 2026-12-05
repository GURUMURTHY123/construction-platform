/**
 * Would giving `taskId` the prerequisites `newDeps` create a cycle? A cycle exists when one of the new
 * prerequisites can already reach `taskId` by following its own prerequisites.
 * `getDeps` returns a task's current prerequisites (a project's whole graph is loaded once by the caller).
 */
export function wouldCreateCycle(
  taskId: string,
  newDeps: readonly string[],
  getDeps: (id: string) => readonly string[],
): boolean {
  const seen = new Set<string>();
  const stack = [...newDeps];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === taskId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    stack.push(...getDeps(current));
  }
  return false;
}
