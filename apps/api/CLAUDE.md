# apps/api — Backend NestJS

Regras gerais e de TypeScript: [`/AGENTS.md`](../../AGENTS.md). Este guia cobre só o que é específico da API.

## Arquitetura real (verificada)

Camadas por feature-module: **`Controller → Service → Repository (via token de interface) → Entity`**.

- Controllers **finos**: recebem request, chamam Service, retornam Response DTO.
- Toda regra de negócio no Service.
- Escrita multi-entidade → extrair para `*.use-case.ts` com `dataSource.transaction(async (manager) => …)` via `@InjectDataSource()`. Ex.: `modules/users/use-cases/create-user-with-profile.use-case.ts`.

> **CQRS e EventEmitter/Domain Events são planejados, NÃO implementados.** Não invente essas estruturas — siga o padrão de `users`/`company`/`perfis`.
>
> **Storage:** um único adapter, `S3StorageService` (`modules/storage/`), injetado pelo token `STORAGE_SERVICE` (`IStorageService`: `save`/`getStream`/`delete`). Não há seleção de provedor nem outros adapters — provedores compatíveis com S3 (MinIO em dev, R2, Wasabi) entram via `S3_ENDPOINT`.
>
> Limites de espera (`LIMITES_DO_STORAGE`, em `s3-storage.service.ts`): 5 s por tentativa de conexão; 30 s sem o Storage responder ou avançar; 2 min sem o cliente consumir o download. `save` e `delete` repetem até 3 vezes, então somam mais. Conteúdo para cliente HTTP sai só por `entregarConteudo`, que fecha o stream quando a resposta fecha.

## DI por token de interface

Services dependem de uma **interface**, nunca da classe concreta:

```ts
// users.service.ts
export const USER_REPOSITORY = 'USER_REPOSITORY';
// ctor: @Inject(USER_REPOSITORY) private readonly userRepository: IUserRepository

// users.module.ts
providers: [{ provide: USER_REPOSITORY, useClass: UsersRepository }, UsersService]
```

O repo concreto (`*.repository.ts`) é `@Injectable()` e usa `@InjectRepository(Entity)`. Interface + tipos `CreateXData`/`UpdateXData` em `interfaces/*-repository.interface.ts`. Referência: `modules/users/`.

## Autenticação (dois níveis)

- `JwtAuthGuard` registrado como `APP_GUARD` (`app.module.ts`) → **toda rota protegida por padrão**. Abrir com `@Public()`.
- **Pelo perfil da empresa**: `@ExigePermissao('GERENCIAR_DEPARTAMENTOS')` (`modules/acesso/exige-permissao.ts`), no controller ou na rota, que vence. Com várias, basta uma. Já traz a guarda, que lê o perfil no banco a cada pedido; o módulo não importa nada.
- **Só o Super Admin**: `@SoSuperAdmin()` (`modules/acesso/so-super-admin.ts`), no controller ou na rota (logs técnicos, assinatura). É a conta da Systa, marcada em `users.super_admin`. Gravar um usuário não mexe nessa coluna: só a carga inicial a liga, por SQL (`database/seeds/admin.seed.ts`), e nenhuma rota faz ou desfaz um Super Admin. Nos testes de banco, `tornarSuperAdmin` (`test/db/super-admin.ts`).
- `@CurrentUser()` extrai o `JwtPayload` (`{ sub, email, superAdmin }`), já conferido no banco: o token guarda só `sub` e `email`. Token com papel (`role`), de antes dos perfis, recebe 401. bcrypt 12 rounds.
- O token só diz quem é: `ContaAtualService` (`modules/acesso/`) relê a conta no banco a cada pedido. Quem foi desativado ou excluído recebe 401, e perfil dado ou retirado vale no pedido seguinte.
- **Senha**: só a própria pessoa cria a dela, pelo Convite (`modules/convites/`) ou pela recuperação. Nenhuma rota recebe a senha de outra. O cadastro e `POST /users/:id/convite` geram o Convite (`novoConvite`): o código vai só no link do e-mail, depois do `#`, e o banco guarda o resumo; não o ponha em resposta, log nem Auditoria. Quem tem Convite pendente (`users.convite_pendente`, sem `password_hash`) não entra, não renova sessão, não recupera senha e não conta como Administrador ativo.
- **E-mail que falha não é erro**: o que foi gravado fica, e a resposta diz se saiu (`convite.enviado`). No log, só `codigoDaFalha(error)`: a mensagem do servidor pode repetir o link.
- **E-mail**: vale sem distinguir maiúsculas. Quem procura uma pessoa por ele usa `mesmoEmail` (`users/mesmo-email.ts`), nunca a igualdade; o cadastro grava em minúsculas. Entre pessoas antigas que só diferem nisso, entra a que escreve o próprio e-mail como está gravado.
- **Sessão**: `refresh_tokens` guarda o resumo de cada refresh token (`resumoDoSegredo`). Renovar cria o seguinte e deixa o anterior valer por um minuto, para os pedidos que já tinham saído com ele: todos recebem esse mesmo seguinte. `sessao_id` é o mesmo do login à última renovação e vai nos dois tokens (`sid`): sair encerra todos os da sessão, e o token de acesso só abre algo enquanto ela existir no banco (`ContaAtualService.resolver`). Um token de teste leva o `sid` de uma sessão aberta (`BancoFalso.sessaoDe`). Entrar, renovar, sair e trocar a senha travam a pessoa (`travarPessoa`); sair, trocar a senha e desativar encerram na hora. Prova: `test/db/sessoes.db-spec.ts`.
- O 401 dado antes da rota traz `details.recusa = RECUSA_DO_TOKEN`, e só esse a web repete, com a sessão renovada. Não o use num 401 decidido pela rota.

## Perfis (ADR 0006)

- As permissões são a lista `PERMISSOES` (`@ged/types`, `perfis.ts`), a mesma da web. Permissão nova entra só ali; o banco guarda o código em `perfis.permissoes`.
- `users.perfil_empresa_id` é opcional; todo `user_departments` tem `perfil_id`. Não há papel nem permissão dada direto à pessoa. Os perfis prontos vêm da migration, com os ids fixos de `PERFIL_PRONTO`: nunca os procure pelo nome, que a empresa pode mudar, nem conte com que ainda existam.
- **O que alguém pode**: `lerAcesso(manager, usuarioId)` e `temNaEmpresa`, `temNoDepartamento`, `temEmAlgumDepartamento` (`modules/acesso/acesso.ts`). Checagem nova usa só isto. "Acessar todos os departamentos" e o Super Admin já estão resolvidos ali.
- **Departamento ativo exigido**: lista, total, fila e cadastro do Acervo trabalham num departamento, no campo `departamentoId` (consulta ou, no cadastro, corpo). Quem confere é só `@ExigeDepartamento()` (`acesso/exige-departamento.ts`), com o DTO estendendo `NoDepartamentoDto`: sem ele, 400; sem acesso, inativo ou inexistente, a mesma 403, também para quem acessa todos. O 403 leva `RECUSA_DE_DEPARTAMENTO`, pelo qual a web vai à seleção. Abrir ou alterar um item (`:id`) não o exige, só acesso ao item. Rota nova do Acervo entra na tabela de `test/integration/departamento-exigido.integration.spec.ts`, que falha se uma delas ficar de fora.
- **Quem vê um Documento e o que pode fazer nele** (`ACOES_NO_DOCUMENTO`: baixar, editar, classificar, transferir, excluir…) decide-se só em `modules/acesso/acesso-ao-documento.ts`: `podeNoDocumento` para um, `documentosVisiveisSql` para listas e totais (só ver). São espelhos: mudou um, mude o outro e acrescente o caso em `test/fixtures/acesso-aos-documentos.ts`, que passa pelos dois (`acesso-ao-documento.spec.ts` e `test/db/acesso-aos-documentos.db-spec.ts`). Nenhum papel passa por cima.
  - Rota que age num Documento: `DocumentsService.findOnePara([ações], id, user)`. Quem não o vê recebe 404; quem vê e não pode, 403. Resposta de um Documento traz `acoes` (`respostaCompleta`).
  - `PATCH /documents/:id` pede por campo: Nível de acesso, liberações, `isActive`, destaque e cadastro no portal, `GERENCIAR_NIVEL_ACESSO`; outro departamento, `MUDAR_DEPARTAMENTO`; só a Classe, `CLASSIFICAR`; o resto, `EDITAR_DOCUMENTOS`. O que muda a Classe que vale para ele, como sair do Dossiê, pede também `CLASSIFICAR`. Só quem vê o Dossiê tira o Documento dele. Campo novo entra em `DO_NIVEL_DE_ACESSO` se muda quem abre o Documento.
  - **Fundamento** (`modules/documents/fundamento.ts`): por que o Documento é Restrito ou Sigiloso. Obrigatório ao Protocolar e ao mudar para um dos dois; Público não tem. Quem não muda o nível também o informa ao Protocolar. Documento anterior a ele, ou que mudou de nível em cascata, fica sem (`null`). O Portal público não o recebe.
  - Documento que entra num departamento (Protocolar, mudar, receber o primeiro): `podeNoDestino` e, para um que já existe, `assertPodeReceberDocumentos`.
  - **Departamento adicional**: `tipo` `LEITURA` só vê e baixa; `EDICAO` usa ali também as permissões que a pessoa tem nele. Excluir, decidir a exclusão, mudar o Nível de acesso e mudar departamentos contam só no dono. Quem diz o que vale em cada um é a tabela `EXIGE_NO_DOCUMENTO` (`noAdicional`); ação nova entra nela.
  - **Pessoa liberada** num Sigiloso vê e baixa, mesmo sem a permissão `BAIXAR` (`liberado`). A liberação só vale enquanto ele é Sigiloso e não dá nenhum outro ato. Quem salva um Sigiloso só é incluído nas liberações se o perfil não o abrir (`ApplyDocumentConfidentialityUseCase`), com o Documento travado (`travarComoLido`).
  - Departamentos adicionais num pedido: `@DepartamentosAdicionais()` no DTO e `adicionaisPedidos` (`acesso/departamentos-adicionais.ts`). Campo ausente não muda nada; `tipo` ausente mantém o gravado, ou Leitura num novo. Na Auditoria vão por nome e tipo (`adicionaisNaAuditoria`).
  - Documento sem departamento: o autor usa o perfil no Departamento ativo, que a web informa no cabeçalho `CABECALHO_DEPARTAMENTO_ATIVO` e `ContaAtualService` confere. Não use o cabeçalho para mais nada: o departamento em que se trabalha vai em `departamentoId`.
  - Consulta a Documentos: `ConsultaDeDocumentos` exige `acesso`, que vem de `ContaAtualService.acesso(user)`. Contagem fora do `DocumentsRepository` (Dossiê, departamento, Dashboard) usa `documentosVisiveisSql`.
  - Documento já carregado: `DocumentsService.alcanceDe(documentos, user)` diz se a pessoa o vê, se vê o Dossiê dele e as `acoes`, lendo perfis e liberações uma vez para a página toda.
  - Não pode ver: 404, igual a inexistente. Vê, mas não pode o ato: 403.
  - Filas (Classificar, Lixeira, Exclusões pendentes): `abreFila` diz quem as abre, com a permissão em algum departamento; elas listam tudo o que a pessoa vê no departamento pedido, e cada item diz nas `acoes`, ou no `impedimento`, se ela pode agir nele. O motivo nunca conta de um Documento que a pessoa talvez não veja.
  - Ninguém decide o próprio pedido de exclusão, nem o Super Admin: `APROVAR_EXCLUSAO` já sai das `acoes`.
  - Classificar em lote: cada item vale por si. O que não pode fica de fora em `itensNaoClassificados`; só a escolha errada (400) recusa o lote inteiro.
- **Arquivos e Dossiês**: a regra é uma só, `acesso/acesso-ao-arquivo-e-dossie.ts`, com os espelhos em SQL (`dossiesVisiveisSql`, `arquivosVisiveisSql`) e os casos de `test/fixtures/acesso-aos-arquivos-e-dossies.ts`.
  - O Nível de acesso não esconde o próprio Arquivo ou Dossiê: vê quem tem perfil no departamento. Os Documentos dentro dele se decidem um a um, e só os que a pessoa vê são listados e contados.
  - `PATCH` pede por parte do que muda: Classe, `CLASSIFICAR`; Nível de acesso, `GERENCIAR_NIVEL_ACESSO`; departamentos adicionais ou o tipo de um, `MUDAR_DEPARTAMENTOS`; o resto, `GERENCIAR_DOSSIES` ou `GERENCIAR_ARQUIVOS`. O que vem igual ao que está não pede nada.
  - A cascata do Nível de acesso não confere permissão: quem a chama já conferiu a do Arquivo ou Dossiê, e ela vale para tudo o que está dentro.
  - Recusa por causa do que ele guarda ("guarda itens que…") não diz quais itens, quantos, nem a Fase: a pessoa pode não vê-los.
  - Departamento adicional do Arquivo: com `LEITURA`, só o vê; com `EDICAO`, gerenciar ali permite editar, encerrar e reabrir. Remover, mudar o nível e mudar os departamentos contam só no dono. Compartilhar o Arquivo não mostra os Dossiês nem os Documentos dele.
- **Departamento inativo**: o que ele guarda se vê e se baixa como antes, e ninguém altera, nem o Super Admin. A decisão está em `acesso/` (`Acesso.departamentosInativos`, `estaInativo`, `adicionaisQueValem`); as `acoes` já saem sem os atos. Recusas: `RECUSA_SO_LEITURA` e `RECUSA_DE_ITEM_NOVO`. Tudo o que grava algo num departamento (item novo, mudança, adicional, perfil, Classe, volta da Lixeira) chama `exigirDestinos` (`acesso/departamento-de-destino.ts`) dentro da transação da escrita: trava a linha e confere, para nada cair num que está sendo inativado ou removido. Antes disso, adicional se confere com `entraEmInativo`. O conteúdo de um Dossiê ou Arquivo se lista por `GET /documents/do-dossie/:id` e `GET /dossies/do-arquivo/:id`, sem `@ExigeDepartamento`. A purga da Lixeira não apaga o que é dele.
- **Remover um departamento** só sem nada que o use (`departments/use-cases/remover-departamento.use-case.ts`, mapa `ONDE`): tabela nova com `departamento_id` entra nele, com chave estrangeira `RESTRICT`. A sigla não muda depois do primeiro Arquivo; quem a lê para gravar trava a linha do departamento. O Responsável não dá permissão nenhuma.
- **`GET /auth/me`** (`ContaAtualService.perfil`) diz as permissões da empresa e, em cada departamento em que a pessoa pode trabalhar, o perfil dela e o que ele permite. Quem acessa todos os departamentos recebe os ativos, com `perfil` nulo nos que não tem. `veDepartamentoInativo`: há inativo cujos itens ela vê, e eles abrem só por link. É para a tela decidir o que mostrar; a API confere cada pedido por conta própria.
- **Dar, trocar e retirar perfil**: só por `DarPerfisService.aplicar` (`modules/perfis/concessao/`), dentro de `MudancaDeContasService.executar`. A regra de quem pode conceder é `permissoesQueFaltam`, a mesma que `GET /perfis/concessao` usa para a tela dizer o motivo.
- **Criar, alterar e remover perfil**: só por `EditarPerfisService` (`modules/perfis/edicao/`), na mesma fila. Vale `permissoesQueFaltam`, contada em todos os departamentos (`alcanceDeEdicao`), para o perfil como está e como fica; além dela, ninguém altera um perfil que tem, e o Administrador é só do Super Admin (`impedimentoDeEdicao`). `GET /perfis/edicao` dá à tela a mesma resposta.
- **Permissões que o Modo de uso não mostra** continuam no perfil e contam para as regras: no RED, a API não as muda, venha o que vier no pedido. Nas mensagens, cite permissões por `nomesDasPermissoes(codigos, modoUso)`, que diz "(só no GED)". Dentro de uma transação, leia o modo com `lerModoUso(manager)`.
- **Sempre resta um Administrador ativo**: todo ato que muda perfil, desativa ou exclui conta passa por `MudancaDeContasService.executar`, que põe os pedidos em fila e desfaz o que deixaria a empresa sem nenhum. Dentro dele use só o `manager` recebido: outra conexão pode travar o pool. Prova com pedidos simultâneos: `test/db/dar-perfis.db-spec.ts`.
- **Agir na conta de alguém** (desativar, reativar, excluir, reenviar o Convite) exige as permissões de todos os perfis da pessoa, como retirá-los: `permissoesQueFaltamParaAgirNaConta`. Para desativar, "Acessar sigilosos" não conta (`permissoesQueImpedem`, `@ged/types`, a mesma regra da tela). A conta de um Super Admin só outro lê ou muda; para os demais, ela não existe.
- **Dados pessoais** (`users/:userId/physical-person`): a própria pessoa ou quem gerencia usuários e perfis. O CPF, só este último. Compare ids com o que veio do banco, nunca com o do pedido.
- **Testes HTTP** de acesso usam a decisão real com dados em memória: `BancoFalso` (`test/fakes/banco.fakes.ts`). Num teste em que o acesso não importa, `contaDoToken` (`test/fakes/acesso.fakes.ts`) dá todos os departamentos a qualquer pessoa; `contaDoTokenEm` diz, pelo `sub`, o que cada uma alcança. Rotas de Documentos com perfis de verdade: `AppDeDocumentos` (`test/fakes/app-de-documentos.ts`). `bancoComPermissoes({ [sub]: [...] })` dá só as permissões da empresa.

## Contrato HTTP

- Input: DTO com `class-validator` (`ValidationPipe` global é `whitelist + forbidNonWhitelisted + transform` — campos desconhecidos são rejeitados). Campos `readonly`.
- O que vale para qualquer rota está em duas peças globais, não em cada uma: `EntradaPipe` (`common/pipes/entrada.pipe.ts`) recusa com 400 o id malformado no caminho e o texto que o banco não grava, e deixa os ids em minúsculas; `comoExcecaoHttp` (`common/filters/erro-do-pedido.ts`) responde 400 quando o banco recusa um valor do pedido (nulo, fora do intervalo, id que não existe). Id no corpo ou na consulta leva `@IsUUID`. Prova: `test/integration/entrada-malformada.integration.spec.ts`.
- Output: Response DTO plano com `constructor(partial) { Object.assign(this, partial) }` — nunca vazar a entidade crua.
- Sucesso é envelopado por `TransformInterceptor` → `{ success, data, message, timestamp }`.
- Erro: lançar exceção Nest padrão (`NotFoundException`, `ConflictException`, `BadRequestException`, `ForbiddenException`) com **mensagem em PT-BR**; `AllExceptionsFilter` formata `{ success:false, error:{ code, message, statusCode } }` e persiste em Mongo `error_logs`.
- Exceção que não é HTTP responde 500 com "Erro interno do servidor"; a mensagem, a pilha e cada `cause` ficam só no log. Ao trocar um erro por outro, passe o original em `cause`.
- Falha do Storage diante do cliente: `exigirStorage(...)` (`modules/storage/storage-indisponivel.ts`), que responde 503 com a causa.
- Swagger em `/api/docs`: decorar controllers com `@ApiTags`, `@ApiOperation`, `@ApiResponse`.

## Documentos: filtros, totais e Validade

- `aplicarFiltroDeDocumentos` (`modules/documents/filtro-documentos.ts`) é o **único** predicado da lista, do total, dos indicadores e do Dashboard; Arquivos e Dossiês têm o seu (`filtro-arquivos.ts`, `filtro-dossies.ts`). Filtro novo entra só ali, e os `*.db-spec.ts` comparam número e lista para cada papel.
- **Em que departamento um Documento é listado**: no dono e em cada um com que foi compartilhado, uma vez em cada (`DEPARTAMENTOS_DO_DOCUMENTO_SQL`, também para agrupar por departamento). Isso não diz quem o vê: isso é `documentosVisiveisSql`. O que está pendente é só do dono: Lixeira, Exclusões, Classificar e aptos já saem assim do próprio filtro (`soDoDono` em `filtro-documentos.ts`; fila nova entra ali), e quem lista Transferências manda `soDoDono=true`. Na lista de um departamento, `compartilhadoPor` traz o nome do dono.
- Indicador novo no Dashboard conta com o filtro da lista que o atalho abre, e entra em `test/db/dashboard-listas.db-spec.ts`.
- Apto para transferência e aguardando Destinação, em SQL, só em `modules/documents/ciclo-de-vida-sql.ts`, espelho de `calcularCicloDeVida`.
- A Validade tem uma regra só, em `modules/documents/validade.ts`: vale até o fim do próprio dia em São Paulo, e sem Validade conta como válido. Não use `CURRENT_DATE` nem `new Date('AAAA-MM-DD')`.

## Gestão documental (`modules/gestao-documental/`)

Spec: [`docs/specs/gestao-documental.md`](../../docs/specs/gestao-documental.md). Avaliação, atos (Transferência e Recolhimento em lote) e Eliminação.

- O **item** é um Dossiê inteiro ou um Documento avulso. As regras de prazo e Destinação dele estão em `itens/item-da-gestao.ts`, sobre `calcularCicloDeVida`; a lista em SQL (`itens-da-gestao.repository.ts`) é o espelho. Mudou uma, mude a outra.
- Ato em lote: só por `ItensDaGestaoService.emLote`, que trava departamento, Dossiês e Documentos, nessa ordem, e confere a permissão. Um item recusado recusa todos (`exigirTodos`), com `details.itens`.
- **Item em Listagem em andamento não muda**: gatilhos em `documents` e `dossies` recusam com `LE001`, que vira 409 em `comoExcecaoHttp`. Vale para qualquer rota ou rotina nova, sem nada a chamar. Coluna que uma rotina grava sem mudar o Documento entra em `ignorados`, numa migration nova.
- Quem pode o quê numa Listagem, e em que situação: a tabela `REGRAS_DA_ACAO` e `recusaDoEstado` (`eliminacao/listagem.ts`), que servem às `acoes` e a cada ato (`EliminacaoService.agir`). Quem montou não aprova, não recusa nem executa, nem o Super Admin.
- A execução (`executar-listagem.use-case.ts`) compara cada item com a cópia. Campo novo na cópia entra em `continuaIgual`. O Conteúdo sai do Storage depois do commit, por `ConteudosEliminadosService`, que tenta de novo de hora em hora. `EXECUCAO_DE_ELIMINACAO_DISPONIVEL` (`@ged/types`) a libera.
- PDFs e contagens saem da cópia do ato e passam por `visiveisNoRetrato`: só dizem o que a pessoa pode ver.

## Tipo do Conteúdo

- `modules/documents/tipo-do-conteudo.ts` é a única lista de tipos aceitos ao Protocolar, cada um com a conferência pelo próprio conteúdo. Tipo novo entra só ali (e no `documentos-escolhidos.ts` da web).
- A conferência vem depois da busca por envio repetido e antes do Storage e do Número de protocolo. Nos testes, os Conteúdos mínimos de cada tipo estão em `test/fixtures/conteudos.ts`.

## Aparência e Logos

- Cada Aparência tem um Logo para fundo claro (`logo_path`) e um para fundo escuro (`logo_dark_path`). Sem um deles, `openLogo` (`modules/appearance/logo-slots.ts`) serve o outro: um só vale para os dois fundos, inclusive o que já existia. `logo_version` muda a cada troca, porque o binário é imutável no cache.
- `LogoStorageService.save` confere o formato pelo conteúdo e só grava PNG ou WebP. JPEG guardado antes continua sendo servido.

## Auditoria

Em ações de escrita, disparar (fire-and-forget):

```ts
void this.auditLogsService.log({ usuarioId, acao, entidade, entidadeId, dadosAnteriores, dadosNovos, ipCliente, userAgent });
```

- `entidadeId` é o id do registro carregado, nunca o do endereço. Se a gravação falhar, o ato segue e o motivo vai para o log.
- `entidade: 'Document'` exige `nivelAcesso`, o que o Documento tem depois do ato (na purga, o que tinha ao ser apagado: `apagarSeExpirado` o devolve). Sem ele não compila. Um registro por Documento, nunca um com vários.
- `GET /audit-logs` pede `CONSULTAR_AUDITORIA`. De um Documento que é ou foi Sigiloso e a pessoa não pode abrir, a resposta traz só quem, o quê e quando, com `itemSigiloso: true`, sem o `entidadeId` e sem os dados. Vale para o Administrador e o Super Admin.
- Quem decide é `SigilososNaAuditoria` (`audit-logs/sigilosos-na-auditoria.ts`), com `podeNoDocumento` e o Documento como está hoje. Se ele não existe mais, vale o nível guardado: basta um registro dele dizer Sigiloso, ou o próprio não dizer nível nenhum, para ocultar. São leituras fixas por página, não por linha.
- Os nomes de quem agiu (`usuarioNome`) e do usuário que sofreu o ato (`pessoaNome`) vêm de `PessoasNaAuditoria`: o atual ou, numa conta excluída, o último que os registros dela guardam. Por isso `DELETAR_USUARIO` leva sempre o `name`.
- Tela ou rota nova que leia `audit_logs` passa por ele. Filtro novo só pode olhar o que a pessoa recebe: buscar por um valor oculto responde como buscar pelo que não existe.
- Mensagem de exceção vai para os Logs de erro: não cita nome de Documento, Dossiê ou arquivo, protocolo nem Chave. Id pode.

## Checklist — adicionar um módulo

1. `modules/<feature>/` com `*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.repository.ts`, `interfaces/<feature>-repository.interface.ts`, `dto/`.
2. Entidade + migration → seguir [`packages/@ged/database/CLAUDE.md`](../../packages/@ged/database/CLAUDE.md).
3. Bind do repo por token (`{ provide: X_REPOSITORY, useClass }`); injetar a interface no Service.
4. Guardar o controller (`@UseGuards(JwtAuthGuard)` + `@ExigePermissao`, ou `acesso.ts` para o que vale por departamento); `@Public()` só em rota aberta. Rota da empresa entra na tabela de `test/integration/permissoes-da-empresa.integration.spec.ts`; lista, total, fila ou cadastro do Acervo leva `@ExigeDepartamento()`.
5. Validar input com DTO; retornar via `*ResponseDto`.
6. `*.spec.ts` ao lado (mockar repos pelo token de DI); integração/e2e em `test/` se tocar HTTP/DB.
7. `auditLogsService.log(...)` nas mutações. Ação ou entidade nova entra em `AUDIT_ACTIONS`/`AUDIT_ENTITIES` (`@ged/types`), com a tradução na web. Registrar o módulo em `app.module.ts`.
8. Nova env var → registrar em `config/env.validation.ts` (Zod), **não só** no `.env.example`.

## Revisão

Antes de finalizar, aplicar a lente de [`docs/agents/code-review.md`](../../docs/agents/code-review.md).
