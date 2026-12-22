# Coordinator decisions, spec #50 (defaults chosen by the coordinator; the user may revise them)
The spec and tickets win over these notes. Source PDF text: pdf.txt (its IDs are cited in the spec).

- **53 isotipo**: already committed in apps/web/public/brand (256x256 RGBA, official file). Commit it under apps/web/public or app/ as the ticket needs. Do not redraw it. Let anonymous visitors load the new static files: extend the middleware matcher narrowly and test it.
- **54 Minha assinatura**: visible only to SUPER_ADMIN; the route stays.
- **55 Configurações access**: "ninguém ganha nem perde acesso" rules. Keep Plano, Temporalidade and Sobre on routes that non-admins can already open. The Configurações entry page must open for every logged-in user and list only what that user can already open, so do not put it behind the /admin guard. Auditoria stays SUPER_ADMIN only. Keep PerformanceMonitor and other existing admin functions reachable for those who have them today, except where 72 says otherwise.
- **56 admins**: "Visualização Admin" without a department goes away, because the Tarja always shows an active department. /auth/me returns all ACTIVE departments for ADMIN as it does for SUPER_ADMIN: the API already gives ADMIN unrestricted access, so nothing is widened. Other users get only their linked, active ones. A user with no department sees a clear message, with Configurações still reachable for admins. Old sessions with viewMode 'admin' go to the selection. Admin menus must not depend on viewMode.
- **56/57 harness**: whoever changes the selection also updates e2e support/login.ts. It must fail loudly if it stays on the selection page.
- **57/65/67 department data**: extend the session/`/auth/me` departments with sigla, icon and colour. Do not open GET /departments to everyone. For items of another department, return the department name in that item's own response, under its current access rules.
- **58 vs 59/60**: 58 does shared confirmations and document exclusion. Admin inline confirmations, the error-log drawer, the record-payment dialog and the native confirm() in Assinatura go to 59. Acervo, transfer and Portal ones go to 60. 60 runs after 59 or reuses its patterns.
- **62 mode before login**: a public endpoint returning only the mode (or one field on /public/appearance/system). Nothing else.
- **63**: also covers the Lixeira table.
- **68 storage**: without the department parameter the rest of the response is unchanged. Company-wide storage and the contracted limit come as NEW fields, so nothing existing changes meaning. Expose only used and contracted bytes to non-admins, no plan or price.
- **68 counts**: each indicator and the list it opens must use the same predicate. Prove it with a test:db.
- **72 service status**: Super Admin only, as the ticket says explicitly; this is the one intended exception to 55. GED to RED text: "não pode ser feita por esta tela". Keep the current API rule.
- **74**: refuse new JPEG and SVG uploads; JPEG logos already stored keep rendering.
- **Dialogs**: portal content must keep the Portal theme (60, 75), so mount it inside the themed wrapper.
- **Dates**: never pass a date-only string through new Date(); it can show the previous day.

## Added after #53
- **"Today"** is the São Paulo civil date, never UTC: the API has common/datas/data-civil.ts. Existing product bugs (wrong from 21:00 to 00:00), fixed with a test by the ticket that owns the file:
  - 59: record-payment-dialog.tsx:15 and subscription-admin-page-client.tsx:32 (admin/assinatura/_components).
  - 71: temporalidades.service.ts:13, used at :49 (default vigenteDesde is tomorrow).
  - 68: dashboard.repository.ts:260 uses CURRENT_DATE, which follows the DB session time zone. Check it, and align it with the rule for Validade.
- **Brand files**: apps/web/public/brand plus lib/brand-files.ts. PRODUCT_NAME and COPYRIGHT_NOTICE come from @ged/types. `<Logo>` picks the white mark inside className="dark"; variant="mark" has no accessible name, so name the link around it.
- **72**: remove the old support contacts (support-card.tsx:20 and :32) and show none until Systa supplies them.
- **75**: the subscriber's message goes above the Systa footer in the Portal.

## Added after #61
- **Tables**: ListTable and ActionMenu, recipe under "Tabelas" in apps/web/CLAUDE.md. A row with a single action may show the button directly.
- **73 signed-in user**: session.user.id is never filled (lib/auth.ts), so Usuários never recognises the person signed in. Fill it, show "(você)", and block only deactivating and deleting yourself, which the API already refuses. "Editar" on yourself must keep working: nobody loses an ability they have today.
- **63 focus after delete**: when the row disappears, focus must move to a sensible place (next row's menu, or the list heading). Solve it once in the shared table, so that every list benefits.

## Added after #56
- **Documents without a department** must never become unreachable. Besides Avulsos they appear in Lixeira, Exclusões pendentes and Classificar, whatever the active department, with the "Sem departamento" badge, only for people who could already see them there. Story 16 ("para que não sumam das listas") is the reason. #56 does it; #63 and #70 keep it.
- **68**: Dashboard counts for these must match the lists their shortcuts open.
- **70 batch classification**: the queue lists what a person can read, including documents they cannot change; one of those makes the whole batch fail with 404. The list must say which rows the person can classify (API field based on podeAlterarDocumento), and the others are not selectable, with an explanation. Access rules do not change.
- **Batch and no department**: classifying a document without a department gives it the active one, and the screen says so before sending (done in #56; keep it in #70, and follow it for Classificar in #63).
- **57 inactive department**: its items leave every work list, for admins too, until it is reactivated (they still open by direct link). Default until the user says otherwise: the confirmation to inactivate says so and shows how many documents are affected.
- **57 session**: give the 60 s /auth/me re-read a timeout, so that an API that hangs does not hold up navigation; a timeout keeps the current profile, as a failure does.

## Added after #63
- **Validade** has one rule (apps/api/src/modules/documents/validade.ts) and the web reads `vencido`. Do not write another. Rows saved one day early before the fix: the user decides, so no data migration.
- **Level search in the Acervo URL**: q, qArquivo and qDossie, one per level. Entering an item starts empty; the trail restores the previous search.
- **Shared Acervo pieces**: StatFilters, FilterBar/FilterSelect, rowActions, ExplorerBreadcrumb, useExplorerParams().hrefFor, with the recipe in apps/web/CLAUDE.md.
