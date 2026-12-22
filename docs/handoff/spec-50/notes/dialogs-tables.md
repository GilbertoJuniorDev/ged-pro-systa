# Dialogs and tables (58-61)
Paths under apps/web/src; bare admin paths are under components/admin, document ones under components/documents. D = app/(dashboard). No shared base today. No dialog traps focus, returns focus, locks scroll or warns about unsaved changes. No createPortal, no `<dialog>`, no dialog or menu library installed.
Close = besides the dialog's own Cancel/close button. "none" = nothing else. Every dialog with a backdrop only closes on it where "backdrop" is listed.

## Dialogs
| File (lines) | Form | Close | Spec | Ticket |
|---|---|---|---|---|
| components/ui/confirm-dialog.tsx (70) | no | Esc (also while pending); focuses Cancel | no | 58 |
| excluir-documento-dialog.tsx (107) | motivo | Esc (also while pending) | yes | 58 |
| DeleteConfirm: departamento-list.tsx :15, modulo-list.tsx :15, permissao-list.tsx :16 | no | none | no | 58 or 59, assign |
| DeleteConfirmDialog: user-list.tsx :41 | no | none | no | 58 or 59, assign |
| native confirm(): D/admin/assinatura/_components/subscription-admin-page-client.tsx :233 | no | browser | no | 59, not named there |
| departamentos/ create (112), edit (138) | RHF | none | no | 59 |
| edit-user-dialog.tsx (236) | RHF | X | no | 59 |
| modulos/ create (131), edit (154) | RHF | none | no | 59 |
| permissoes/ create (124), edit (137) | RHF | none | no | 59 |
| enderecamento/local-form-dialog.tsx (145) | RHF | none | no | 59 |
| plano-classificacao/ classe-form-dialog (124), publicar-temporalidade-dialog (141) | RHF | none | no | 59 |
| tipos-documentais/tipo-documental-form-dialog.tsx (105) | RHF | none | no | 59 |
| usuario-permissoes/usuario-permissoes-modal.tsx (176) | checkboxes saved at once, nothing to discard | X | no | 59, then 73 |
| audit-logs/audit-log-detail-sheet.tsx (285), drawer | no | Esc, backdrop, X | no | 59, then 73 |
| error-logs/error-log-table.tsx ErrorLogDetail :278, drawer | no | backdrop, X; no role=dialog | no | 59, not named there |
| record-payment-dialog (84), Assinatura admin | native form | none; no role=dialog | no | 59, not named there |
| create-arquivo (210), edit-arquivo (182) | RHF, plus `guarda` in useState (isDirty incomplete) | none | no | 60, then 65 |
| create-dossie (233), edit-dossie (204) | RHF | none | no | 60, then 65 |
| edit-document-classification-dialog.tsx (190) | RHF | X | yes | 60 |
| D/documents/[id]/_components/edit-confidentiality-dialog.tsx (124) | RHF | X | yes | 60 |
| reabrir-dialog.tsx (73) | textarea | Esc | yes | 60 |
| D/documents/exclusoes-pendentes/_components/recusar-exclusao-dialog.tsx (77) | textarea | Esc | no | 60 |
| TransferConfirm: transferencia-list.tsx :27 | no | none | no | 58 or 60, then 70 |
| app/(public)/portal/_components/cadastro-download-modal.tsx (125) | RHF | Esc, backdrop, X | no | 60 |
| mobile sidebar, components/layout/sidebar.tsx :361 | no | backdrop, X | yes | 54 |

- ConfirmDialog users (get the base for free): modo-uso-section, document-detail, arquivo-detail, arquivos-page, exclusoes-pendentes, lixeira, enderecamento, plano-classificacao, tipos-documentais-admin, dossie-encerramento-acao, explorer {arquivo-dossies, arquivos, avulsos, dossies}-panel.
- Shared overlay class: plano-classificacao/form-styles.ts :6, also used by enderecamento.
- The Portal modal renders inside .ged-portal. A base that portals to document.body loses the Portal theme (warned in (public)/portal/layout.tsx). A native `<dialog>` keeps its DOM position.
- Comboboxes and DatePickers inside dialogs are popups: check clipping, and that Esc closes the popup before the dialog.
- jsdom does no layout: prove closing with a real browser click.

## Tables
Primitives: components/ui/data-table.tsx, table-skeleton-rows.tsx, pagination.tsx, empty-state.tsx, stat-tile.tsx. Clickable rows use `<tr onClick>` with no keyboard access. No row-action menu exists; the only role="menu" is layout/user-menu.tsx :81.

| File | Ticket | Note |
|---|---|---|
| audit-logs/audit-log-table.tsx :84 | 61, then 73 | min-w 700, own pagination, free-text filters |
| error-logs/error-log-table.tsx :157 | 61 | min-w 900 |
| departamento-list.tsx :101 | 61, also touched by 57 | |
| modulo-list.tsx :74, permissao-list.tsx :77 | 61 | |
| tipos-documentais/tipos-documentais-table.tsx :30 | 61 | |
| user-list.tsx :282 | 61, then 73 | own mobile cards :159-278, shown below 640 px; icon-only actions |
| payment-history.tsx :39 (Assinatura admin) | 61 | |
| D/admin/sobre/_components/dependencies-card.tsx :24 | 61 or 72 | 72 moves this screen |
| documents-table.tsx :73, explorer/avulsos-panel.tsx :161 | 63 | |
| arquivos-data-table.tsx :70, dossies-data-table.tsx :60, explorer/dossies-panel.tsx :94 | 64 | |
| lista-fila.tsx :70, transferencia-list.tsx :216, exclusoes-pendentes-table.tsx :41 | 70 | |
| lixeira-page-client.tsx :80 | **none** | suggest 63 |
