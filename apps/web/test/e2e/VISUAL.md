# Harness de verificação visual

Prova de que uma tela funciona nos dois Temas, nos dois Modos de uso e do celular ao monitor
grande (ADR 0002 e 0004). Para cada tela, em RED e GED, a 375, 768, 1024 e 1440 px, nos Temas
claro e escuro:

- tira um print da página inteira;
- roda o axe com a regra `color-contrast`;
- mede a **rolagem lateral da página**. Tabela com rolagem própria não conta.

As duas medidas viram relatório. Com `VISUAL_STRICT=1`, qualquer uma delas falha o teste.

## Rodar

Com a API e a web de pé, numa instância **local**:

```bash
cd apps/web
export SEED_ADMIN_EMAIL=admin@ged.local SEED_ADMIN_PASSWORD='...'
pnpm test:visual                                        # tudo
VISUAL_STRICT=1 VISUAL_ROUTES='/documents*' pnpm test:visual   # só o que mudou, para valer
```

| Variável | Efeito | Padrão |
| --- | --- | --- |
| `VISUAL_ROUTES` | Rotas, separadas por vírgula. `*` no fim pega todas as que começam assim. | todas |
| `VISUAL_MODES` | `RED`, `GED` | os dois |
| `VISUAL_WIDTHS` | Larguras em px | `375,768,1024,1440` |
| `VISUAL_THEMES` | `light`, `dark` | os dois |
| `VISUAL_STRICT` | `1` falha com contraste insuficiente, rolagem lateral ou tela sem item | só relata |
| `VISUAL_OUT_DIR` | Pasta de saída, **apagada** no início de cada execução | `apps/web/visual-results/` |
| `BASE_URL` | Endereço da web | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` ou `API_INTERNAL_URL` | Endereço da API | `http://localhost:3333` |

Um valor desconhecido num filtro é erro, para nunca cobrir menos do que foi pedido.

- Chromium do Playwright: `pnpm --filter=web exec playwright install chromium`.
- **Git Bash no Windows:** exporte `MSYS_NO_PATHCONV=1`, senão `/` vira `C:/Program Files/Git/`.
- PowerShell: `$env:VISUAL_ROUTES = "/,/documents"; pnpm test:visual`.

## Modo de uso

O modo é da instância inteira. O harness o troca pela API e volta ao original no fim, mesmo com
testes falhando. Se a execução for morta no meio, a próxima restaura o modo antes de começar.

- A troca exige um Super Admin (só ele volta do GED para o RED), os dados da Empresa cadastrados
  e uma API local. Sem isso, rode com `VISUAL_MODES` igual ao modo atual.
- Cada troca atualiza a data da última alteração do modo e deixa um registro na Auditoria.
- Não rode duas execuções ao mesmo tempo contra a mesma instância.

## Telas e itens

O catálogo está em `support/visual-screens.ts`. Página nova no app sem entrada nele quebra o
teste `visual-screens.spec.ts`.

Rotas de detalhe usam itens que já existem, achados pela API: `[documentoId]`, `[arquivoId]`,
`[dossieId]` e `[usuarioId]`. O harness não cria nada. Se faltar item, a tela aparece em
"Telas não verificadas" no relatório e, no modo estrito, falha. Para uma tela num estado
específico, passe a rota pronta: `VISUAL_ROUTES='/documents?view=avulsos&page=2'`.

## Saída

Em `apps/web/visual-results/` (ignorada no git):

- `<tela>--<modo>--<largura>--<tema>.png`, por exemplo `home--red--375--dark.png`;
- `.json` de mesmo nome, com as medidas;
- `report.md`, com a tabela de contagens e, para cada falha, os seletores.

**Abra os prints.** O harness não mede:

- texto sobre degradê ou vidro (coberto por funções puras e revisão);
- texto coberto por outro elemento ou cortado por `overflow: hidden`;
- janelas, menus abertos, foco e hover;
- o menu de quem escolheu um departamento: a sessão entra como "Visualização Admin".

As animações são congeladas no estado final, e o Tema e a largura mudam sem recarregar a página.

## Linha de base (2026-12-18, antes da spec #50)

Contagens das telas antes de qualquer mudança visual, com os 688 prints conferidos por amostra.
Contraste: nós com violação em 375/768/1024/1440 px. Rolagem lateral: px além da largura da
página. As contagens dependem dos itens do banco; compare sempre com a mesma massa de dados.

Falham no modo estrito: o Portal no Tema escuro (texto do rodapé, 2,44:1) e, por rolagem
lateral, Detalhe do Documento, Aparência do Sistema, Aparência do Portal, Classificar documentos
(GED) e Sobre.

**A 375 px os números autenticados estão subestimados.** O menu lateral fica sempre aberto por
cima do conteúdo, e o axe não mede texto coberto. Quando a gaveta for corrigida, violações que
hoje estão escondidas podem aparecer.

| Tela | Rota | Modo | Contraste claro | Contraste escuro | Rolagem lateral |
| --- | --- | --- | --- | --- | --- |
| admin-aparencia-portal | `/admin/aparencia-portal` | GED | 0/0/0/0 | 0/0/0/0 | 375: +59px, 1024: +87px |
| admin-aparencia-portal | `/admin/aparencia-portal` | RED | 0/0/0/0 | 0/0/0/0 | 375: +59px, 1024: +87px |
| admin-aparencia-sistema | `/admin/aparencia-sistema` | GED | 0/0/0/0 | 0/0/0/0 | 375: +59px, 1024: +87px |
| admin-aparencia-sistema | `/admin/aparencia-sistema` | RED | 0/0/0/0 | 0/0/0/0 | 375: +59px, 1024: +87px |
| admin-assinatura | `/admin/assinatura` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-assinatura | `/admin/assinatura` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-audit-logs | `/admin/audit-logs` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-audit-logs | `/admin/audit-logs` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-departamentos | `/admin/departamentos` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-departamentos | `/admin/departamentos` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-empresa | `/admin/empresa` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-empresa | `/admin/empresa` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-enderecamento | `/admin/enderecamento` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-enderecamento | `/admin/enderecamento` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-logs | `/admin/logs` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-logs | `/admin/logs` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-modulos | `/admin/modulos` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-modulos | `/admin/modulos` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-permissoes | `/admin/permissoes` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-permissoes | `/admin/permissoes` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-plano-classificacao | `/admin/plano-classificacao` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-plano-classificacao | `/admin/plano-classificacao` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-settings | `/admin/settings` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-settings | `/admin/settings` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-sobre | `/admin/sobre` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-sobre | `/admin/sobre` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-tipos-documentais | `/admin/tipos-documentais` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-tipos-documentais | `/admin/tipos-documentais` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-users | `/admin/users` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-users | `/admin/users` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-users-new | `/admin/users/new` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-users-new | `/admin/users/new` | RED | 0/0/0/0 | 0/0/0/0 | — |
| admin-users-usuarioid | `/admin/users/[usuarioId]` | GED | 0/0/0/0 | 0/0/0/0 | — |
| admin-users-usuarioid | `/admin/users/[usuarioId]` | RED | 0/0/0/0 | 0/0/0/0 | — |
| configuracoes-assinatura | `/configuracoes/assinatura` | GED | 0/0/0/0 | 0/0/0/0 | — |
| configuracoes-assinatura | `/configuracoes/assinatura` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents | `/documents` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents | `/documents` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-arquivo-arquivoid | `/documents?arquivo=[arquivoId]` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-arquivo-arquivoid | `/documents?arquivo=[arquivoId]` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-arquivos | `/documents/arquivos` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-arquivos | `/documents/arquivos` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-arquivos-arquivoid | `/documents/arquivos/[arquivoId]` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-arquivos-arquivoid | `/documents/arquivos/[arquivoId]` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-classificacao | `/documents/classificacao` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-classificacao | `/documents/classificacao` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-classificar-documentos | `/documents/classificar-documentos` | GED | 0/0/0/0 | 0/0/0/0 | 375: +74px |
| documents-classificar-documentos | `/documents/classificar-documentos` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-documentoid | `/documents/[documentoId]` | GED | 0/0/0/0 | 0/0/0/0 | 375: +240px, 768: +111px |
| documents-documentoid | `/documents/[documentoId]` | RED | 0/0/0/0 | 0/0/0/0 | 375: +187px, 768: +58px |
| documents-dossie-dossieid | `/documents?dossie=[dossieId]` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-dossie-dossieid | `/documents?dossie=[dossieId]` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-dossies | `/documents/dossies` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-dossies | `/documents/dossies` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-exclusoes-pendentes | `/documents/exclusoes-pendentes` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-exclusoes-pendentes | `/documents/exclusoes-pendentes` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-lixeira | `/documents/lixeira` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-lixeira | `/documents/lixeira` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-temporalidade | `/documents/temporalidade` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-temporalidade | `/documents/temporalidade` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-transferencias | `/documents/transferencias` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-transferencias | `/documents/transferencias` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-upload | `/documents/upload` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-upload | `/documents/upload` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-view-avulsos | `/documents?view=avulsos` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-view-avulsos | `/documents?view=avulsos` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-view-documentos | `/documents?view=documentos` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-view-documentos | `/documents?view=documentos` | RED | 0/0/0/0 | 0/0/0/0 | — |
| documents-view-dossies | `/documents?view=dossies` | GED | 0/0/0/0 | 0/0/0/0 | — |
| documents-view-dossies | `/documents?view=dossies` | RED | 0/0/0/0 | 0/0/0/0 | — |
| home | `/` | GED | 0/0/0/0 | 0/0/0/0 | — |
| home | `/` | RED | 0/0/0/0 | 0/0/0/0 | — |
| login | `/login` | GED | 0/0/0/0 | 0/0/0/0 | — |
| login | `/login` | RED | 0/0/0/0 | 0/0/0/0 | — |
| portal | `/portal` | GED | 0/0/0/0 | 1/1/1/1 | — |
| portal | `/portal` | RED | 0/0/0/0 | 1/1/1/1 | — |
| reset-password | `/reset-password` | GED | 0/0/0/0 | 0/0/0/0 | — |
| reset-password | `/reset-password` | RED | 0/0/0/0 | 0/0/0/0 | — |
| reset-password-token-visual | `/reset-password?token=visual` | GED | 0/0/0/0 | 0/0/0/0 | — |
| reset-password-token-visual | `/reset-password?token=visual` | RED | 0/0/0/0 | 0/0/0/0 | — |
| selecionar-departamento | `/selecionar-departamento` | GED | 0/0/0/0 | 0/0/0/0 | — |
| selecionar-departamento | `/selecionar-departamento` | RED | 0/0/0/0 | 0/0/0/0 | — |
| sessao-expirada | `/sessao-expirada` | GED | 0/0/0/0 | 0/0/0/0 | — |
| sessao-expirada | `/sessao-expirada` | RED | 0/0/0/0 | 0/0/0/0 | — |
| sobre | `/sobre` | GED | 0/0/0/0 | 0/0/0/0 | 768: +30px |
| sobre | `/sobre` | RED | 0/0/0/0 | 0/0/0/0 | 768: +30px |
