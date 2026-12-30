// Compare persisted and JSON values independently of property order, omitted undefined fields and NaN.
export function canonical(value: unknown) {
  return JSON.stringify(value, (_, v) => v && typeof v == 'object' && !Array.isArray(v) ?
    Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v);
}
