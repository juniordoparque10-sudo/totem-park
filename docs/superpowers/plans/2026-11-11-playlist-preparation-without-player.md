# Playlist Preparation Without Player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir selecionar e publicar Templates V2 dinâmicas e salvar playlists sem Player conectado, mantendo compatibilidade como diagnóstico não bloqueante e preservando integralmente a segurança de reprodução.

**Architecture:** `supportsDynamicTemplatesV2()` e `getDynamicPlaylistCapability()` permanecem como verificadores estritos de reprodução. Um novo resultado de preparação transforma essa verificação em `{ allowed:true, warningScreens }` para os fluxos de autoria. O Portal usa esse resultado para permitir seleção, salvamento e publicação e reutiliza os toasts/mensagens existentes para avisos discretos.

**Tech Stack:** React 19, JavaScript ESM, Node test runner, Vite 8, Firebase client SDK.

**Spec:** `docs/superpowers/specs/2026-11-11-playlist-preparation-without-player-design.md`

## Global Constraints

- Base e branch isolada preservam `a0638fab`.
- Não modificar Firebase Rules, autenticação, binding, Player Android, telemetria, cache, cobrança, ordenação ou layouts.
- Não criar campos ou estados no Firestore.
- Plano, permissões, orientação e consistência do conteúdo continuam bloqueantes.
- Nenhum deploy.

## Review Focus

- Playlist nova sem telas associadas deve salvar sem aviso falso.
- Playlist existente em tela desvinculada deve salvar e avisar sem modal bloqueante.
- Playlist compartilhada com uma tela compatível e outra incompatível deve salvar e listar apenas a incompatível no diagnóstico.
- Template estática não deve receber aviso dinâmico.
- Vínculo revogado nunca deve passar a verificação estrita de reprodução.

---

### Task 1: Política de preparação não bloqueante

**Files:**
- Modify: `src/templates-v2/playlist-capability.js`
- Modify: `tests/template-v2-dynamic-capability.test.js`

**Interfaces:**
- Consumes: `getDynamicPlaylistCapability(items, screens)` estrito e existente.
- Produces: `getDynamicPlaylistPreparation(items, screens) -> { allowed:true, required:boolean, warningScreens:Array }`.

- [ ] **Step 1: Escrever testes que falham**

Adicionar casos para Notícias V2 com Kimura desvinculada, Player offline com identidade válida, Player incompatível, Player compatível, playlist compartilhada mista, playlist sem telas e vínculo revogado. A preparação deve sempre permitir; `warningScreens` deve conter apenas telas que falham na capacidade estrita. Reafirmar que `supportsDynamicTemplatesV2()` continua rejeitando desvinculados, incompatíveis e revogados.

- [ ] **Step 2: Executar o teste e confirmar RED**

Run: `node --test tests/template-v2-dynamic-capability.test.js`
Expected: FAIL porque `getDynamicPlaylistPreparation` ainda não existe.

- [ ] **Step 3: Implementar o helper mínimo**

Exportar `getDynamicPlaylistPreparation(items, screens)` reutilizando `getDynamicPlaylistCapability()` sem alterar a lógica estrita existente.

- [ ] **Step 4: Executar o teste e confirmar GREEN**

Run: `node --test tests/template-v2-dynamic-capability.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

`git commit -m "feat(portal): separate playlist preparation capability"`

### Task 2: Seleção e salvamento de playlists

**Files:**
- Modify: `src/App.jsx`
- Modify: `tests/template-v2-dynamic-publish-guard.test.js`
- Create: `tests/template-v2-playlist-preparation.test.js`

**Interfaces:**
- Consumes: `getDynamicPlaylistPreparation(items, screens)` da Task 1.
- Produces: seleção sempre acionável e salvamento com toast `warning` após persistência quando `warningScreens.length > 0`.

- [ ] **Step 1: Escrever testes que falham**

Fixar que o card chama `toggleTemplate()` mesmo com diagnóstico; que o save não retorna antes da escrita por capacidade; que incompatibilidade usa aviso não bloqueante; e que plano, permissão e orientação continuam presentes. Cobrir Kimura/Notícias V2, sem Player, offline, compatível, incompatível e compartilhada.

- [ ] **Step 2: Executar testes e confirmar RED**

Run: `node --test tests/template-v2-playlist-preparation.test.js tests/template-v2-dynamic-publish-guard.test.js`
Expected: FAIL nos bloqueios ainda presentes.

- [ ] **Step 3: Implementar seleção não bloqueante**

Trocar o estado `awaitingPlayerUpdate` por diagnóstico visual discreto e sempre executar `toggleTemplate(template.id)`.

- [ ] **Step 4: Implementar salvamento não bloqueante**

Calcular o diagnóstico antes da escrita, remover o retorno bloqueante e, após sucesso, usar `showPlaylistNotice(..., "warning")` quando houver telas incompatíveis. Não alterar o payload Firestore.

- [ ] **Step 5: Executar testes e confirmar GREEN**

Run: `node --test tests/template-v2-playlist-preparation.test.js tests/template-v2-dynamic-publish-guard.test.js tests/template-v2-dynamic-capability.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

`git commit -m "fix(portal): allow preparing playlists without player"`

### Task 3: Publicação de Template V2 não bloqueante

**Files:**
- Modify: `src/templates-v2/editor/TemplateV2Editor.jsx`
- Create: `tests/template-v2-publication-preparation.test.js`

**Interfaces:**
- Consumes: `getDynamicPlaylistPreparation(items, screens)` da Task 1.
- Produces: `publishDraft()` e `publishFromCard()` escrevem o snapshot publicado independentemente da capacidade e retornam mensagem informativa quando necessário.

- [ ] **Step 1: Escrever testes que falham**

Fixar ausência de retorno bloqueante por capacidade nos dois fluxos, presença da escrita publicada e preservação dos bloqueios de entitlement, acesso, rascunho, timing esportivo e vídeo interno.

- [ ] **Step 2: Executar o teste e confirmar RED**

Run: `node --test tests/template-v2-publication-preparation.test.js`
Expected: FAIL porque ambos os fluxos ainda retornam quando `capability.allowed` é falso.

- [ ] **Step 3: Implementar publicação não bloqueante**

Usar o helper de preparação, efetuar `writePublishedTemplate()` normalmente e acrescentar aviso de compatibilidade à mensagem de sucesso quando `warningScreens` não estiver vazio.

- [ ] **Step 4: Executar testes e confirmar GREEN**

Run: `node --test tests/template-v2-publication-preparation.test.js tests/template-v2-dynamic-capability.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

`git commit -m "fix(templates): publish v2 without connected player"`

### Task 4: Regressão, segurança e build

**Files:**
- Verify only: `firestore.rules`, `functions/`, `src/templates-v2/player-capability.js`, Android sources.

**Interfaces:**
- Consumes: os três fluxos implementados.
- Produces: evidência de regressão e artefato web compilável, sem deploy.

- [ ] **Step 1: Executar testes V2 e de identidade**

Run: `node --test tests/*template-v2*.test.js tests/player-v66-capability.test.js tests/player-identity.test.js tests/android-link-lifecycle.test.js`
Expected: todos PASS.

- [ ] **Step 2: Executar suíte completa**

Run: `node --test tests/*.test.js tests/*.test.mjs tests/*.test.cjs`
Expected: todos PASS; qualquer falha preexistente deve ser identificada nominalmente.

- [ ] **Step 3: Executar lint e build web**

Run: `npm.cmd run lint` e `npm.cmd run build`
Expected: ambos exit 0.

- [ ] **Step 4: Verificar escopo do diff**

Run: `git diff --check` e `git diff --name-only a0638fab..HEAD`
Expected: nenhum erro de whitespace; nenhuma alteração em Rules, functions, Android, telemetria, cobrança ou layouts.

- [ ] **Step 5: Commit de documentação, se ainda pendente**

`git commit -m "docs: record playlist preparation design"`
