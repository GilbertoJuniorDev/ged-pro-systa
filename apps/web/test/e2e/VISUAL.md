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
| `E2E_DEPARTMENT` | Nome do departamento em que a sessão entra | o primeiro da seleção |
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

A sessão entra num departamento de verdade, que vira o Departamento ativo de todas as telas. Se ela
não sair da seleção, a execução para no login, com o motivo.

Rotas de detalhe usam itens desse departamento que já existem, achados pela API: `[documentoId]`, `[arquivoId]`,
`[dossieId]`, `[usuarioId]` e `[listagemId]` (só no GED). O harness não cria nada. Se faltar item, a tela aparece em
"Telas não verificadas" no relatório e, no modo estrito, falha. Para uma tela num estado
específico, passe a rota pronta: `VISUAL_ROUTES='/documents?view=avulsos&page=2'`.

## Saída

Em `apps/web/visual-results/` (ignorada no git):

- `<tela>--<modo>--<largura>--<tema>.png`, por exemplo `home--red--375--dark.png`;
- `.json` de mesmo nome, com as medidas;
- `report.md`, com a tabela de contagens e, para cada falha, os seletores.

**Abra os prints.** O harness não mede:

- texto sobre degradê ou vidro: para o axe, o vidro vira sólido e `bg-canvas` perde o degradê
  (o print mostra os dois). O contraste sobre eles é provado em
  `packages/@ged/utils/src/theme-brand.spec.ts`, só para os tokens de texto;
- texto em gráficos (SVG) e sobre degradês que não são `bg-canvas`, como o painel de marca do
  login: o axe os dá como inconclusivos, e o relatório não os mostra;
- texto coberto por outro elemento ou cortado por `overflow: hidden`;
- janelas (veja `janelas.e2e.spec.ts`, `janelas-admin.e2e.spec.ts` e `janelas-acervo.e2e.spec.ts`,
  que mede o contraste da janela aberta e grava os prints), gaveta, dicas e menus da
  barra lateral (veja `barra-lateral.e2e.spec.ts`), menu de ações e espera, vazio e erro das
  tabelas (veja `tabelas-admin.e2e.spec.ts`), outros menus abertos, foco e hover;
- a troca de departamento pela Tarja (veja `tarja.e2e.spec.ts`);
- o aviso "Não foi possível carregar os seus departamentos", na seleção e nas telas de trabalho, que só
  aparece com a API parada: confira à mão se mudar `falha-no-perfil.tsx`;
- Aparência com Logos enviados, aviso de contraste e falha parcial (veja `aparencia.e2e.spec.ts`, que
  mede e grava os prints desses estados);
- as telas de entrada com Paleta extrema, Logos enviados, erro nos campos, recuperação de senha e teclado
  aberto (veja `login.e2e.spec.ts`, que mede e grava os prints desses estados);
- a ordem do Tab, o nome e o foco visível de cada controle (veja `teclado.e2e.spec.ts`);
- o tamanho dos alvos numa tela sensível ao toque (veja `toque.e2e.spec.ts`): o harness emula mouse;
- o Portal com Paleta extrema, nomes longos, Logos enviados e a janela de cadastro (veja
  `portal.e2e.spec.ts`, que mede e grava os prints desses estados);
- a edição de uma Classe, um plano de 780 Classes com nomes longos e o histórico da Temporalidade (veja
  `plano-temporalidade.e2e.spec.ts`, que mede e grava os prints desses estados);
- gráficos do Dashboard com muitas categorias, nomes longos e Paleta extrema (veja
  `dashboard-graficos.e2e.spec.ts`, que mede e grava os prints desses casos);
- a confirmação da troca de RED para GED e o Sobre de quem não é Super Admin (veja
  `empresa-sobre.e2e.spec.ts`, que mede e grava os prints desses estados);
- o cadastro de usuário em RED e GED, os perfis de uma pessoa (dados, trocados, sem poder ser dados e os
  próprios), a lista com todos os departamentos e o registro da Auditoria aberto (veja `usuarios-auditoria.e2e.spec.ts`, que mede e grava os prints desses estados);
- criar e editar um perfil em RED e GED, as ações com o motivo de não poder e a troca de modo com perfis que
  guardam permissões do GED (veja `perfis.e2e.spec.ts`, que mede e grava os prints desses estados);
- o Protocolo preenchido, enviando, com falha, com campos a corrigir e o comprovante (veja
  `protocolo.e2e.spec.ts`, que mede e grava os prints desses estados);
- o Detalhe do Documento nas Fases Intermediária e Permanente, com exclusão pendente, de outro departamento e
  não encontrado (veja `detalhe-documento.e2e.spec.ts`, que mede e grava os prints desses estados);
- mudar um Documento de departamento e torná-lo Sigiloso, com quem vai poder abri-lo (veja
  `acesso-ao-documento.e2e.spec.ts`, que mede e grava os prints dessas janelas);
- as filas de quem tem uma permissão só, com os itens que a pessoa vê e não pode tratar, e a janela "Definir
  categoria" (veja `gestao-por-permissao.e2e.spec.ts`, que mede e grava os prints desses estados);
- ícones e cores dos departamentos: uma instância recém-semeada só tem os neutros. Cadastro, seleção
  com busca, Tarja aberta e inativação são medidos em `departamentos.e2e.spec.ts`, que cria e apaga
  os próprios departamentos.

As animações são congeladas no estado final, e o Tema e a largura mudam sem recarregar a página.

## Linha de base (2026-12-23, ticket #76)

As 43 telas do catálogo passam no modo estrito em RED e GED, nas 4 larguras e nos dois Temas: nenhuma
falha de contraste nem rolagem lateral. Qualquer falha nova é regressão. A última execução completa é
do #76; cada ticket seguinte confere as telas que mudar.

`/documents/dossies` só desvia para `/documents?view=dossies`. Numa primeira compilação lenta, o desvio
pode cair no meio da medida ("Execution context was destroyed"): rode a rota de novo, sozinha.

No #55, `/configuracoes` entrou no lugar de `/admin/settings`, e `/admin/plano-classificacao` saiu: os
dois endereços antigos só desviam (`MOVED_ROUTES`, em `middleware.ts`).

No #64, `/documents/arquivos/[arquivoId]` saiu do catálogo: o endereço desvia para
`/documents?arquivo=[arquivoId]`, que já estava nele. São 43 telas.

No #74, `/admin/aparencia` e `/admin/aparencia?aba=portal` entraram no lugar das duas telas de
Aparência, que agora só desviam. Continuam 43.

No #72, `/admin/sobre` saiu (só desvia para `/sobre`) e a aba `/admin/empresa?aba=modo-uso` entrou.
Continuam 43.

No #80, `/admin/perfis` entrou. São 44 telas.

No #83, `/admin/modulos` e `/admin/permissoes` saíram: só desviam para `/admin/perfis`. São 42 telas.
