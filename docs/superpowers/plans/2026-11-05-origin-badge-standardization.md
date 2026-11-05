# Origin Badge Standardization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Standardize the existing origin badge and identify proven template execution without changing table structure or screen ordering.

**Architecture:** Keep the existing presentation helper and JSX badge boundary. Add one template presentation group and consolidate badge-only CSS; protect structure and ordering with source-contract and behavioral tests.

**Tech Stack:** React, CSS, Node test runner, Vite, Vercel homologation.

**Spec:** `docs/superpowers/specs/2026-11-05-origin-badge-standardization-design.md`

## Global Constraints

- Base commit is exactly `cf6293cb04bad826f0d84cf3724793cded47c48b`.
- Modify only badge CSS, `src/telemetry-card-data.js`, their tests, and design/plan documentation.
- Preserve the exact badge element, cell, columns, ordering tracker, listeners, timestamps, filters, graphs, Player, Firebase, and Rules.
- Deploy only to `https://totem-park-homologacao.vercel.app/` after verification.

## Review Focus

- Legacy rows without current type/source remain `Não medida`.
- Explicit template type or source maps to `Execução de template` without a network/cache claim.
- Real local, remote, fallback, and mixed values keep their existing labels and keys.
- Badge text does not wrap or change the table column definition at narrow widths.
- Ordering source and tracker behavior remain identical to production.

---

### Task 1: Presentation mapping

**Files:**
- Modify: `src/telemetry-card-data.js`
- Test: `src/telemetry-card-data.test.js`

- [ ] Add failing tests for explicit template type/source and legacy unknown input.
- [ ] Run the focused test and verify RED.
- [ ] Add the minimal template presentation group and use it only for proved templates.
- [ ] Run the focused test and verify GREEN.
- [ ] Commit the mapping.

### Task 2: Badge visual contract

**Files:**
- Modify: `src/App.css` and/or `src/portal-theme.css` only for `.origin-badge` rules.
- Test: `tests/template-v2-web-assets-and-layout.test.js`

- [ ] Add failing assertions for uniform border, typography, size, and no-wrap while preserving the exact JSX badge/cell and grid columns.
- [ ] Run the focused test and verify RED.
- [ ] Apply the minimal badge-only CSS.
- [ ] Run focused mapping, visual contract, and ordering regressions.
- [ ] Commit the visual change.

### Task 3: Verification and homologation

- [ ] Confirm `src/portal-status.js` is byte-identical to the base and inspect the complete diff for prohibited files.
- [ ] Run targeted tests, ordering/stability regressions, ESLint on modified JS, and the web build.
- [ ] Compare desktop and narrow responsive screenshots before/after.
- [ ] Deploy the validated build only to the existing official homologation project/domain.
- [ ] Verify the deployed URL and report commit, tests, deployment, and remaining visual approval gate.

