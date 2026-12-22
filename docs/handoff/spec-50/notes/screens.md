# Screens (63-73)
Paths under apps/web/src; D = app/(dashboard), A = apps/api/src/modules. API detail in api.md.

## 63 Documentos and Avulsos
- D/documents/page.tsx -> documents-page-client.tsx -> explorer/documents-explorer.tsx. State: use-explorer-params.ts (view, q, arquivo, dossie, page, depto, status, fase, conf, classe, avulsos; default view arquivos). Needs `validade`, and a Dossiê filter separate from the drill param `dossie`. explorer-tabs.tsx carries q and depto.
- documents-panel.tsx: filters depto, Fase (GED), Nível, Classe. No total tiles; API total only in Pagination.
- documents-table.tsx :74-83: Nome, Departamento, Classe (both modos), Dossiê, Nível, Fase (GED) or Situação (RED), Tamanho, Ações. Actions gated by DOCUMENTS_EDIT and DOCUMENTS_DELETE. The Dossiê link drops the Arquivo from the trail. documents-table.spec.tsx asserts visible "Excluir"/"Pedir exclusão" buttons, which a row menu changes.
- avulsos-panel.tsx: sub-tabs documentos (semDossie) and dossies (semArquivo). "Sem departamento" label already at :114-119, but a departamentoId filter drops those rows in the API.
- Not permission-gated: Dossiê actions in avulsos/dossies panels; Novo Arquivo, Novo Dossiê, Protocolar in documents-page-client.
- Breadcrumb appears only after drilling. No Lixeira link.

## 64 Arquivos and Dossiês
- explorer/arquivos-panel.tsx and D/documents/arquivos/_components/arquivos-page-client.tsx (local state, adds Ano and search) share arquivos-data-table.tsx. Totals are **page-only** :56-57, tiles "(página)" :65-66. No Nível column. dossiesCount is available.
- explorer/dossies-panel.tsx: page-only totals :65-66, :89-90; Arquivo names from a list capped at 100 :49-52; no Arquivo filter; Classe shown in RED.
- local-do-arquivo.tsx: full path or "—"; never says "Digital" (suporte exists, label in lib/enderecamento.ts :15).
- Old detail D/documents/arquivos/[id]/_components/arquivo-detail-page-client.tsx (311) to redirect. Do not lose: Editar, Encerrar, Reabrir, Remover; departamento, localização, suporte, responsável, dates, dossiesCount; "Também visível para"; Dossiê search; Vincular dossiê. explorer/arquivo-dossies-panel.tsx has only the list and Vincular.
- Links to the old detail: arquivos-page-client.tsx :176, enderecamento-page-client.tsx :41 (+spec :90).

## 65 Forms
- create-arquivo-dialog.tsx: department Combobox enabled for admins :138-147; example code "2026-001" :102 is wrong (A/arquivos/arquivo-codigo.ts uses SIGLA-ANO-SEQ). Sigla is not in the session and GET /departments is ADMIN only, so a preview needs sigla from the API.
- arquivo-guarda-fields.tsx always shows Endereçamento. "Prédio" label: lib/enderecamento.ts :8.
- create-dossie-dialog.tsx: Classe required in GED :30; Arquivos capped at 100, ABERTO only. edit-dossie-dialog.tsx: same list, so a Dossiê in an ENCERRADO Arquivo loses its label.
- Shared: classe-field.tsx, nivel-acesso-field.tsx, interessado-fields.tsx.

## 66 Protocolo
- D/documents/upload -> upload-page-client.tsx -> upload-document-form.tsx (297, spec), upload-document-schema.ts, protocolo-fields.tsx, documento-dropzone.tsx, confidentiality-section.tsx.
- "Nenhum (apenas repositório)" only in RED :79-81. No Arquivo choice; Classe comes before Dossiê. On success goes to /documents :126, no receipt. DocumentDto already has numeroProtocolo and createdAt for a receipt.

## 67 Document detail
- D/documents/[id]/_components/document-detail-page-client.tsx (257, no spec): Baixar, Alterar nível (DOCUMENTS_MANAGE_CONFIDENTIALITY), Alterar classificação (DOCUMENTS_EDIT), Excluir or Pedir exclusão, Cancelar pedido (requester only). No breadcrumb, Arquivo or location. Names of extra-access users come from GET /users (ADMIN only).
- ciclo-de-vida.tsx uses new Date() on date-only strings: can show the day before in Brazil. protocolo-details.tsx: hash, protocolo.

## 68, 69 Dashboard
- D/page.tsx -> components/dashboard/dashboard-overview.tsx; kpisDoModo :103-159. RED has Vencidos and Confidenciais ("Restritos e Sigilosos"); GED lacks Vencidos and Fase Corrente. Cards have no links. Numbers cover everything the user can see, never one department.
- EmptyState replaces every KPI when totalDocumentos is 0, which would also hide storage.
- Charts: fase, destinacao, nivel-acesso, mes, departamento (uses admin-summary). recent-documents-list.tsx: GET /documents limit 5, links to detail, no author (DocumentDto has none).

## 70 Gestão documental (GED only)
- Classificar: fila-classificar-documentos.tsx (+spec), lista-fila.tsx, lote-classificacao.tsx. Global totals for two lists. No "dias sem Classe", per-row action or department filter (the API accepts departamentoId and search).
- Transferências: transferencia-list.tsx (328). Filters on the client :156-159, counts page-only :161-162, beside a global total :164. Transferir also shown for documents not yet aptos. Needs API filter and counters.
- Exclusões pendentes: page client (+spec), table, recusar dialog.

## 71 Plano and Temporalidade
- Same PlanoClassificacaoPageClient at /admin/plano-classificacao (ADMIN) and /documents/classificacao (anyone with module documentos). Create/edit/remove buttons not gated in the UI. classe-tree.tsx: flat indented list, no expand or search, inactive shown only by opacity. TemporalidadePanel is embedded.
- /documents/temporalidade: temporalidade-page-client.tsx (GED only), temporalidade-historico.tsx.
- The Classe response has no Temporalidade; the API serves it per Classe. One table of all needs N calls or an API addition.

## 72 Empresa, modo, Sobre
- D/admin/empresa/_components/company-page-client.tsx: useState form :121-186, then address, phone, e-mail, CNAE lists :188-203. modo-uso-section.tsx (+spec): button only RED to GED, with MODO_USO_CHANGE :29; warning text :17-21; GED text :55. The API also lets SUPER_ADMIN go GED to RED.
- D/sobre/_components: version-card.tsx ("Ambiente" row to drop), support-card.tsx (old contacts), changelog-card.tsx (hard-coded; new Date on a date-only string can show the day before).
- D/admin/sobre/_components: service-status, service-versions, dependencies cards, all on useAdminSystemVersion. The endpoint is ADMIN; the ticket wants SUPER_ADMIN only.

## 73 Usuários and Auditoria
- user-list.tsx: UserDto has departamentoIds only; names can come from useDepartments (the screen is ADMIN, so allowed). No pagination.
- Module icon is free text printed as a string: create-user-form.tsx :354, usuario-permissoes-modal.tsx :111. "Real icons" needs a name-to-icon map with fallback.
- lib/permission-labels.ts already has Portuguese labels and a readable fallback. lib/role-labels.ts for roles.
- audit-log-table.tsx shows raw acao :131, entidade :134, entidadeId, usuarioId :136 (an id, no name). The acao filter is ILIKE on the raw code. audit-log-detail-sheet.tsx: buildDiff :55, formatValue :39 (prints true/false and JSON), badge map :11.
- Literal action codes in the API to translate:
  - Session and users: LOGIN, LOGOUT, CRIAR_/ATUALIZAR_/DELETAR_USUARIO, CREATE_/UPDATE_/DELETE_/ASSIGN_/REVOKE_PERMISSION
  - Departments: CRIAR_/ATUALIZAR_/DELETAR_DEPARTAMENTO
  - Classes: CRIAR_/ATUALIZAR_/DELETAR_CLASSE, PUBLICAR_TEMPORALIDADE, ADOTAR_TEMPORALIDADE_VIGENTE, CRIAR_/ATUALIZAR_/EXCLUIR_TIPO_DOCUMENTAL
  - Acervo: CRIAR_/ATUALIZAR_/REMOVER_/ENCERRAR_/REABRIR_ARQUIVO, CRIAR_/ATUALIZAR_/DELETAR_/ENCERRAR_/REABRIR_DOSSIE, CRIAR_/ATUALIZAR_/REMOVER_ENDERECAMENTO, ELEVAR_NIVEL_ACESSO_EM_CASCATA
  - Documents: CRIAR_/ATUALIZAR_/EXCLUIR_/RESTAURAR_/PURGAR_/TRANSFERIR_DOCUMENTO, SOLICITAR_/APROVAR_/RECUSAR_EXCLUSAO_DOCUMENTO, CANCELAR_PEDIDO_EXCLUSAO_DOCUMENTO
  - Other: TROCAR_MODO_USO; company.{address,phone,email,cnae}.{created,updated,deleted}; subscription.{created,updated,status_changed,payment_recorded}; system_appearance.{colors_updated,logo_updated,logo_removed}; portal_appearance.{updated,logo_updated,logo_removed}
  - Also CLASSIFICAR_DOSSIE, CLASSIFICAR_DOCUMENTO, company.created, company.updated (pointers at the end of api.md). Uncertain: old database rows may hold retired codes.
