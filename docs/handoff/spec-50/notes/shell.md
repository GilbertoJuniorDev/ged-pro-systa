# Shell (tickets 52-57, 62)
Base: slot-b at 1ef9556. W = apps/web/src, A = apps/api/src/modules, DB = packages/@ged/database/src. Anything uncertain is said in place.

## Theme derivation (52)
- packages/@ged/utils/src/theme.ts: contrastRatio :89, WCAG_AA_CONTRAST :98, readableForeground :107 (dark ref #0f172a :100), deriveColorScale :265, deriveThemeScales :377 (old Portal model), THEME_MODES :402, SEMANTIC_TOKEN_NAMES :408, classifyPrimaryAdjustment :446, NEUTRAL_SHADES :466, STATUS_COLORS :486, meetsContrast :498, deriveSemanticTokens :551. Spec theme.spec.ts: DEFAULT_PALETTE :197, extreme palettes :235-242.
- W/lib/theme-style.ts: DEFAULT_SYSTEM_PALETTE :43, DEFAULT_PORTAL_PALETTE :49; buildSystemThemeCss; buildPortalThemeCss (old model, re-tints indigo/sky/slate inside .ged-portal; removed in 75).
- Generated CSS must stay unlayered. `:root:root` is DARK and `:root:root.light` overrides it. If light becomes the default, flip the no-class case too.
- New tokens also need registering in W/app/globals.css `@theme inline` :17-37. Fallback portal vars :41-49.
- globals.css motion: keyframes :52-83, animations :110-116 (0.35s, 2.5s, 8s blob); prefers-reduced-motion :143-157 skips spin/pulse and Tailwind transitions. No prefers-reduced-transparency and no `@supports backdrop-filter` anywhere.
- ADR 0004 and the glossary entries are already in the repo.

## Every place holding the default Palette (old: #4f46e5 / #0ea5e9 / #0f172a; Portal background #f8fafc)
- packages/@ged/types/src/index.ts :974-999 (DEFAULT_SYSTEM_APPEARANCE, DEFAULT_PORTAL_APPEARANCE)
- W/lib/theme-style.ts :43, :49; W/lib/appearance.ts :26, :31; W/app/global-error.tsx :5-10
- W/components/dashboard/chart-colors.ts (own hex series, chosen against the old surfaces)
- Forms: W/app/(dashboard)/admin/aparencia-sistema/_components/system-appearance-page-client.tsx :35-37, :75-77; aparencia-portal/_components/portal-appearance-page-client.tsx :38-44, :85-87
- API: A/appearance/system-appearance.service.ts :65-74, portal-appearance.service.ts :76-78 (defaults served when useDefaultTheme is true)
- Entities: DB/entities/appearance-setting.entity.ts (three column defaults, background :21); portal-appearance.entity.ts (same columns)
- Migration 1782950400015-CreateAppearanceSettings.ts :13, :36 (column DEFAULTs and the inserted singleton rows). 1782950400016 adds use_default_theme, default false.
- Data migration: system and Portal triples differ in background, so match each separately; compare with lower() (the DTO accepts both cases); change the column DEFAULTs too.
- Specs with old colours: appearance service/controller specs, public-appearance.controller.spec, theme-style.spec :121 :146, palette-theme-preview.spec :26, use-system-appearance.spec :40, portal-search-filter.spec :44, theme.spec.

## Theme provider
- W/providers/theme-provider.tsx: defaultTheme="dark", enableSystem=false, class attribute, storage key `theme`. next-themes writes storage only on setTheme, so users who never toggled get the new default.
- W theme-toggle.tsx (+spec). useChartPalette treats an unresolved theme as dark.

## Fonts, Logo, branding (53)
- W/app/fonts.ts: only Plus Jakarta Sans (next/font/google, --font-ged-sans). No Sora. globals --font-sans :36.
- W/components/branding/logo.tsx (+spec :27, :79): WORDMARK 'GED Pro' :15-18; scope system or portal; variant mark or mark+wordmark; embedded SVG mark; falls back on image error. URL from buildLogoUrl, W/lib/appearance.ts :69.
- `<Logo>` is used only in login-page-client.tsx :17, sidebar.tsx :271, portal-header.tsx :12 (name written as text at :14).
- Own mark or name instead of `<Logo>`: mobile-top-bar.tsx :23, department-selector-client.tsx ~:66-73, reset-password/page.tsx :16, session-expired-client.tsx :40, appearance-preview.tsx :93, palette-theme-preview.tsx :60.
- **No image, icon or font file exists in the git repo.** The isotipo PNG asked for by 53 must be supplied. No favicon either.
- **W/middleware.ts :104 matcher** excludes only api, _next/static, _next/image, favicon.ico. Files in public/ and app/icon.png would redirect anonymous visitors to /login. Extend the matcher.
- W/app/layout.tsx: title 'GED Pro', no title template; each page hard-codes "... — GED Pro".

## Product name
- API: apps/api/src/main.ts :64, :85; mail.service.ts :29, :41 (+spec :34, :153); critical-error.hbs :6, :130, :180; reset-password.hbs :88, :112; system.service.ts :23 (+specs, apps/api/test/integration/system.integration.spec.ts :90, system-version.dto :21).
- Web: metadata of nearly every page.tsx (grep "GED Pro"); company-page-client.tsx :111; dashboard-greeting.tsx :14; sobre/page.tsx :7, :15; changelog-card.tsx :12; version-card.tsx (fallback name); support-card.tsx (suporte@gedpro.com.br, docs.gedpro.com.br).
- Footers: login-page-client.tsx :31, reset-password/page.tsx :28, session-expired-client.tsx :112, portal-footer.tsx :9 (year is dynamic there).

## Sidebar (54)
- W/components/layout/sidebar.tsx :266: no space between `md:translate-x-0` and the open/closed class. The classes fuse, so the closed state never applies on mobile. From reading the code, this is the cause of the stuck menu; not reproduced in a browser.
- Overlay :361, close button :274, both md:hidden (768 px). No Esc, no focus handling. Ticket wants drawer below 1024, icons 1024-1279, full from 1280.
- AccordionItem :53; item filter :233-235 (module, modo, permission); work items hidden when viewMode is 'admin' :285; admin items :305 are filtered by role only, so new Configurações items need the full filter. Footer :319-354: ThemeToggle, department, "Modo X" :350, UserMenu. Spec sidebar.spec.tsx (wordmark :44, Temporalidade :228).
- dashboard-shell.tsx holds sidebarOpen; pages render their own `<main>`. mobile-top-bar.tsx is md:hidden.
- user-menu.tsx (+spec): Trocar Departamento, Sair; closes on outside mousedown only. role="menu" :81.

## Nav items (55): W/components/layout/sidebar-nav-items.ts
- Work: Dashboard :19, Acervo :27 {Explorador :34, Arquivos :42, Protocolar :50, Classificação :58, Lixeira :66, Exclusões pendentes :76}, Gestão documental :89 {Classificar documentos :97, Temporalidade :105, Transferências :113}, Minha Assinatura :123, Sobre :131.
- Admin: Setup :142 {Usuários :151, Módulos :159, Permissões :168, Aparência do Sistema :177, Aparência do Portal :185, Departamentos :193, Audit Logs :201, Versão do Sistema :210}.
- Reachable only from cards in admin/settings/_components: Empresa, Endereçamento, Plano de Classificação, Tipos documentais, Assinatura, Logs de erro. The page also has PerformanceMonitor and a Backup card. No Portal item.

## Gating
- W/middleware.ts: public /login, /reset-password, /portal; /admin needs ADMIN or SUPER_ADMIN; SUPER_ADMIN only: /admin/modulos, permissoes, audit-logs, assinatura, logs; /documents needs module 'documentos'. /configuracoes/assinatura and /sobre: any logged-in user. admin/layout.tsx repeats the ADMIN check.

## Department selection and active department (56, 57)
- Stored in the JWT session, W/lib/auth.ts: selectedDepartmentId and viewMode ('department', 'admin' or null), set via useSession().update(). Not in localStorage.
- session.departamentos = {id, nome}: A/auth/auth.controller.ts :143-156. SUPER_ADMIN gets all active departments; **ADMIN and VIEWER get only linked ones**. Icon, colour and sigla need this response and the auth types extended. Linked ones include inactive departments (no active filter in A/user-departments repository).
- login-form.tsx :50 pushes to /selecionar-departamento; (dashboard)/layout.tsx :22-24 redirects there if nothing is selected; department-selector-client.tsx has no auto-entry, search or last-used memory. "Visualização Admin" sets selectedDepartmentId null and viewMode 'admin'.
- **apps/web/test/e2e/support/login.ts looks for the "Visualização Admin" button.** It skips quietly if absent, leaving the visual harness on the selection page.
- Consumers: hooks/use-department-filter.ts (admin free, incl. "Todos"; others locked) in explorer panels and arquivos-page-client; URL param `depto` (use-explorer-params.ts); own copy in transferencia-list.tsx :109-144; create-arquivo-dialog, create-dossie-dialog, upload-document-form read selectedDepartmentId.
- Ignore it today: Classificar, Lixeira, Exclusões pendentes, Dashboard.
- useDepartments() in document detail, dossie-documents-panel, edit-dossie-dialog, arquivo-detail, confidentiality-section calls GET /departments (ADMIN only): others get 403 and see "—".

## Modo and login (62)
- hooks/use-modo-uso.ts reads session.user.modoUso (default GED). Before login nothing exposes it: GET /modo-uso is authenticated and /public/appearance/system has no modo. **62 needs a small public API addition.**
- Files: (auth)/login/_components/{login-page-client, login-form, recovery-form}.tsx, (auth)/reset-password, (auth)/sessao-expirada (+spec). login-form.tsx :72 placeholder is "voce@empresa.com.br" (ticket: seu@email.com.br). Keep data-testid email/password/submit (e2e contract).
