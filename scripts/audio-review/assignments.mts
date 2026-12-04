export function indexAssignments(groups: Record<string, string[]>): Record<string, string> {
  const byId = new Map<string, string>();
  for (const [group, ids] of Object.entries(groups)) {
    for (const id of ids) {
      if (byId.has(id)) throw new Error(`Multiple assignments for ${id}`);
      byId.set(id, group);
    }
  }
  return Object.fromEntries(byId);
}
