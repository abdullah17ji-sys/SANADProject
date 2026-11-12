/** Both drag and button moves submit the same complete ordered-ID list. */
export function moveMaterialIds(ids, sourceId, targetId) {
  const from = ids.indexOf(sourceId);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, sourceId);
  return next;
}

/** Optimism holds only until fresh server props arrive; never copy metadata. */
export function materialListItems(materials, optimisticOrder) {
  if (!optimisticOrder || optimisticOrder.source !== materials)
    return materials;
  const byId = new Map(materials.map((material) => [material.id, material]));
  return optimisticOrder.ids.map((id) => byId.get(id));
}
