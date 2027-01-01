/** Normalise une chaîne : minuscules + suppression des accents */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Filtre un tableau en cherchant `query` dans les champs `fields` de chaque élément.
 * Insensible à la casse et aux accents.
 */
export function smartFilter<T>(items: T[], query: string, fields: (keyof T)[]): T[] {
  if (!query.trim()) return items;
  const q = normalize(query);
  return items.filter((item) =>
    fields.some((field) => {
      const val = item[field];
      return typeof val === 'string' && normalize(val).includes(q);
    }),
  );
}

// Même intervalle pour la liste et la navigation, même après une suppression.
// start est inclus, end est exclu comme dans Array.slice.
export function pageBounds(total: number, requested: number, pageSize: number) {
  const count = Number.isSafeInteger(total) && total > 0 ? total : 0;
  const size = Number.isSafeInteger(pageSize) && pageSize > 0 ? pageSize : 1;
  const totalPages = Math.max(1, Math.ceil(count / size));
  const page = Number.isSafeInteger(requested) ? Math.min(totalPages, Math.max(1, requested)) : 1;
  const start = (page - 1) * size;
  return { page, totalPages, start, end: Math.min(count, start + size) };
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number): T[] {
  const { start, end } = pageBounds(items.length, page, pageSize);
  return items.slice(start, end);
}
