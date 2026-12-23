export function diffSnapshots(before, after) {
  const flatten = (node) => {
    const result = new Map();
    function visit({ children, ...n }, parent, index) {
      if (n.truncated) throw Error('Truncated snapshot. Pick a smaller root.');
      result.set(n.id, { ...n, parent, index });
      (children || []).forEach((child, i) => visit(child, n.id, i));
    }
    visit(node, null, 0);
    return result;
  };
  if (before.root.id !== after.root.id) throw Error('Choose the same snapshot root');
  const a = flatten(before.root),
    b = flatten(after.root);
  const added = [],
    removed = [],
    changed = [];
  for (const [id, n] of b) {
    if (!a.has(id)) {
      added.push(n);
      continue;
    }
    const prev = a.get(id);
    const fields = [...new Set([...Object.keys(n), ...Object.keys(prev)])].filter(
      (k) => JSON.stringify(prev[k]) !== JSON.stringify(n[k]),
    );
    if (fields.length) changed.push({ id, fields, before: prev, after: n });
  }
  for (const [id, n] of a) if (!b.has(id)) removed.push(n);
  return { added, removed, changed };
}
