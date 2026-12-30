/** Normalise uniquement les variantes d'écriture des spécialités du restaurant. */
export function categoryKey(value: string): string {
  const key = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("fr-FR")
    .replace(/[.,;:!?]+$/g, "")
    .replace(/^(?:cuisine|specialites?)\s+/i, "")
    .replace(/\s+/g, " ");
  if (/^africain(?:e|s|es)?$/.test(key)) return "africain";
  if (/^europeen(?:ne|s|nes)?$/.test(key)) return "europeen";
  if (/^americain(?:e|s|es)?$/.test(key)) return "americain";
  return key.replace(/s$/, "");
}

export function findMatchingCategory<T extends { name: string }>(categories: T[], requested: string): T | undefined {
  const key = categoryKey(requested);
  return key ? categories.find((category) => categoryKey(category.name) === key) : undefined;
}
