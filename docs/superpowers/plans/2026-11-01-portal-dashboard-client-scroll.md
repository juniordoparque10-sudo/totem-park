# Portal Dashboard Client Entry Scroll Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align the client Dashboard to its existing tab bar once when a Master opens a client.

**Architecture:** Keep scroll policy in the focused `client-dashboard-navigation.js` module and wire it into `ClientInternalPanel` with an element ref, an aligned-client ref, first-screen-snapshot readiness, and `useLayoutEffect`. The browser resolves the real scroll container through `scrollIntoView`; no CSS, timeout, or numeric offset is introduced.

**Tech Stack:** React 19, JavaScript ES modules, Node test runner, ESLint, Vite.

**Spec:** `docs/superpowers/specs/2026-11-01-portal-dashboard-client-scroll-design.md`

## Global Constraints

- Base exactly `d7a99eb`, preserving ancestor `00ce40e`.
- No CSS, Firebase, Rules, authentication, permissions, Templates V2, telemetry, playlist, plan, or Android Player changes.
- No animation, fixed scroll coordinates, repeated repositioning, or deployment.

## Review Focus

- Non-Master client access must never trigger entry alignment.
- Re-renders and React Strict Mode effect replay must not trigger a second alignment for the same client.
- A different client opened in the same component lifetime must be eligible for one alignment.
- Missing element, client id, or initial screen snapshot must be a safe no-op.
- The call must use immediate behavior and start/nearest alignment for desktop and mobile.

---

### Task 1: Master client Dashboard entry alignment

**Files:**
- Modify: `src/client-dashboard-navigation.js`
- Modify: `src/App.jsx`
- Modify: `tests/portal-hotfix-dashboard-weather-session.test.js`

**Interfaces:**
- Consumes: existing client id, first-screen-snapshot client id, Master-access flag, existing tabs DOM element, last aligned client id.
- Produces: `alignMasterClientDashboardEntry({ element, isMasterAccess, clientId, alignedClientId })` returning the updated aligned client id.

- [x] **Step 1: Write failing behavioral tests** covering Master alignment options, repeated same-client no-op, non-Master no-op, missing inputs, readiness, and a new client id.
- [x] **Step 2: Run `node --test tests/portal-hotfix-dashboard-weather-session.test.js` and confirm the intended failures before each implementation pass.**
- [x] **Step 3: Implement the minimal helper and wire it to the existing tabs with refs, first-screen-snapshot readiness, and `useLayoutEffect`.**
- [x] **Step 4: Run the directed test, complete test suite, `npm run lint`, `npm run build`, and visual desktop/mobile checks.**
- [ ] **Step 5: Confirm only the three implementation/test files and these approved planning documents changed, then commit.**
