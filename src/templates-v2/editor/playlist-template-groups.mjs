export function playlistTemplateGroups({ templates, orientation, isV2, isCompatible, aspectClass }) {
  const allowed = templates.filter(item => isCompatible(item, orientation));
  return ["Paisagem", "Retrato"].flatMap(direction => [false, true].map(v2 => ({
    key: `${direction}-${v2 ? "v2" : "legacy"}`,
    orientation: direction,
    title: `Templates${v2 ? " V2 ·" : ""} ${direction}`,
    items: allowed.filter(item => isV2(item) === v2 && (aspectClass(item) === "portrait") === (direction === "Retrato")),
  }))).filter(group => group.items.length > 0);
}
