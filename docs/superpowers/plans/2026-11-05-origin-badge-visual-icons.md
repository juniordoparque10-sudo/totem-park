# Origin Badge Visual Icons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render six complete, readable, icon-backed origin badges inside the existing Telemetry table cell.

**Architecture:** Keep the existing telemetry mapping and DOM untouched. Replace only the badge-specific CSS presentation with state-specific pseudo-labels and mask icons that fit within the current column.

**Tech Stack:** React source contract tests, Node test runner, CSS, Vite.

**Spec:** `docs/superpowers/specs/2026-11-05-origin-badge-visual-icons-design.md`

## Global Constraints

- Base remains `cf6293cb04bad826f0d84cf3724793cded47c48b` plus the isolated badge commits through `3c795ae3`.
- Do not modify `src/TelemetryDashboard.jsx`, `src/portal-status.js`, table grid columns or telemetry/chart behavior.
- Publish only to `totem-park-homologacao.vercel.app` after verification.

## Review Focus

- All six classes must have distinct label, icon and approved color.
- Long template text must remain readable without ellipsis or column growth.
- Offline rows must inherit the same legible badge treatment.
- Legacy unknown data must remain `Não medida`.
- Existing ordering tracker and grid contract must remain byte-for-byte unchanged.

---

### Task 1: Lock and implement the six-state badge contract

**Files:**
- Modify: `tests/template-v2-web-assets-and-layout.test.js`
- Modify: `src/portal-theme.css`

**Interfaces:**
- Consumes: existing `.origin-badge.<state>` classes and DOM text.
- Produces: six CSS-only visible labels and mask icons within the current cell.

- [ ] Add failing assertions for six labels/icons/colors, readable font, no ellipsis and template wrapping.
- [ ] Run the directed test and confirm the expected CSS-contract failure.
- [ ] Implement the minimal badge-only CSS.
- [ ] Run the directed tests and confirm they pass.
- [ ] Commit the task.

### Task 2: Verify protected behavior and publish homologation

**Files:**
- No functional source changes expected.

**Interfaces:**
- Consumes: Task 1 build output.
- Produces: verified official homologation deployment and before/after captures.

- [ ] Run mapping, ordering and layout tests, ESLint, full suite and build.
- [ ] Confirm protected files and general grid columns are unchanged from the approved base.
- [ ] Validate desktop, tablet and mobile in a real browser with no page overflow.
- [ ] Deploy preview output to the existing official homologation project and assign only the authorized alias.
- [ ] Revalidate the official URL and capture the result.
