/** Toggle `id` in the selection. A full selection refuses new ids (no eviction). Never mutates. */
export function toggleCompareSelection(selectedIds, id, max = 2) {
  if (selectedIds.includes(id)) return selectedIds.filter((x) => x !== id);
  if (selectedIds.length < max) return [...selectedIds, id];
  return [...selectedIds];
}

/** Drop ids whose resort is no longer listed. */
export function pruneSelection(selectedIds, resorts) {
  const ids = new Set(resorts.map((r) => r.id));
  return selectedIds.filter((id) => ids.has(id));
}
