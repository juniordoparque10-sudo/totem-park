# Origin Badge Standardization — Design

## Intent

Standardize only the visual presentation of the existing “Origem efetiva” badge for legacy Players and V70. Preserve the published table structure, ordering, telemetry values, filters, charts, listeners, and all Player/Firebase behavior.

## Chosen approach

Keep the existing `<b class="origin-badge …">` in the same table cell and position. Reuse the approved badge CSS pattern for size, border, typography, and no-wrap behavior. Change only the presentation mapping so a currently running template that is proved by `currentItemType` containing `TEMPLATE` or `currentMediaSource === "TEMPLATE"` is labeled `Execução de template` with the template visual class; do not infer network or cache origin for templates.

Alternatives that add a component, icon, nested markup, column, or inferred template data origin are rejected because they can move the table or misrepresent telemetry.

## Contracts

- Preserve Local, Remota, Remota (fallback), Híbrida, and Não medida from real telemetry.
- Offline and unmeasured non-template rows remain Não medida.
- A template label is used only with explicit type/source proof.
- Keep the existing badge element, cell, columns, and JSX structure unchanged.
- Do not modify `src/portal-status.js`, the persistent order tracker, listeners, timestamps, filters, graphs, Players, Firebase, or Rules.
- Validate desktop and narrow responsive rendering without publishing to production.

