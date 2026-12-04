export const DENSITY_KEY = "totempark.v2.card-density.v1";
export function densityPolicy(width) {
  if (width >= 1100) return { tier:"desktop", options:[2,3,4,5], fallback:3 };
  if (width >= 620) return { tier:"tablet", options:[2,3,4], fallback:3 };
  return { tier:"mobile", options:width >= 272 ? [1,2] : [1], fallback:width >= 272 ? 2 : 1 };
}
export function effectiveDensity(width, prefs = {}) {
  const p = densityPolicy(width);
  const wanted = prefs?.[p.tier];
  return p.options.includes(wanted) ? wanted : p.fallback;
}
export function readDensity(storage) {
  try { const parsed = JSON.parse(storage.getItem(DENSITY_KEY) || "{}"); return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; }
}
export function writeDensity(storage, tier, value) {
  const next = {...readDensity(storage), [tier]:value};
  try { storage.setItem(DENSITY_KEY, JSON.stringify(next)); } catch { /* remains usable in memory */ }
  return next;
}
