# API (56, 57, 63, 64, 68-70, 74)
A = apps/api/src/modules, DB = packages/@ged/database/src. Anything uncertain is said in place.

## Access scope: A/documents/access-scope.ts
- ADMIN, SUPER_ADMIN: no restriction. Others: PUBLICO from any department; RESTRITO by own department, by author when the department is NULL, or by grant; SIGILOSO by user grant only. Writes use podeAlterarDocumento and escopoDeEscritaSqlFragment.
- A foreign departamentoId is not refused for documents, only narrowed by scope (public ones are returned). Arquivos and Dossiês return an empty list.

## Documents (56, 63, 70)
- documents.controller.ts: list :87-105 {data,total,page,limit}; lixeira :107; exclusoes-pendentes :119. documents.service.ts findAll :193-206 (fase in RED: 400; dossieId with semDossie: 400). Filters: interfaces/document-repository.interface.ts :66-94, dto/query-document.dto.ts, one query builder in the repository.
- departamentoId excludes NULL departments: Avulsos needs a new param.
- To add: validade, aptoTransferencia, counters. semClasse exists internally, not in the DTO; classe_id is also NULL for documents inside a Dossiê.
- dto/document-response.dto.ts :77-123: no author, no Arquivo. 67 and 69 need extra data or calls.

## Arquivos and Dossiês (64)
- Arquivos repository :39-91 (departamentoId matches owner or share), service :101-120, countDossiesByArquivo :132. DTO: departamentoId, enderecamentoId, status, ano, search, page, limit; no nivelAcesso.
- Dossiês repository :24-65. DTO: departamentoId, arquivoId, classeId, semArquivo, search; no status.
- Neither returns totals by status or level. Add them over the same filtered, scoped query.

## Dashboard (68, 69): A/dashboard
- dashboard.controller.ts: GET summary takes no query; admin-summary is ADMIN. Service getSummary :32-90 returns a different shape per modo.
- Repository: countTotal :98, countByFase :104, countByNivelAcesso :127, countByDestinacaoFinal :152, countArquivos :179, countPendentesClassificacao :207 (Dossiês + Documentos), countAptosTransferencia :224, countAguardandoDestinacao :247, countVencidos :259 (CURRENT_DATE), sumArmazenamentoBytes :265, countCriadosPorMes :274, countPorDepartamento :290.
- Storage is scoped to the user today; the spec wants company-wide. Limit = subscription.armazenamentoContratado (GB, nullable; subscription entity :66-68), exposed only by the SUPER_ADMIN /subscription.
- Vencidos uses the database date; elsewhere hojeNoFusoDaInstancia (@ged/utils) is used. KPI, filter and list must share one rule.

## Departments (57): A/departments
- Controller is class-level ADMIN. DTO nome, sigla, descricao, isActive. Response has no counts, icon or colour. repository.findAll is a plain find. Closed lists of icons and colours need server validation; @ged/types is a natural home.
- Non-admins see departments only through GET /auth/me (A/auth/auth.controller.ts :143-156). Linked departments come from A/user-departments, which has no active filter: **an inactivated department still appears** for ADMIN and VIEWER, and 57 asks to ignore it.
- Specs: departments.controller.spec, departments.service.spec, create-department.dto.spec.

## Classes (71): A/classes
- Controller: list :62, one :77, create :88, update :114, delete :142, temporalidades list :168 and publish :181. The Classe response has no current Temporalidade.

## Appearance and Logo (74): A/appearance
- system-appearance.controller.ts: GET needs SETTINGS_VIEW; PUT, POST logo, DELETE logo need SETTINGS_EDIT; Portal mirrors it. MAX_LOGO_SIZE 2 MB, env BRANDING_LOGO_MAX_SIZE (:30 system, :28 Portal).
- ALLOWED_LOGO_MIME_TYPES (:33 system, :29 Portal) accept **JPEG**; the ticket says PNG or WebP. Only the declared type is checked, not the content. The web form text and `accept` also say JPEG.
- logo-storage.service.ts: local disk, <UPLOADS_DIR>/branding/<scope>/logo-uuid; extension map from :18. Keep serving existing JPEG files.
- uploadLogo bumps logoVersion and deletes the old file. If both backgrounds share one file, check the other reference first.
- public/public-appearance.controller.ts: GET system, system/logo, portal, portal/logo; throttled 30/60 per min; immutable cache keyed by ?v=.
- Entities: logo_path, logo_mime_type, logo_version only.
- Colours and Logo are separate requests today, so one save button must handle partial failure.
- Specs: logo-storage.service.spec, {system,portal}-appearance.{controller,service}.spec, public-appearance.controller.spec; apps/web/test/e2e/aparencia.e2e.spec.ts uses both old routes :25-26.

## Classificar documentos (70): A/classificar-documentos
- GET dossies and documentos (departamentoId, search, page, limit), POST atomic batch. DOCUMENTS_CLASSIFY, GED only.

## Tests to extend
- apps/api/test/integration/*.integration.spec.ts: dashboard-kpis, classificar-documentos, classificacao-documentos-dossies, fases, arquivos-enderecamento, encerramento, nivel-acesso-cascata, protocolar, exclusao-pendente, lixeira, modo-uso, system, tipos-documentais.
- Database: apps/api/test/db/dashboard.repository.db-spec.ts, test-database.ts, config jest-db.json.
- Unit: documents.controller, query-document.dto, query-dossie.dto, arquivos.controller, dossies.controller, dashboard.{controller,service,repository}.

## Migrations
- File in DB/migrations, then import and list it by hand in DB/migrations/run.ts. New entity: export in DB/index.ts and add to apps/api/src/database/database.module.ts. synchronize is off.
- Latest: 1782950448000-CreateEnderecamento. IMPLEMENTER.md sets 1782950450000 + ticket*1000.

## Audit codes not written as `acao: '...'` (73)
- CLASSIFICAR_DOSSIE, CLASSIFICAR_DOCUMENTO: A/classificar-documentos/classificar-documentos.controller.ts :125-126.
- company.created, company.updated: A/company/company.service.ts :53.
- The rest of the list is in screens.md, ticket 73.
