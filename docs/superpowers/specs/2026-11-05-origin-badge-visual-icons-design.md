# Origin Badge Visual Icons Design

## Intent

Apply the approved six-state pill treatment to the existing Telemetry origin badge while keeping the table, ordering, telemetry values and responsive layout unchanged.

## Constraints

- Keep the existing `<b class="origin-badge …">`, its cell and its DOM position.
- Change only badge-specific CSS; retain the existing proven-template mapping.
- Show complete state names with readable typography and no ellipsis.
- Use CSS mask icons inside the badge so no component, asset or global CSS change is required.
- Permit the template label to wrap inside its existing cell at narrow widths; never widen or move the table column.
- Do not modify `TelemetryDashboard.jsx`, `portal-status.js`, ordering, listeners, timestamps, filters, charts, Player, Firebase or Rules.

## Visual contract

The six visual states are Local/green/storage, Remota/pink/cloud, Híbrida/purple/transfer, Fallback/amber/alert, Não medida/slate/info and Execução de template/cyan/monitor. The DOM keeps the existing accessible text, while CSS pseudo-elements render the compact icon and full visible state label. All pills share the same border, radius, minimum height, weight and alignment.

## Approaches

- **Selected: CSS masks and per-state pseudo-labels.** Preserves the component and gives crisp monochrome icons that inherit each state color.
- Unicode symbols: smaller change, but glyph shape and emoji coloring vary by Android/desktop font.
- JSX icon markup: easier to style, but violates the protected component-structure constraint.

## Validation

TDD locks the six labels, icons, colors, no-ellipsis contract, protected JSX and unchanged grid columns. Directed ordering tests, lint, build and real-browser desktop/tablet/mobile checks complete validation before homologation deployment.
