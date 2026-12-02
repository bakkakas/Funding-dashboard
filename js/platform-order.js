export function normalizePlatformOrder(order) {
  if (!Array.isArray(order)) return [];
  return [
    ...new Set(
      order
        .map((name) => (name == null ? null : String(name)))
        .filter((name) => name !== null),
    ),
  ];
}

export function orderPlatformGroups(groups, weights, customOrder = []) {
  const ranked = [...groups].sort((a, b) => {
    const difference =
      (Number(weights.get(b.name)) || 0) - (Number(weights.get(a.name)) || 0);
    return difference || a.name.localeCompare(b.name, "ko");
  });
  const order = normalizePlatformOrder(customOrder);
  if (!order.length) return ranked;
  const byName = new Map(ranked.map((group) => [group.name, group]));
  return [
    ...order.map((name) => byName.get(name)).filter(Boolean),
    ...ranked.filter((group) => !order.includes(group.name)),
  ];
}

export function movePlatform(order, source, target, after = false) {
  const next = normalizePlatformOrder(order).filter((name) => name !== source);
  const targetIndex = next.indexOf(target);
  if (source == null || targetIndex < 0 || source === target)
    return normalizePlatformOrder(order);
  next.splice(targetIndex + (after ? 1 : 0), 0, source);
  return next;
}
