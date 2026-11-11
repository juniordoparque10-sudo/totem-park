# Portal e PWA Tablet Hotfix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir os três defeitos do Portal/PWA sem alterar o visual aprovado, regras Firebase, dados ou produção.

**Architecture:** Reutilizar `PortalModal` no fluxo de telas; manter a correção responsiva inteiramente dentro de `telemetry-v2.css`, baseada na largura útil do contêiner e orientação; extrair uma pequena coordenação testável para upload, confirmação Firestore e reconciliação da biblioteca. Cada problema será testado e commitado isoladamente.

**Tech Stack:** React 19, Firebase Web SDK 12, CSS container queries, Node test runner, Vite.

**Spec:** `docs/superpowers/specs/2026-11-03-portal-pwa-hotfix-consolidado.md`

## Global Constraints

- Base exata: commit `9bb33c9`.
- Não alterar CSS global, Firebase Rules, dados, Player Android, finanças, planos ou cobranças.
- Não publicar nem modificar produção.
- Preservar desktop, celular e tablet retrato; validar tablet PWA paisagem pela largura útil real.
- Sucesso de upload somente após persistência confirmada e disponibilidade na biblioteca.

## Review Focus

- Esc durante exclusão ocupada não pode iniciar nem duplicar operação.
- Falha ao excluir tela ou código não pode fechar como sucesso.
- Largura útil de 664 px com viewport paisagem de 1024 px não pode manter dois cards intrinsecamente largos.
- Firestore criado mas leitura de confirmação indisponível não pode produzir toast de sucesso nem apagar arquivo potencialmente referenciado.
- Clique repetido durante upload e listener atrasado não podem criar documento duplicado nem ocultar o item confirmado.

---

### Task 1: Modal de exclusão de tela

**Files:**
- Modify: `src/App.jsx`
- Create: `tests/screen-deletion-modal.test.js`

**Interfaces:**
- Consumes: `PortalModal({ title, message, details, confirmLabel, confirmDisabled, danger, onConfirm, onClose })`.
- Produces: estado `pendingScreenDeletion` e confirmação única em `ClientScreensPage`.

- [ ] **Step 1: Write the failing test**

Fixar título `Excluir tela?`, nome interpolado, aviso permanente, rótulos, uso de `PortalModal`, ausência de `window.confirm` nesse fluxo e guarda de operação duplicada.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/screen-deletion-modal.test.js`
Expected: FAIL porque a exclusão ainda usa `window.confirm`.

- [ ] **Step 3: Implement the minimal modal state and confirm handler in `src/App.jsx`**

Abrir por objeto de tela, manter permissões, desabilitar fechar/confirmar durante a exclusão, preservar erro visível e só fechar após ambas as exclusões concluírem.

- [ ] **Step 4: Run focused and related tests**

Run: `node --test tests/screen-deletion-modal.test.js tests/preview-modal.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

`git commit -m "fix: replace screen deletion browser confirm"`

### Task 2: Overflow da telemetria no tablet PWA paisagem

**Files:**
- Modify: `src/telemetry-v2.css`
- Modify: `tests/telemetry-v2-layout.test.js`

**Interfaces:**
- Consumes: largura inline real de `.telemetry-v2` e orientação do viewport.
- Produces: três colunas em desktop largo, duas com tráfego em largura total no tablet largo e uma quando a área útil fica abaixo de 760 px.

- [ ] **Step 1: Write the failing CSS contract test**

Exigir `container-type: inline-size`, regras paisagem/container, `min-width:0` e contenção de donuts, legendas e resumo de tráfego.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/telemetry-v2-layout.test.js`
Expected: FAIL pela ausência de regras baseadas na largura útil.

- [ ] **Step 3: Add scoped responsive containment in `src/telemetry-v2.css`**

Não tocar `App.css`; usar media de paisagem combinada com container queries para 760/1050 px e conter filhos sem ocultá-los.

- [ ] **Step 4: Run telemetry tests**

Run: `node --test tests/telemetry-v2-layout.test.js tests/telemetry-dashboard-v30.test.js tests/telemetry-activity-dashboard.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

`git commit -m "fix: contain telemetry cards on tablet landscape"`

### Task 3: Persistência comprovada de mídia no PWA

**Files:**
- Create: `src/media-upload-commit.js`
- Create: `tests/media-upload-commit.test.js`
- Modify: `src/App.jsx`

**Interfaces:**
- Produces: `commitMediaUpload({ createDocument, readDocumentFromServer, reconcile, payload })` que retorna o item confirmado ou lança erro tipado antes de qualquer sucesso.
- Produces: guarda síncrona por ref para uma operação de upload ativa e listener com callback de erro.

- [ ] **Step 1: Write failing coordinator tests**

Cobrir criação + leitura servidor + reconciliação, falha de persistência, falha de confirmação, item ausente, listener atrasado e chamada repetida.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/media-upload-commit.test.js`
Expected: FAIL porque o coordenador não existe.

- [ ] **Step 3: Implement minimal coordinator and integrate `ClientMediaPage`**

Usar referência retornada por `addDoc`, `getDocFromServer`, merge idempotente por ID em `mediaList`, erro de listener visível e toast apenas após confirmação. Limpar Storage somente quando a criação Firestore falhar definitivamente; não apagar em confirmação ambígua.

- [ ] **Step 4: Run upload regression tests and build**

Run: `node --test tests/media-upload-commit.test.js tests/pwa-upload-flow.test.js src/media-library-purpose.test.js tests/upload-plan-limits.mjs && npm run build`
Expected: PASS e build concluído.

- [ ] **Step 5: Commit**

`git commit -m "fix: confirm media persistence before success"`

### Task 4: Verificação integrada e validação visual

**Files:**
- Modify only if a failing verification proves a scoped defect.

- [ ] **Step 1: Run the complete Node test suite**

Enumerar todos os arquivos compatíveis com `node --test`; relatar por nome qualquer falha preexistente.

- [ ] **Step 2: Run lint and web build**

Run: `npm run lint` and `npm run build`.

- [ ] **Step 3: Validate rendered layouts**

Abrir build/dev local e capturar desktop, 1024×768 paisagem PWA-equivalente, 768×1024 retrato e celular. Confirmar ausência de overflow e regressão visual.

- [ ] **Step 4: Review branch diff and commit separation**

Confirmar somente arquivos do Portal/PWA, nenhuma regra/dado/Android e três commits funcionais independentes.
