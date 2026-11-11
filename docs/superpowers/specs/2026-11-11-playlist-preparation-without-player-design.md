# Rodada 2 — Preparação de playlists sem Player

## Intenção

Separar a autoria de playlists da autorização de reprodução. Operadores autorizados devem poder selecionar, publicar e salvar Templates V2 dinâmicas mesmo quando a tela estiver sem Player, offline ou tecnicamente incompatível. A playlist preparada deve permanecer disponível para uma vinculação futura.

## Escopo

- Remover o bloqueio de capacidade do Player na seleção de cards V2.
- Remover o bloqueio de capacidade no salvamento de playlists.
- Remover o bloqueio de capacidade na publicação de Templates V2.
- Preservar o cálculo de compatibilidade para diagnóstico e mostrar aviso discreto, não bloqueante, somente quando existirem telas vinculadas à playlist que não comprovem suporte.
- Cobrir o caso Kimura Vertical / VERT / Notícias V2 e os estados sem Player, offline, compatível, incompatível e playlist compartilhada.

## Não escopo

- Firebase Rules, autenticação ou ciclo de binding.
- Player Android, APK V70, renderizadores ou motores dinâmicos.
- Telemetria, cache, cobrança, planos, ordenação, orientação ou layouts.
- Novos campos ou estados no Firestore.
- Deploy em homologação ou produção.

## Comportamento

### Seleção

Todo card autorizado pelo plano permanece selecionável. Quando a playlist estiver associada a uma ou mais telas sem capacidade dinâmica comprovada, o card pode exibir uma indicação discreta de compatibilidade pendente, mas o clique sempre seleciona ou remove a template.

### Salvamento

Orientação, plano e permissões continuam bloqueantes. Capacidade, presença, estado online e binding do Player não bloqueiam o salvamento. Após salvar, o Portal pode emitir um aviso informativo, sem desfazer a operação.

### Publicação da template

Permissões, entitlement, consistência do rascunho e restrições de mídia continuam bloqueantes. Compatibilidade das telas que usam a template passa a ser apenas informativa; o snapshot `published` pode ser criado ou atualizado sem Player conectado.

### Reprodução

Nenhuma validação do Player será removida ou flexibilizada. Firebase Rules e os mecanismos existentes de identidade, binding ativo e capacidades continuam determinando se um Player pode acessar, anunciar capacidades e reproduzir conteúdo. Esta rodada altera somente os fluxos de autoria do Portal.

## Abordagens consideradas

1. **Aviso não bloqueante — escolhida.** Mantém a informação operacional e separa configuração de execução.
2. **Permissão silenciosa.** Menor interface, mas ocultaria incompatibilidades relevantes.
3. **Estado pendente no Firestore.** Rejeitada por ampliar o modelo e reacoplar autoria a execução.

## Testes

- Notícias V2 pode ser selecionada e salva na VERT com Kimura Vertical desvinculada.
- Tela sem Player e Player offline não bloqueiam preparação.
- Player compatível não gera alerta de incompatibilidade.
- Player incompatível permite preparar e gera apenas diagnóstico não bloqueante.
- Publicação de Template V2 dinâmica independe da capacidade das telas usuárias.
- Playlist compartilhada com telas mistas pode ser salva sem interferir nas demais telas.
- Restrições de plano, acesso e orientação continuam bloqueantes.
- Testes existentes de identidade e capacidade continuam verdes, demonstrando que a proteção de reprodução não mudou.
