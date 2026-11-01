# Portal Dashboard Client Entry Scroll Design

## Intent

When a Master administrator opens a client from the Clients page, place the newly mounted client Dashboard at its useful content area so the existing client tabs, collapsed plan-information control, Preview heading, and the beginning of the screen thumbnails are visible without manual scrolling.

## Goals and constraints

- Apply only to Master → Clients → Open → client Dashboard.
- Align to the existing client tabs element after mount, once per opened client.
- Use an immediate, reference-based scroll with no fixed coordinates and no CSS changes.
- Preserve subsequent manual scrolling and tab navigation.
- Preserve the Portal base `d7a99eb`, including `00ce40e`, and do not touch Firebase, Android Player, Templates V2, telemetry, layouts, or styling.
- Do not deploy.

## Approaches considered

1. **Align the existing client tabs after the first screen snapshot, during a layout effect (selected).** This waits until the preview content is mounted, anchors the useful content before that render paints, works with the document's real scrolling element through `scrollIntoView`, and needs no layout constants.
2. Scroll to a numeric document offset. Rejected because it depends on viewport, header, and responsive dimensions.
3. Align the Preview panel itself. Rejected because it can move the client tabs out of view and violates the requested framing.

## Design

Add a small tested helper that performs an immediate `scrollIntoView({ behavior: "instant", block: "start", inline: "nearest" })` only for Master access, after the current client's first screen snapshot, and only when that client has not already been aligned. `ClientInternalPanel` will hold the last aligned client id in a ref, attach a ref to the existing `.client-dashboard-tabs`, and invoke the helper from `useLayoutEffect`. No timeout, cleanup, or later scroll listener is needed, so normal navigation and manual scrolling remain untouched.
