# Passagem da spec #50 (identidade visual, navegação e telas RED/GED)

Pausada em 2026-12-22, a pedido, para continuar em outro computador. O trabalho segue a skill
`/mattpocock-skills:implement-spec` com o argumento `#50`. Esta branch (`handoff/spec-50`) existe só para
levar o contexto: **não fazer merge dela** na integração nem em `develop`.

## Onde está

**10 de 26 tickets mesclados** em `integration/spec-50-identidade-visual` (`a4bd03e`):
#51, #52, #53, #54, #56, #58, #59, #60, #61 e #63. As issues continuam abertas de propósito: a skill só as
resolve no fim.

| Branch | Commit | Situação |
| --- | --- | --- |
| `integration/spec-50-identidade-visual` | `a4bd03e` | Base de tudo. Parte de `integration/spec-30-modos-red-ged`, já incluída |
| `ticket/55-menu-configuracoes` | `782ae89` | Código pronto, já contém `a4bd03e`. Falta fechar os testes, revisar e mesclar |
| `ticket/64-arquivos-dossies` | `44fd122` | Só a parte da API commitada. Falta toda a parte web |

### #55 (menu e Configurações)
O agente parou no limite de uso antes de escrever o relatório, então **ninguém revisou esta branch**.
- Passaram em `782ae89`: lint, type-check e testes (web 837, api 1079, utils 281). Também passaram os e2e
  acervo-documentos, barra-lateral e janelas-acervo (50) e aparencia (3).
- A verificação visual estrita passou em 32 de 32, mas não cobriu todas as telas.
- Uma rodada anterior, com tudo junto, teve 5 falhas e 40 testes que nem rodaram. Quatro das cinco passaram
  depois. **Ainda sem repetição:** `sem-departamento.e2e` (falhou o teste do GED "aparece em Classificar, e o
  pedido de exclusão é recusado, depois aprovado e desfeito"; causa não investigada). `janelas-admin`,
  `tabelas-admin` e `tarja` também precisam rodar de novo no commit final.
- `acervo-documentos.e2e` precisa de um departamento com mais de uma página: `E2E_DEPARTMENT=Financeiro`.
- Na revisão, conferir com atenção: ninguém ganhou nem perdeu acesso (`apps/web/src/acesso-rotas.spec.tsx`) e
  o destino das funções dos cartões removidos de `/admin/settings`.

### #64 (Arquivos e Dossiês)
- Feito em `44fd122`: totais gerais e filtros na API, com um predicado só para lista, total e indicadores, e
  um db-spec. Não há registro da bateria final neste commit: rodar testes e `test:db` antes de seguir.
- Falta: telas do Acervo e de Arquivos com as mesmas colunas e filtros, trilha, localização resumida ou
  "Digital", Remover desabilitado com explicação, redirecionamento de `/documents/arquivos/[id]` sem perder
  nenhuma ação, Status "Aberto"/"Encerrado", cartões no celular, e2e e verificação visual.
- O #55 também mexe nas telas de Arquivos (poucas linhas): mesclar o #55 primeiro e trazer a integração para cá.

## O que falta (16 tickets)

| Ticket | Espera por | Observação |
| --- | --- | --- |
| #55 | nada | Fechar testes, revisar, mesclar |
| #64 | nada | Continuar a parte web |
| #57 | nada | Ícone e cor do departamento |
| #62 | nada | Login |
| #65, #66, #67 | nada | Formulários, Protocolo, Detalhe |
| #68, depois #69 | #55 | Dashboard |
| #70, #71, #72, #73, #74 | #55 | Gestão documental, Plano, Empresa e Sobre, Usuários e Auditoria, Aparência |
| #75 | #74 | Portal |
| #76 | todos | Varredura final |

Ordem sugerida: #55 e #64; depois #68, #57, #74 e os demais. Depois do #76: `code-review` da branch de
integração, um único agente para as correções, resolver as issues e limpar as worktrees.

## Decisões que esperam o usuário

1. **Datas de Validade antigas.** Entre 2026-07-07 e o #63, a Validade podia ser gravada um dia antes, só se a
   API rodasse em fuso atrás de UTC (por exemplo, `pnpm dev` no Windows). Em contêiner UTC, grava certo. Os
   dados não distinguem data errada de certa. **Como a API roda no sistema real?** Nada foi migrado.
2. **Departamento inativo.** Os itens dele somem das listas de trabalho, inclusive para administradores, até
   ser reativado. Padrão adotado: manter assim e avisar na confirmação, com o número de documentos (#57).
3. **Isotipo branco.** Foi gerado recolorindo o PNG oficial. A Systa precisa confirmar ou enviar o dela
   (`apps/web/public/brand/isotipo-branco.png`).
4. **Contatos de suporte.** O #72 retira os antigos e não mostra nenhum até a Systa informar os novos.
5. **403 no perfil.** `GET /users/:id/physical-person` responde 403 até para o Super Admin, e o perfil aparece
   vazio. Nenhum ticket cobre isso.

As decisões já tomadas estão em [`notes/DECISIONS.md`](notes/DECISIONS.md). Todas são padrões do
coordenador, e o usuário pode mudá-las.

## Preparar o outro computador

Os comandos são para o Git Bash. Não foram testados em máquina nova.

```bash
git clone https://github.com/GilbertoJuniorDev/ged-pro-systa.git NOVO-GED   # ou: git fetch origin
cd NOVO-GED
git switch handoff/spec-50          # o checkout principal fica nesta branch
K="$PWD/docs/handoff/spec-50"
W=.claude/worktrees
grep -q 'claude/worktrees' .git/info/exclude || echo '**/.claude/worktrees/' >> .git/info/exclude

git fetch origin
git worktree add $W/integration integration/spec-50-identidade-visual
git worktree add $W/slot-a ticket/64-arquivos-dossies
git worktree add $W/slot-b ticket/55-menu-configuracoes

# Infra: só os serviços, sem os contêineres da API e da web
docker compose -f infra/docker-compose.dev.yml up -d db redis mongo minio minio-init mailhog

for s in a b; do
  (cd $W/slot-$s && pnpm install --frozen-lockfile --prefer-offline \
    && pnpm exec turbo run build --filter='./packages/@ged/*' --concurrency=2)
  bash "$K/slot.sh" $s createdb
done
(cd $W/slot-a && pnpm --filter=web exec playwright install chromium)

# Spec e tickets em arquivos, para os agentes
mkdir -p "$K/issues"
for n in $(seq 50 76); do gh issue view $n --json title,body,comments \
  --jq '"# " + .title + "\n" + .body + "\n" + ([.comments[].body] | join("\n---\n"))' > "$K/issues/$n.md"; done
```

Depois, em cada slot: subir a API (`bash "$K/slot.sh" a api`), esperar o **login** funcionar (o admin é criado
pouco depois de a porta abrir) e carregar os dados de teste com
`bash "$K/slot.sh" a run node "$K/fixtures/seed.mjs"`. Detalhes em [`notes/FIXTURES.md`](notes/FIXTURES.md).

- Versões usadas: Node 22.14, pnpm 9.0.0, Docker 29.3.
- Os slots não precisam de `.env`: o `slot.sh` define tudo, com valores só de teste local. Já o ambiente
  normal (`pnpm dev`) precisa dos seus `.env`, que não estão no git.
- Os bancos dos slots não viajam: são recriados do zero.
- O PDF da Systa **não está aqui**, porque o repositório é público. Copie-o à mão e gere o texto citado pelas
  notas: `pdftotext -layout "<arquivo>.pdf" "$K/notes/pdf.txt"` (ignorado pelo git).

## Como o trabalho roda

- **No máximo 2 implementadores ao mesmo tempo** (regra do `CLAUDE.md`), um por slot. Cada slot tem portas,
  banco, bucket e uploads próprios: a = web 3100 e API 3433; b = web 3200 e API 3533.
- Para cada ticket: criar `ticket/<n>-<nome>` a partir da ponta da integração, um agente implementa seguindo
  [`notes/IMPLEMENTER.md`](notes/IMPLEMENTER.md), e outro revisa e mescla seguindo
  [`notes/MERGER.md`](notes/MERGER.md). O merge é `--no-ff` na worktree `integration`.
- Se a integração andou no meio, o ticket traz a ponta nova e repete os testes antes do merge.
- Os agentes não fazem push. O usuário decide quando subir.
- Os agentes da máquina antiga não podem ser retomados: começar agentes novos a partir das branches.

Notas de exploração (feitas antes do #51, então as linhas citadas podem ter mudado):
[`shell`](notes/shell.md), [`dialogs-tables`](notes/dialogs-tables.md), [`screens`](notes/screens.md),
[`api`](notes/api.md) e [`risks`](notes/risks.md).

## Mensagem para começar no outro computador

> Continue a spec #50 com /mattpocock-skills:implement-spec #50. Leia antes docs/handoff/spec-50/README.md e
> notes/DECISIONS.md na branch handoff/spec-50. Não recomece: 10 tickets já estão mesclados em
> integration/spec-50-identidade-visual. Prepare os slots, feche o #55 e continue o #64.
