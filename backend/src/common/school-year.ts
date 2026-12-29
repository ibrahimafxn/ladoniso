/** Repli pour les écoles sans année active configurée. */
export function currentSchoolYear(now = new Date()): string {
  const start = now.getFullYear() - (now.getMonth() < 8 ? 1 : 0);
  return `${start}-${start + 1}`;
}

export function nextSchoolYear(now = new Date()): string {
  const start = Number(currentSchoolYear(now).split('-')[1]);
  return `${start}-${start + 1}`;
}
