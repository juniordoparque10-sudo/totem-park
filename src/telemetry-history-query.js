export function telemetryHistoryQueryKey(screens = [], range = {}) {
  const identities = screens
    .map((screen) => ({ clientId:String(screen?.clientId || ""), id:String(screen?.id || "") }))
    .sort((left, right) => `${left.clientId}/${left.id}`.localeCompare(`${right.clientId}/${right.id}`));
  return JSON.stringify({
    screens:identities,
    range:{ start:String(range?.start || ""), end:String(range?.end || ""), keys:[...(range?.keys || [])] },
  });
}
