# apps/web — Frontend Next.js

Regras gerais e de TypeScript: [`/AGENTS.md`](../../AGENTS.md). Este guia cobre só o que é específico do web.

## App Router (Next.js 15 — verificado)

- `page.tsx` = **Server Component**: define `metadata` e o shell/heading; delega interatividade.
- Interatividade em `*-page-client.tsx` (ou form/list) com `'use client'`, sob pasta co-localizada `_components/`. Ex.: `admin/users/page.tsx` → `components/admin/user-list.tsx`.
- Route groups: `(auth)` (login, reset-password, convite — sem chrome) e `(dashboard)` (protegido). Guards em duas camadas: `src/middleware.ts` (redirect de não-autenticado, quem abre cada endereço, ida à seleção de departamento, redirect para `/sessao-expirada` quando o refresh token morre) e `auth()` em `app/(dashboard)/layout.tsx`.
- Nomes: arquivos kebab-case, componentes PascalCase, hooks `useX`.

## Dados — sempre via apiClient + React Query

Nunca chamar `fetch` direto. Fluxo em hook `src/hooks/use-*.ts`:

```ts
'use client';
export function useAlgo() {
  const { data: session } = useSession();
  return useQuery({
    queryKey: ['algo'],
    queryFn: () => apiClient.get<Algo[]>('/algo', { token: session?.user?.accessToken }),
    enabled: !!session?.user?.accessToken,
  });
}
```

- `apiClient` (`lib/api-client.ts`): `get/post/put/patch/delete`, injeta `Authorization: Bearer` via `{ token }`, **desembrulha `.data`** do envelope, lança `ApiError` (`statusCode`, `code`). Uma consulta recusada com 400, 403 ou 404 não é repetida (`lib/query-retry.ts`).
- **Token vencido**: `apiClient`, `upload` e `downloadFile` renovam a sessão e repetem o pedido uma vez, só quando a API recusou o token antes da rota (`RECUSA_DO_TOKEN`). A recusa vale mais que o relógio da web: o navegador diz qual token foi recusado e o servidor da web o renova. Nada mais se repete: uma escrita pode já ter valido. Um caminho novo até a API passa por `comSessaoRenovada`.
- Mutações: `useMutation` → `queryClient.invalidateQueries({ queryKey: [...] })` no `onSuccess` + toast `sonner` (`toast.success`/`toast.error`).
- Ato sobre Arquivo, Dossiê ou Documento: `invalidarAcervo(queryClient)` (`hooks/invalidar-acervo.ts`), que alcança toda lista e contagem que o mostra. Ao excluir, passe também o id: o detalhe dele não é buscado de novo.
- `Combobox` de Arquivo ou Dossiê: `useOpcoesDeArquivo`/`useOpcoesDeDossie` (`hooks/use-opcoes-do-acervo.ts`). Buscam no servidor e mantêm a opção escolhida mesmo fora do resultado.

## Formulários

react-hook-form + Zod + `zodResolver`. Mensagem de erro: `text-xs text-danger`; campo inválido: `border-danger focus:ring-danger`. Referência: `components/admin/create-user-form.tsx`. `Combobox`/`DatePicker`/`Checkbox` são **controlados** — usar `Controller`, nunca form não-controlado.

Formulário longo em janela: campos em `FormSection` (título de seção), dado que a pessoa vê mas não preenche em `ReadOnlyField`, regra explicada em `InfoNote`. Criar e editar usam os mesmos campos (`ArquivoFields`, `DossieFields`). Departamento: `DepartamentoField`, sempre só para leitura; na edição recebe `nome`, o do próprio item, e o departamento nunca vai no envio. Só o Documento muda de departamento: `DepartamentoDoDocumentoField` oferece aqueles em que a pessoa pode protocolar.

**Protocolar** (`/documents/upload`, `UploadDocumentForm`):

- O envio é `apiClient.upload` (com progresso) e leva um `envioId` por ficheiro (`lib/envio-id.ts`). Repetido pela mesma pessoa, a API devolve o já registrado com `jaRegistrado`, então tentar de novo nunca duplica. Não gere outro id numa nova tentativa.
- **Vários** (até 20, `documentos-escolhidos.ts`): cada um é um pedido à mesma rota, um de cada vez, com o próprio `envioId` (`use-envio-de-varios.ts`). Os campos do formulário valem para todos; cada um tem o próprio nome e, se ajustado, Tipo documental, data e validade (`pedido-do-protocolo.ts`). Com um só, nada disso aparece. A falha de um não para os outros, e só os que falharam vão de novo.
- **Fundamento** (`fundamento.ts`, `FundamentoField`): obrigatório no Restrito e no Sigiloso, também para quem não muda o nível; não existe no Público. Em `EditConfidentialityDialog`, um Documento anterior a ele só o pede quando o nível muda.
- A falha fica na tela, com o que foi digitado; o hook não mostra toast de erro.
- O departamento é o de quando o formulário abriu. Trocado em outra aba, o envio espera a pessoa confirmar o novo.
- O nome vem do ficheiro só enquanto a pessoa não digitou outro.
- `ComprovanteProtocolo` mostra o que a API devolveu, nunca o digitado, com a hora de São Paulo (`dataHoraNoFusoDaInstancia`), e diz que não é certificado.
- Clique real: `test/e2e/protocolo.e2e.spec.ts`.

## Janelas

Toda janela do app usa `Dialog` (`components/ui/dialog.tsx`); pergunta curta usa `ConfirmDialog`. Não há mais janela com fundo, foco ou fechamento próprios: não crie outra. Monte para abrir, desmonte em `onClose`:

```tsx
{alvo && (
  <Dialog
    title="Editar local"
    onClose={() => setAlvo(null)}
    onSubmit={handleSubmit(salvar)}      // RHF, ou uma função simples
    submitLabel="Salvar"
    pendingLabel="Salvando…"
    isPending={mutation.isPending}       // nada fecha durante o envio
    isDirty={formState.isDirty}          // estado simples: isDirty={motivo !== ''}
  >
    …campos…
  </Dialog>
)}
```

- A base já faz: X, Esc, toque fora e Cancelar; aviso de descarte (também no voltar e ao recarregar); foco que entra, fica e volta; rolagem do fundo travada; tela cheia abaixo de 768 px com rodapé fixo acima do teclado virtual; nome e descrição acessíveis. Não refaça nada disso na tela.
- `onClose` só é chamado quando pode mesmo fechar. Depois de salvar, feche mudando o estado direto, sem passar pelo aviso. Se o envio falhar, deixe a janela aberta: o aviso (toast) aparece por cima dela.
- Outras props: `description` (texto ou JSX, lido pelo leitor de tela ao abrir; em `ConfirmDialog` é obrigatória), `tone="danger"` em ato destrutivo, `submitDisabled` quando falta algo obrigatório, `cancelLabel`. Em `ConfirmDialog` os nomes são `confirmLabel`, `onConfirm` e `onCancel`.
- Sem `onSubmit` a janela é de leitura: só o X, sem rodapé. `size`: `sm`, `md` (padrão) ou `lg`. `compact` mantém pequena no celular; use só em pergunta curta, nunca com formulário.
- O foco inicial vai para o primeiro campo; para outro elemento, `data-autofocus` nele.
- O foco volta a quem o tinha ao abrir. Aberta por um item de menu, feche o menu devolvendo o foco ao botão dele **antes** de montar a janela.
- Esc e toque fora valem só para a camada de cima (`components/ui/layers.ts`). Suspenso novo: `usePopover`, como em `Combobox` e `DatePicker`. Para ter ao menos a largura do campo: `min-w-[var(--anchor-width,100%)]`, nunca `min-w-full`. Não registre `keydown` de Esc no `document`.
- Suspenso ao lado do botão, em vez de abaixo: `usePopover(open, onClose, { side: 'right' })`. Dica de botão só com ícone: `Tooltip` (`components/ui/tooltip.tsx`), com `aria-label` no botão; a dica é só visual.
- `<dialog>` e suspensos abrem na camada superior do navegador **sem sair do lugar no DOM**: herdam o Tema do trecho (Portal incluído) e não ficam presos em `glass`. Não use `createPortal` para janela. Não monte uma janela dentro do `<form>` de outra: ponha-as lado a lado.

**Ao criar ou redesenhar uma janela:**

1. Na tela ficam só os campos: fundo, cartão, título, X, `<form>` e botões são do `Dialog`.
2. Ligue `isPending` à mutação e `isDirty` a **todo** o estado editável: o que vive fora do RHF em `useState` entra também (`formState.isDirty || guarda !== inicial`). Dê `defaultValues` completos ao `useForm`; preencher depois com `setValue(..., { shouldDirty: true })` marcaria a janela como alterada sem o usuário mexer, então use `reset` ou, para um campo só, `resetField(campo, { defaultValue })`. Não chame `reset` quando o item é recarregado por trás da janela: apagaria o que o usuário digitou.
3. Feche em `onSuccess`, nunca em `onSettled`, se houver dados digitados.
4. No Portal a janela sai clara e com a Paleta dele, porque `buildPortalThemeCss` declara os `--ged-*` em `.ged-portal`: monte-a dentro desse wrapper.
5. Prove no navegador, com clique real: abrir, fechar, descartar e salvar. Inclua a janela no catálogo `test/e2e/support/janelas-admin.ts` ou `janelas-acervo.ts`. No Jest, `showModal` vem de `jest.setup.ts`.

## Tabelas

Lista nova ou migrada usa `ListTable` (`components/ui/list-table.tsx`): tabela a partir de 768 px, cartões abaixo. `<table>` escrita na tela é o modelo antigo.

```tsx
<ListTable
  label="Arquivos"
  columns={[
    { header: 'Nome', cell: (a) => a.nome, note: (a) => a.pendente && <PendenteBadge /> },
    isGed && { header: 'Fase', cell: (a) => <FaseBadge fase={a.fase} /> },
    { header: 'Dossiês', cell: (a) => a.dossiesCount, align: 'right', className: 'tabular-nums' },
  ]}
  rows={data?.data}                        // undefined = carregando; [] = vazio
  rowKey={(a) => a.id}
  rowLabel={(a) => a.nome}                 // "Ações de {nome}", "Selecionar {nome}"
  error={isError && 'Erro ao carregar os arquivos.'}
  empty={{ icon: <Archive className="size-8" aria-hidden="true" />, title: 'Nenhum arquivo.' }}
  rowHref={(a) => `/documents?arquivo=${a.id}`}
  actions={(a) => [
    canEdit && { label: 'Editar', icon: Pencil, onSelect: () => setEditTarget(a) },
    { label: 'Remover', icon: Trash2, tone: 'danger', onSelect: () => setDeleteTarget(a),
      disabledReason: a.temDossies ? 'Este Arquivo tem Dossiês.' : undefined },
  ]}
/>
{data && <Pagination total={data.total} page={data.page} limit={data.limit} onPageChange={setPage} itemLabel={['arquivo', 'arquivos']} />}
```

- A base já faz: cartão com o nome de cada campo, espera, vazio e erro na mesma moldura, fundo sólido, alvos de 44 px e semântica de tabela nas duas formas. A linha existe **uma vez** no HTML e o CSS decide a forma: não escolha em JavaScript nem escreva uma lista à parte para o celular.
- **Colunas**: a primeira é o título do cartão; `header` é único. `className` estiliza só o valor; corte de texto só na tabela (`md:max-w-xs md:truncate`), para o cartão mostrar tudo. `note` fica abaixo do valor e fora do link da linha: selo com link vai nele, nunca dentro de `cell` da primeira coluna.
- **Abrir a linha**: `rowHref` (página) ou `onRowOpen` (janela). A linha toda é clicável, e o primeiro campo vira o link ou botão que recebe o foco. Não ponha `onClick` em `<tr>`.
- **Lista mais larga que a tela**: a moldura rola, com sombra na borda enquanto houver coluna escondida (`useMoreColumns`), e a coluna de ações fica presa à direita.
- **Ações** (`ActionMenu`, também fora de tabela): menu com teclado e toque; `tone: 'danger'` vai para o fim, separada. Com uma ação só aparece o botão dela, sem menu (`alwaysMenu` mantém o menu, para um ato destrutivo fora de lista). Para desabilitar, `disabledReason`, sempre com o motivo. O foco volta ao botão do menu antes de `onSelect`, então a janela aberta o devolve para lá.
- **Seleção em lote**: `selection={{ selected, onChange, allLabel }}`, com ids de `rowKey`; os de outras páginas são preservados. `disabledReason: (linha) => motivo` impede de escolher a linha e mostra o motivo nela; "selecionar todos" pula essas linhas, e uma já escolhida ainda pode sair.
- **Destaque**: `isHighlighted` põe uma faixa de atenção, só visual. Diga o motivo em texto numa coluna.
- Ordenação não existe: nenhuma tabela ordena hoje. Filtros e `Pagination` ficam na tela, fora da tabela.
- **Foco quando a linha some** (excluída, restaurada, classificada): a base o leva à linha que ocupou o lugar ou, sem linhas, à tabela. Não trate isso na tela.
- `Pagination` pede a última página quando a atual não existe mais.

**Listas do Acervo** (em `components/documents/explorer/`; a de Arquivos, em `components/documents/arquivos/`):

- **Indicadores**: `StatFilters`. Cada um é um link, e o número é o total da lista que ele abre, com a busca e os demais filtros mantidos. Os totais vêm da API, com os filtros da lista e sem a página: nunca os conte em `data`. Com filtro ligado, passe `note` dizendo o que contam.
- **Filtros**: `FilterBar` com `FilterSelect` (`onSearch` quando as opções passam de uma página). O estado é o endereço, por `useExplorerParams`: `setParams` para mudar, `hrefFor` para links. Valor inválido no endereço vale como nenhum. Filtro novo entra em `ExplorerParams`, em `FILTROS` e em `setTab`.
- **Menu da linha**: `rowActions` (`components/documents/row-actions.ts`) fixa ordem, nomes e ícones. O que se faz com um Documento, Dossiê ou Arquivo segue só `acoes` do item, que a API informa, e não a permissão no Departamento ativo: um Público se baixa sem perfil. Criar é que pede a permissão no Departamento ativo. A edição mostra como leitura o que a pessoa não pode mudar, e não o envia (`PodeNoDossie`, `PodeNoArquivo`). A permissão no Departamento ativo abre a tela da fila; o item que a pessoa vê e não pode tratar fica na lista, sem ação nem seleção, e diz por quê.
- **Trilha**: `ExplorerBreadcrumb`, no topo da página.
- **Arquivos**: `ArquivosList` é a mesma lista no Acervo e em `/documents/arquivos`; mude-a num lugar só. Não há tela de detalhe: abrir um Arquivo é `/documents?arquivo=<id>` (`ArquivoPanel`), com os dados e os atos dele, e o endereço antigo desvia no `middleware.ts`. Os atos vêm de `useArquivoAcoes`, e Remover depende de `temDossies`, não de `dossiesCount`, que só conta os do Departamento ativo.
- **Dossiês**: `DossiesTable` serve à aba, a Avulsos e ao Arquivo aberto. Dentro de um item, os filtros do endereço são da lista de onde se veio: só a busca do próprio nível vale. Um Dossiê ou Arquivo que não é do Departamento ativo, ou é de um inativo, abre por link com o aviso acima e o conteúdo lido dele mesmo (`conteudo-guardado.tsx`); num Arquivo só compartilhado, quem tem perfil também no dono vê os Dossiês assim, e aos demais a tela diz que ficam com o dono, sem dizer se há algum.
- **Local de um Arquivo**: `LocalDoArquivo` (`resumido` nas listas): o caminho no Endereçamento, "Digital" ou "Sem local".
- **Validade**: mostre com `ValidadeDoDocumento`. Quem decide se venceu é a API (`vencido`); não compare datas na web. Data sem hora se formata com `formatarDataCivil`.
- **Classe no RED** chama-se "Categoria" e só aparece se algum item da lista inteira a usa (`usaClasse` nos totais), nunca olhando só a página.

**Detalhe do Documento** (`/documents/[id]`):

- `GET /documents/:id` traz `acoes` (o que a pessoa pode fazer com ele), `departamentoNome` (mesmo inativo ou de fora), `protocoladoPor` e `protocoladoPorId`. Cada ação aparece só por `acoes`; dar Classe, com as regras de `components/documents/atos-de-classificacao.ts`. Excluir fica sempre no menu (`alwaysMenu`).
- **Dossiê e Arquivo**: `useLocalizacaoDoDocumento` lê cada um na rota dele. Quem decide o acesso é a API: num 404, a trilha e os campos não dizem o nome. Não acrescente esses nomes à resposta do Documento.
- **Ciclo de vida** (`components/documents/ciclo-de-vida.tsx`, só GED): mostra só datas que a API envia e, sem data, o motivo. Não calcule prazo nem estimativa na web.
- Campo vazio diz "Não informado"; não o esconda.
- Clique real, com administrador e usuário comum: `test/e2e/detalhe-documento.e2e.spec.ts`.

**Gestão documental** (só GED; a barreira do RED é a do layout, `SomenteGed`):

- **Classificar**: cada item da fila traz `impedimento` e `diasSemClasse`, da API. Com impedimento, o item aparece, não é selecionável nem tem ação, e o motivo sai de `impedimentos.ts`; não o deduza na tela. O lote grava o que pode: o que ficou de fora vem em `itensNaoClassificados`, com o motivo, e continua na seleção. Se nada pôde ser gravado, a mesma lista vem em `error.details` (`ApiError.details`).
- **Item** é um Dossiê inteiro ou um Documento avulso (`ItemGestaoDto`). Avaliação, Transferências, Recolhimento e Eliminação listam itens, com as peças de `components/gestao-documental/`: regra, `pendencia` e `impedimento` vêm da API, e a tela só os traduz.
- **Transferências**: a lista tem todos os itens em Fase Corrente; os indicadores contam Documentos, como o Dashboard. O que ainda não pode ser transferido aparece com o motivo (`SituacaoTransferencia` ou, por falta de permissão, a nota da linha), nunca é filtrado na web. Antes do prazo, transferir exige justificativa.
- **Eliminação**: os botões da Listagem são só os de `acoes`; quem a montou lê por que a decisão não é dele (`montadaPorVoce`). Enquanto `EXECUCAO_DE_ELIMINACAO_DISPONIVEL` é `false`, Executar aparece desabilitado, com o motivo. Nunca diga "excluir" na Eliminação.
- **PDFs** (guias, termos, Listagem, Edital) baixam por `useBaixarPdf`, com a sessão; nunca por link direto.
- **Comissão e Edital**: aba de Empresa e modo de uso, só no GED (`comissao-section.tsx`).
- Clique real, com administrador e com usuário comum: `test/e2e/gestao-documental.e2e.spec.ts` e `test/e2e/avaliacao-e-eliminacao.e2e.spec.ts` (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`).

**Plano de Classificação e Tabela de Temporalidade** (`components/admin/plano-classificacao/` e `documents/temporalidade/`):

- **Plano**: `ClasseTree` é a árvore (padrão "tree view" da ARIA: uma parada do Tab, setas, Home, End, `*`, letras); o que está expandido e a busca ficam em `useArvoreClasses`, e as contas, puras, em `arvore-classes.ts`. A edição (`ClasseEdicao`) é painel ao lado a partir de 768 px e `Dialog` abaixo, com o mesmo formulário: girar o aparelho não perde o digitado. Escolher entre os dois é o caso de `useMediaQuery`, que só serve ao que aparece depois de um ato da pessoa.
- A tela não usa `overflow-y-auto` no `<main>`: quem rola é a casca, e só assim o painel `sticky` fica à vista.
- **Prazos e Destinação só na Tabela de Temporalidade.** O Plano leva a ela por `?classe=<id>`. Uma versão publicada nunca muda: "Editar prazos" parte da vigente e publica outra. A tabela lê `GET /classes/temporalidades-vigentes`, uma consulta para o plano inteiro; não peça o histórico Classe a Classe.
- **No RED** a tela se chama Categorias: textos em `usePlanoVocabulario`, recusas da API em `lib/recusas-de-classe.ts` (pelo código `RECUSA_DE_CLASSE` de `@ged/types`, que vem em `error.details.recusa`; recusa nova ganha um código e entra lá) e o nome no menu em `noRed`.
- Criar, editar, remover e publicar pedem `GERENCIAR_CLASSIFICACAO`, como na API; sem ela a tela é de leitura.
- Clique real, com administrador e usuário comum: `test/e2e/plano-temporalidade.e2e.spec.ts`.

**Dashboard**: os indicadores ficam em `components/dashboard/dashboard-indicadores.tsx`, um por linha, com o atalho para a lista que o número conta (e a permissão que a tela exige, em `permissao`). O número vem do resumo do Departamento ativo, contado na API com o filtro dessa lista: mude os dois juntos. O armazenamento é da empresa inteira. Clique real: `test/e2e/dashboard.e2e.spec.ts`.

**Gráficos do Dashboard**: `ChartCard` (moldura e mensagem própria de vazio) com `BarList`, barras em HTML com rótulo e valor em texto e uma cor só, a primária: categoria nunca depende da cor. Muitas categorias passam por `agruparMenores` ("Outros"), e os itens sem categoria ficam numa barra neutra à parte. O que o gráfico não mostra é dito em `note`; número com link vem da mesma conta da lista aberta. Recharts só para evolução no tempo, com `CHART_COLORS` e uma lista `sr-only` com os valores. Clique real, Paleta extrema e casos-limite: `test/e2e/dashboard-graficos.e2e.spec.ts` (o departamento precisa de uma Classe de Guarda permanente).

**Migrar uma tabela antiga:**

1. Cada `<th>`/`<td>` vira uma coluna; os botões da linha viram `actions`, com as mesmas condições de permissão. Status repetido nos cadastros: `AtivoBadge`.
2. Apague o esqueleto, o `return` antecipado de erro, a linha de vazio e a lista só do celular. Com valor padrão `[]` no hook, passe `rows={isLoading ? undefined : itens}`.
3. Se a tabela estava dentro de um cartão com título, ponha o título acima dela: a moldura é da base.
4. No Jest, as ações ficam em `menuitem` depois de abrir "Ações de …". No navegador, inclua a tela em `test/e2e/tabelas-admin.e2e.spec.ts` ou num teste como ele.

## Estilo

- Tailwind **v4 CSS-first** (sem `tailwind.config`). Merge de classes: `cn()` de `lib/utils`.
- **Cor só por token semântico** (ADR 0002 — *Tokens semânticos derivados de Paleta × Tema*; vocabulário no `GLOSSARY.md`). Os tokens são derivados da **Paleta** (cores do admin) × **Tema** (claro/escuro do usuário) em `lib/theme-style.ts` e emitidos como `--ged-*`; com eles a tela já fica certa nos dois Temas e com qualquer Paleta.
- Utilities disponíveis (qualquer prefixo de cor: `bg-`/`text-`/`border-`/`ring-`/`divide-`/`fill-`…, com modificador de opacidade, ex. `bg-danger/10`):
  `background`, `surface`, `surface-elevated`, `foreground`, `muted-foreground`, `border`, `ring`, `primary`, `primary-hover`, `primary-soft`, `primary-foreground`, `secondary`, `success`, `warning`, `danger`, `info`.
  - página `bg-background`; card/sidebar/painel `bg-surface`; dropdown/modal/popover `bg-surface-elevated`;
  - texto `text-foreground`, secundário/ícones `text-muted-foreground`, bordas `border-border`, foco `focus-visible:ring-ring`;
  - botão primário `bg-primary hover:bg-primary-hover text-primary-foreground`; item selecionado `bg-primary-soft text-primary`;
  - hover neutro sobre superfícies `hover:bg-foreground/5`; erro `text-danger`, caixa de erro `bg-danger/10 border-danger/30 text-danger`.
- **Degradê, vidro e barra lateral** (ADR 0004) saem da mesma Paleta; o contraste de 4,5:1 é provado em `packages/@ged/utils/src/theme-brand.spec.ts`:

  | Utility | Use em | Não use em |
  |---|---|---|
  | `bg-canvas` | fundo da página, **uma vez**, na casca (`DashboardShell`, telas sem menu). O `<main>` fica sem cor de fundo. | dentro de cartão |
  | `glass` (com `rounded-card border border-border`) | cartão, Tarja, janela, login. Todo token de texto é legível nele, com qualquer coisa atrás. | tabela, lista e formulário longo: `bg-surface` |
  | `bg-brand-gradient` + `text-brand-foreground` | faixa ou painel de marca **com** texto | texto com outro token |
  | `bg-brand-gradient-vivid` | decoração **sem** texto por cima (cores puras da Paleta) | qualquer área com texto |
  | `bg-sidebar`, `bg-sidebar-accent`, `border-sidebar-border`, `text-sidebar-foreground`, `text-sidebar-muted-foreground`, `text-sidebar-highlight`, `ring-sidebar-highlight` | só a barra lateral (escura nos dois Temas). `accent` = item ativo ou hover; `highlight` = ícone ativo e foco. | resto da tela |

  - `glass` cria contexto de empilhamento e vira referência de `position: fixed`: menu suspenso ou janela aberta **dentro** dele fica preso. Monte-os fora do cartão.
  - Com transparência reduzida no sistema, ou sem suporte a desfoque, `glass` vira `surface` sólida sozinho. Se não vir o vidro, confira "Efeitos de transparência" no Windows.
- **Cantos**: `rounded-pill` em botões, `rounded-control` em campos, `rounded-card` em cartões, `rounded-dialog` em janelas. `rounded-lg` e `rounded-2xl` equivalem a controle e cartão nas telas antigas.
- **Toque**: com ponteiro grosso, botões e campos já têm 44 px de altura (`globals.css`). Link com cara de botão: `pointer-coarse:min-h-11`. Medido em `test/e2e/toque.e2e.spec.ts`.
- **Movimento**: `duration-(--motion-fast|base|slow)` (150, 200 e 300 ms), só em opacidade e transformação, ou as classes `animate-*` de `globals.css`. Movimento reduzido já é tratado lá: transições desligam sozinhas; uma animação nova entra na lista do bloco `prefers-reduced-motion`.
- **Paleta padrão**: `DEFAULT_PALETTE` de `@ged/types`. O Tema inicial é o claro.
- **Marca**: nome e rodapé vêm de `PRODUCT_NAME` e `COPYRIGHT_NOTICE` (`@ged/types`), nunca escritos na tela. Na tela, usar `<Logo>`: mostra o Logo do assinante ou, sem ele, a marca da Systa, sempre na versão do fundo (`.light` ou `.dark`); com um só Logo enviado, ele vale para os dois fundos. O Logo enviado tem 32 px de altura e a largura da proporção dele; largo demais para ficar ao lado do nome, fica acima. Área sempre escura precisa do wrapper `dark`. Arquivos em `public/brand`, apontados só por `lib/brand-files.ts`. Com `variant="mark"` a marca padrão é decorativa: dê o nome acessível no link ou botão em volta.
- **Telas de entrada** (`app/(auth)`: login, nova senha, Convite e sessão expirada): moldura `AuthShell`, com `BrandPanel` ao lado a partir de 1024 px, e campos `AuthField` e `PasswordField`; criar senha é `SenhaNovaForm`. `/convite` abre com ou sem sessão, tira o código do endereço ao ler e o manda só no corpo do pedido. Todo texto fica no cartão de vidro ou no painel, onde só vale `brand-foreground`, sem opacidade; as cores puras ficam atrás do cartão. O selo vem de `usePublicModoUso` (`GET /public/modo-uso`, que devolve só o modo a quem não entrou): a busca é do navegador, a tela não espera por ela e, sem resposta, o selo não aparece. Não acrescente nada a essa rota. Clique real: `test/e2e/auth.e2e.spec.ts` (entrar e sair) e `login.e2e.spec.ts` (Paletas extremas, Logos, teclado).
- **Aparência** (`/admin/aparencia`, abas por `?aba=`): um formulário por aba, `AppearanceForm`, para o Sistema e o Portal. `useSaveAppearance` faz um pedido por parte (cores e textos, cada Logo) e devolve o que foi salvo e o que falhou. O aviso com a razão de contraste é o `ContrastNotice`; as cores padrão da Systa nunca viram aviso. Clique real: `test/e2e/aparencia.e2e.spec.ts`.
- **Sobre** (`/sobre`): o que todos veem não tem termo técnico nem dado de serviço ou ambiente, na tela e em `GET /system/version`. O estado dos serviços é o `ServicesSection`, só do Super Admin, com dados de rotas que a API recusa aos demais. As notas ficam em `release-notes.tsx`: só o que já existe, no vocabulário de quem usa, com a data em que foi publicado. Contato de suporte só entra quando a Systa informar.
- **Empresa e modo de uso** (`/admin/empresa`, abas por `?aba=`): cada formulário da aba declara o que foi digitado com `useDirtyForm`, e um só aviso de saída cobre todos. O que cada Modo de uso faz e o que muda na troca estão em `modos.ts`. Clique real: `test/e2e/empresa-sobre.e2e.spec.ts`. Quem só troca o Modo de uso vê só essa aba.
- **Perfis e permissões** (`components/admin/perfis/`): uma `SecaoDePerfis` por escopo, com a lista, as ações e a matriz. O que não se pode mudar, e por quê, vem de `useEdicaoDePerfis` (`GET /perfis/edicao`). No RED, `PermissoesField` não mostra as permissões do GED, mas o valor do formulário as mantém: envie sempre a lista inteira. Permissão citada em texto: `nomesDasPermissoes`. A troca para GED avisa quais perfis as guardam (`perfis-a-rever.tsx`). Clique real: `test/e2e/perfis.e2e.spec.ts`; outro teste que precise de um perfil usa `criarPerfil` e `removerPerfis` (`test/e2e/support/perfis.ts`).
- **Perfis de uma pessoa**: cadastro, janela de edição e detalhe usam `PerfisDoUsuario` (`components/admin/perfis-do-usuario/`), que mostra o perfil da empresa, o de cada departamento e o que cada um permite. O que não se pode dar ou retirar vem de `useConcessao` (`GET /perfis/concessao`) e aparece desabilitado, com o motivo: não deduza a regra na tela. Envie os perfis só se mudaram (`mesmosPerfis`). Opção de `Combobox` que não pode ser escolhida: `disabledReason`. Clique real: `test/e2e/usuarios-auditoria.e2e.spec.ts`; outro teste que precise mudar perfis usa `darPerfis` (`test/e2e/support/perfis.ts`), que devolve como desfazer. Desativar, ativar ou excluir segue a mesma resposta: `motivoParaNaoAgirNaConta`.
- **Auditoria** (`components/admin/audit-logs/`): o registro é prova, então a tela traduz e nunca corrige. Ação ou tipo de item novo entra em `AUDIT_ACTIONS` ou `AUDIT_ENTITIES` (`@ged/types`), e sem a tradução em `audit-vocabulary.ts` a web não compila; campo novo entra em `audit-fields.ts`. O que não tem tradução aparece com o nome original. A lista diz os nomes de quem agiu e do usuário afetado; sem nome guardado, o ID. Campo com cara de senha ou token sai como "Oculto por segurança". Com `itemSigiloso`, a API já não mandou o id nem os dados: a tela diz "Item sigiloso" (`ITEM_SIGILOSO`) na lista, para o leitor de tela e na janela, que explica por quê. Abre para quem tem `CONSULTAR_AUDITORIA`. Clique real: `test/e2e/usuarios-auditoria.e2e.spec.ts` e `auditoria-sigilosos.e2e.spec.ts`.
- **Título da página**: `metadata.title` só com o nome da tela; o layout raiz acrescenta "— Systa GED Pro".
- **Fontes**: `h1` a `h6` já saem em Sora; texto em Plus Jakarta Sans. Para um título que não é `h*`, `font-heading`.
- **Chips de status: padrão ring**, `ring-1 ring-inset ring-success/40 text-success` (idem `warning`/`info`/`danger`). **Não** usar `bg-success/10 text-success` nem `bg-warning/10 text-warning`: reprovam 4.5:1 no Tema claro.
- **Proibido** (a regra de lint `ged/no-raw-color-classes` — `eslint-rules/raw-color-classes.js` — barra): rampas cruas (`slate-*`, `indigo-*`, `rose-*`…), `white`/`black`, arbitrários `[#…]`/`[rgb…]`/`[var(--color-…)]` e qualquer variante `dark:` — os tokens já trocam por Tema. Também não criar overrides `.light .x` em `globals.css`.
- **Tema por trecho da tela**: um wrapper com `className="light"` (ou `"dark"`) força aquele Tema na subárvore — o ancestral marcado mais próximo vence. Ex.: painel de marca sempre escuro no login. O trecho recebe a Paleta do **Sistema**: não marque `light` dentro do Portal.
- **Portal** (`app/(public)/portal`): os mesmos tokens, da Paleta da Aparência do Portal e sempre do Tema claro, no wrapper `.ged-portal` do `layout.tsx`. A mensagem do assinante fica acima do rodapé fixo da Systa. Os avisos (toasts) saem dentro do wrapper, por `PortalToasts`. Clique real, sem sessão, com Paleta extrema e com zero, um e dois Logos: `test/e2e/portal.e2e.spec.ts`.
- Em TS (SVG/Recharts, estilo inline), referenciar token com `tokenVar('primary')` de `lib/theme-style` — nunca hex nem `'var(--ged-…)'` escrito à mão, inclusive em gráficos (`components/dashboard/chart-colors.ts`).
- Verificação visual (dois Temas, RED e GED, 4 larguras; contraste e rolagem lateral): `test/e2e/VISUAL.md`. Página nova entra no catálogo `test/e2e/support/visual-screens.ts`.
- Reusar primitives de `components/ui/*`. **Proibido** `<select>` / `<input type="date">` / `<input type="checkbox">` nativos → usar `Combobox` / `DatePicker` / `Checkbox`.
- `next/image` (nunca `<img>`), `next/link` (nunca `<a>`). Copy em **PT-BR**.

## Convenções

- Tipos/DTOs sempre de `@ged/types` — nunca redefinir no front.
- **Navegação**: `components/layout/sidebar-nav-items.ts` é a definição única do menu completo, da barra de ícones, da gaveta e da página de entrada `/configuracoes` (todos leem `useNavSections()`). Nome, ordem, descrição do cartão e regra de quem vê mudam só lá; não escreva item na tela.
  - Quem abre cada endereço está em `lib/route-access.ts` (`podeAbrirRota`), que o `middleware.ts` e o menu leem: tela de Configurações nova entra na lista `TELAS`, com a permissão da empresa que a API exige. Sem entrar, `/admin/*` é só do Super Admin. `requiredPermission` e `requiredModo` repetem no item o que a própria página aplica. `src/acesso-rotas.spec.tsx` prova que todo item visível abre; rota nova entra na tabela dele.
  - Tela que sai do lugar: ponha o endereço antigo em `MOVED_ROUTES` (`middleware.ts`), que desvia quem abre o endereço novo, e apague a página antiga. Telas de Configurações que não administradores abrem ficam fora de `/admin`.
  - `noRed` dá outro nome e descrição ao item no modo RED, para a mesma tela.
  - `opensNewTab` abre em nova aba com o ícone de link externo.
- **O que a pessoa pode na empresa**: `usePermissions().temNaEmpresa('GERENCIAR_DEPARTAMENTOS')`, da lista `permissoesDaEmpresa` da sessão. `session.user.superAdmin` é só para o que é da Systa (assinatura, logs, estado dos serviços).
- **O que a pessoa pode no departamento**: `usePermissions().temNoDepartamento('PROTOCOLAR')`, do perfil dela no Departamento ativo; muda na troca.
- **Perfil do usuário** (`GET /auth/me`): `usePerfil()` (`hooks/use-perfil.ts`) dá os departamentos da pessoa, com o perfil e as permissões em cada um. Quem o lê, e relê a cada 45 segundos, é só o `PerfilProvider`, no `layout.tsx` do dashboard: a mudança aparece sem novo login. As telas de trabalho só montam com ele (`DashboardShell`).
- **Sessão**: vai inteira no cookie, e acima de 16 KB o Node responde 431 em todas as telas. Guarda só o que não cresce com a instância: `departamentoAtivo` (id e nome), `temDepartamentos`, `veDepartamentoInativo`, as permissões da empresa e o Modo de uso. Lista de departamentos e permissões deles ficam no perfil. O middleware a relê a cada minuto (`lib/session-profile.ts`). Uma sessão de antes dos perfis (com `role`) termina, e a pessoa entra de novo (`lib/auth.ts`).
- **Sair** (`signOut`, em `lib/auth.ts`): encerra a sessão na API e anota qual era em outro cookie (`lib/sessao-encerrada.ts`), porque toda resposta do servidor da web regrava o da sessão, e uma atrasada pode chegar depois. Página que lê o perfil no servidor usa `perfilAoAbrir`, que não abre se a API disser que a sessão terminou.
- **O cabeçalho do Departamento ativo** vai em todo pedido (`lib/active-department-header.ts`), informado só pelo `PerfilProvider`. Consulta que traz `acoes` leva o `departmentId` na `queryKey`.
- **Seleção de departamento**: cada cartão diz o perfil (`Todos os departamentos` sem um) e as pendências, de `GET /dashboard/pendencias` (`use-pendencias.ts`), um pedido para todos os departamentos. Os cartões não esperam por ele, nada é guardado entre visitas, e contagem desconhecida nunca vira zero. Cada número é o total da lista que ele conta, pelas mesmas condições na API: mude os dois juntos. Clique real: `test/e2e/selecao-pendencias.e2e.spec.ts`.
- **Departamento que deixa de ser permitido** (perfil retirado, departamento desativado): a sessão fica sem `departamentoAtivo` e guarda `departamentoPerdido`, e a pessoa vai à seleção, que diz o que houve, mesmo que só lhe reste um. A API recusa com `RECUSA_DE_DEPARTAMENTO`; `api-client.ts` avisa e o `PerfilProvider` relê o perfil na hora, sem esperar os 45 segundos. Clique real: `test/e2e/departamento-perdido.e2e.spec.ts`.
- **Departamentos adicionais** de um Arquivo ou Documento: `DepartamentosAdicionaisField` escolhe quais e o tipo de cada um (Leitura ou Edição); `DepartamentosAdicionaisLista` os mostra no detalhe. O nome vem do próprio item, que pode citar um desativado ou que a pessoa não acessa; o envio passa por `adicionaisParaEnviar`.
- **Nível de acesso de um Documento**: `ConfidentialitySection`, com as opções de `useOpcoesDeAcesso` (nunca `/users` nem `/departments`, que pedem permissão da empresa). Num Sigiloso, diz antes de salvar quem vai poder abri-lo.
- **Departamento ativo**: `useActiveDepartment()` (`hooks/use-active-department.ts`) é a única fonte do departamento nas telas de trabalho. Toda lista, total e fila passa `departmentId` como filtro (a API o exige, e assim ele entra na `queryKey`): os filtros são `NoDepartamento<…>` e nada é pedido sem ele. Todo cadastro o usa, com `DepartamentoField` só para mostrar. Não crie seletor de departamento nem "Todos os departamentos" fora de Configurações. Nome de um departamento: `useDepartmentName()`. Quem não tem departamento em que trabalhar não tem Departamento ativo: abre só o link de um Documento e, com perfil num inativo, o de um Dossiê ou Arquivo (`abreLinkSemDepartamento`), e por isso as telas de item não podem contar com um. Documento **sem departamento** nunca pode ficar inalcançável: Avulsos, Lixeira, Exclusões pendentes e Classificar pedem `incluirSemDepartamento` e mostram o `SemDepartamentoBadge`. Documento **compartilhado com o departamento** vem nas listas com `compartilhadoPor`: mostre o `CompartilhadoBadge`. Fila de pendências pede `soDoDono`.
- **Ícone e cor do departamento**: mostre com `DepartmentIcon` (`components/departments/department-icon.tsx`), sempre ao lado do nome: a cor nunca identifica sozinha. Sem escolha, ele usa o par neutro. Sigla, ícone e cor vêm de `useDepartmentDetails()` (`hooks/use-departments.ts`; no servidor, `fetchPerfil`), nunca da sessão. As listas fechadas são `DEPARTMENT_ICONS` e `DEPARTMENT_COLORS` (`@ged/types`), que a API valida; ícone novo entra lá e em `department-options.ts` (desenho, nome e termos da busca), cor nova entra lá, em `department-options.ts`, em `packages/@ged/utils/src/theme.ts` e em `globals.css`. O contraste das cores é provado em `theme-brand.spec.ts`.
- **Pessoa conectada**: `session.user.id` identifica a própria pessoa numa lista. Quem muda o próprio nome chama `update({ name })`, e quem muda o próprio acesso, `update({})`, da sessão (`lib/session-profile.ts`): sem argumento, `update()` não relê nada.
- **Último departamento usado**: guardado no dispositivo, por usuário (`lib/last-department.ts`, só ids). O login o envia e `lib/auth.ts` só o aceita se estiver entre os departamentos que a API devolveu. Quem muda um departamento atualiza também a sessão (`update({})`, em `use-departments.ts`), de onde vem o nome do ativo.
- **Tarja** (`components/layout/tarja.tsx`): com mais de 8 departamentos, a lista tem a mesma busca da seleção, por nome e sigla (`components/departments/busca-de-departamento.tsx`: mude lá). a troca remonta a tela de trabalho e limpa filtros, página e item aberto; Configurações não mudam. Formulário fora de `Dialog` avisa que tem dados digitados com `useUnsavedChanges(isDirty)`, e a Tarja pergunta antes de descartar (`Dialog` já faz isso). Para perguntar também ao seguir um link, voltar ou recarregar, monte `<LeavePageGuard active={isDirty} />`, que já inclui o anterior. Clique real: `test/e2e/tarja.e2e.spec.ts`.
- Barra lateral (`components/layout/sidebar.tsx`), escura nos dois Temas: gaveta abaixo de 1024 px (`SidebarDrawer`), só ícones até 1279 px (`SidebarRail`) e completa a partir de 1280 px (`SidebarPanel`, também dentro da gaveta). As duas fixas vão sempre no HTML e o CSS mostra uma: não escolha a forma em JavaScript, senão a página salta ao abrir. Em teste de componente as duas existem, então procure dentro de uma delas. Clique real: `test/e2e/barra-lateral.e2e.spec.ts`.
- Vocabulário PT/EN: combinar com o módulo vizinho (`use-perfis` e `use-permissions`; `empresa` e `company`).

## Testes

Jest + Testing Library, `*.spec.ts(x)` co-localizado; E2E Playwright em `test/e2e/*.e2e.spec.ts`. Antes de finalizar, aplicar [`docs/agents/code-review.md`](../../docs/agents/code-review.md). No e2e, o pedido direto à API é o de `support/api.ts` e a troca de modo, `passarAoModo` (`support/visual-check.ts`). Uma pessoa nova no e2e é `pessoaCom` (`support/convite.ts`), que aceita o Convite recebido no Mailhog. No teste de componente, dê o perfil com `render(tela, comPerfil(perfilCom([FIN])))` (`test/perfil.tsx`).

- **jsdom não faz layout.** `getByRole(...)` + `fireEvent.click` passa mesmo quando o usuário não consegue clicar (input `sr-only`, elemento coberto, `pointer-events-none`). Em controle interativo novo ou alterado (checkbox, toggle, input customizado), não confie só em teste de componente: confirme com clique real no navegador/Playwright (que falha se o alvo não é visível/clicável).
- **Controle customizado = input real clicável.** Em `Checkbox` & cia., o `<input>` nativo precisa cobrir a área visual (`absolute inset-0 opacity-0`), nunca `sr-only` ao lado de um `span` decorativo. Não dependa de `<label>` do chamador para o clique funcionar. Ao usar um controle `ui/*` em lugar novo (ex.: célula de tabela), cheque se ele funciona sem label em volta.
