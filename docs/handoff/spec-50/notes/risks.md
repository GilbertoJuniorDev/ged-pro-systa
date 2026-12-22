# Risks (spec 50)

## Needs a decision or input
1. **Isotipo PNG (53)** is not in the git repo, nor any favicon or logo file. Someone must supply it.
2. **Admin without a department (56)**: "Visualização Admin" leaves selectedDepartmentId null. "Todos os departamentos" goes away, but no ticket says what the Tarja, lists and forms show then. An ADMIN may have no linked department: only SUPER_ADMIN gets all of them from /auth/me.
3. **Plano and Temporalidade (55, 71)** are open today to non-admins under /documents. Moving or redirecting them to /admin bounces those users, against "ninguém perde acesso". Same for /sobre, and for the Configurações page (/admin/settings is ADMIN only).
4. **Minha assinatura (54)**: shown to everyone today; the ticket says Super Admin only. Its API is already SUPER_ADMIN, so hiding the item loses nothing. Keep the route.
5. **Auditoria (55, 73)** is listed as a normal item, but middleware and API are SUPER_ADMIN only. Keep it hidden from ADMIN.
6. **Service status (72)**: ADMIN sees it today; the ticket makes it Super Admin only, against 55's "ninguém perde acesso".
7. **Storage KPI (68)**: company-wide with the contracted limit, vs "without the parameter the response stays as today" and today's per-user sum.
8. **GED to RED (72)**: the text must explain why it cannot go back, but the API allows SUPER_ADMIN. Word it as "not through this screen".

## Technical traps
- middleware.ts :104 matcher redirects new static files to /login for anonymous visitors (53, 62, 74, 75).
- Modo is not available before login: 62 needs a public API field.
- e2e support/login.ts depends on the "Visualização Admin" button: 56 and 57 must update it, or visual checks stop at the selection page.
- sidebar.tsx :266 missing space is the likely mobile menu bug (54).
- GET /departments is ADMIN only: icon, colour, sigla and names must reach other users another way (56, 57, 65, 67).
- Audit, document detail and recent documents have user ids or nothing, and GET /users is ADMIN only.
- Dashboard links must open a list with the same count. Watch public documents of other departments, NULL departments, shared Arquivos, and "pendentes" = Dossiês + Documentos.
- Date-only strings through new Date() can show the previous day (ciclo-de-vida.tsx, changelog-card.tsx).
- JPEG logos already stored must keep working after JPEG uploads stop (74).
- Dialogs mounted in document.body lose the Portal theme (60, 75).
- The default Palette also lives in database rows and column DEFAULTs (52).

## Not covered by any ticket
- Lixeira table: suggest 63.
- Error-log drawer, record-payment dialog and native confirm() in Assinatura: suggest 59.
- Inline delete confirmations: say whether 58 or 59/60 takes them.
- PerformanceMonitor and Backup card when /admin/settings is rebuilt (55).

## Merge hot spots
| File | Tickets |
|---|---|
| packages/@ged/types/src/index.ts | 52, 57, 63, 64, 68-70, 74 |
| globals.css, lib/theme-style.ts, utils/theme.ts | 52, 53, 54, 62, 75 |
| sidebar.tsx, sidebar-nav-items.ts, dashboard-shell.tsx, user-menu.tsx | 53-56 |
| use-department-filter.ts, use-explorer-params.ts, explorer/*-panel.tsx | 56, 63, 64 |
| documents-table.tsx | 58, 63 |
| transferencia-list.tsx | 56, 58 or 60, 70 |
| create/edit Arquivo and Dossiê dialogs | 56, 60, 65 |
| upload-document-form.tsx | 56, 66 |
| departamento-list.tsx and its dialogs | 57, 59, 61 |
| user-list.tsx, usuario-permissoes-modal.tsx, audit-log-* | 59, 61, 73 |
| logo.tsx, appearance pages, API appearance module | 52, 53, 74, 75 |
| department-selector-client.tsx, lib/auth.ts, auth.controller.ts | 53, 56, 57 |
| dashboard-overview.tsx, dashboard service and repository | 68, 69 |
| documents DTO, repository, controller | 56, 63, 70 |
| packages/@ged/database/src/migrations/run.ts | every migration (52, 57, 74) |
| page.tsx metadata titles | 53, then any route change |
| e2e support files, VISUAL.md | 51, 56, 57, route changes |

## Redirects
| Old | New | Ticket |
|---|---|---|
| /documents/arquivos/[id] | /documents?arquivo=[id] | 64 |
| /documents/classificacao, /admin/plano-classificacao | one address; see item 3 | 55 or 71 |
| /documents/temporalidade | only if moved; see item 3 | 55 or 71 |
| /admin/aparencia-sistema, /admin/aparencia-portal | one Aparência page with tabs | 74 (aparencia.e2e.spec.ts :25-26 uses both) |
| /admin/sobre | /sobre | 72 |
| ?depto= in saved links | tolerate or ignore | 56 |

Already there: /documents/dossies -> /documents?view=dossies.

## Old words for 76
- Explorador: sidebar-nav-items.ts :34, somente-ged.tsx, arquivos-page-client.tsx :95 :103.
- Protocolar :50 and Setup :142 in sidebar-nav-items.ts.
- "(página)": arquivos-data-table.tsx :65-66, dossies-panel.tsx :89-90.
