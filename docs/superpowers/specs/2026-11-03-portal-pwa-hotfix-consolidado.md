# Portal e PWA Tablet — Hotfix Consolidado

Base obrigatória: commit `9bb33c9`. Implementação exclusivamente local, sem deploy, sem alteração de regras Firebase, dados, Player Android, telemetria incremental, finanças, planos ou cobranças.

## Escopo

1. Substituir o `window.confirm` da exclusão de tela pelo `PortalModal`, com o texto aprovado, cancelamento por botão/Esc, bloqueio de duplicidade e erro sem falso sucesso.
2. Corrigir apenas o overflow dos cards de telemetria no tablet/PWA em paisagem, considerando a largura útil depois da sidebar, sem alterar CSS global, ocultar dados ou reduzir fontes indiscriminadamente.
3. Só confirmar upload após Storage, criação e leitura confirmada do documento Firestore e reconciliação da biblioteca. Tratar listener, falhas parciais e repetição sem falso sucesso ou duplicidade.

## Entrega

Três commits independentes, testes automatizados, build web e validação visual em desktop, tablet paisagem/retrato e celular. Tudo permanece local até autorização.
