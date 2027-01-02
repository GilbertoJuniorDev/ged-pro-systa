import { Check, ClipboardList } from 'lucide-react';
import { formatarDataCivil } from '@/lib/utils';

interface ReleaseNote {
  /** Dia em que a atualização foi publicada (`AAAA-MM-DD`); ausente enquanto não houver um registrado. */
  readonly date?: string;
  readonly changes: readonly string[];
}

/**
 * Da mais recente à mais antiga, no vocabulário de quem usa. Só o que o sistema já faz: o que está
 * planejado não entra. As datas são as das publicações registradas na branch `main`.
 */
const RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    changes: [
      'Protocolo de até 20 documentos de uma vez, com os dados em comum preenchidos uma só vez. Cada um recebe o próprio Número de protocolo e, se um falhar, só ele é enviado de novo.',
      'Documentos Restritos e Sigilosos pedem o Fundamento do Nível de acesso ao protocolar e ao mudar o nível. Os anteriores aparecem como "não informado".',
      'No GED, tela "Avaliação": os Dossiês e Documentos avulsos que cumpriram o prazo de guarda, com a regra aplicada, para decidir entre eliminar, guardar para sempre ou prorrogar.',
      'Transferências e a nova tela "Recolhimento" trabalham por Dossiê ou Documento avulso, vários de uma vez, e geram a Guia de Transferência e o Termo de Recolhimento em PDF.',
      'Nova tela "Eliminação": monta-se a Listagem, outra pessoa a aprova, publica-se o Edital e só então se executa. Eliminar não tem volta, e a Listagem guarda o registro do que saiu.',
      'Duas permissões novas: "Montar listagem de eliminação", que o Gestor documental já traz, e "Aprovar eliminação", que o Administrador já tem.',
      'Em "Empresa e modo de uso", os membros da Comissão de avaliação e a regra do Edital, que começa obrigatório e com 30 dias.',
      'O prazo na fase Intermediária conta da transferência ou do fim do prazo na Corrente, o que vier depois: transferir antes do prazo não encurta a guarda. Alguns itens podem deixar de aparecer como prontos para a Destinação.',
    ],
  },
  {
    date: '2026-12-31',
    changes: [
      'Depois desta atualização, todos precisam entrar de novo uma vez.',
      'Perfis no lugar das permissões individuais, que deixam de valer: cada pessoa passa a ter um perfil em cada departamento (Gestor documental, Protocolista ou Consulta) e, se for o caso, um perfil da empresa (Administrador ou Auditor). O que ela pode fazer depende do perfil no departamento do item, e a tela mostra só as ações permitidas.',
      'Quem já era administrador vira Administrador. As demais pessoas começam como Consulta em cada departamento que já tinham: para protocolar, editar ou excluir, peça ao Administrador o perfil adequado.',
      'Todo documento novo precisa de um departamento: ele entra no departamento em que você está trabalhando.',
      'Nova tela "Perfis e permissões", para ajustar os perfis prontos e criar outros. Ninguém altera os próprios perfis nem concede o que não tem.',
      'Documentos sigilosos, também os que já existem, não abrem mais automaticamente para o Administrador nem para o Super Admin: só com liberação individual, que agora inclui baixar o arquivo, ou com a permissão "Acessar sigilosos", que nenhum perfil pronto traz. Quem foi liberado abre o documento pelo link, mesmo sem perfil em um departamento.',
      'Listas, indicadores e cadastros do Acervo mostram só o departamento em que você está trabalhando. A seleção mostra o seu perfil e as pendências de cada um. Com mais de 8 departamentos, ela e a lista de "Trocar departamento" têm busca.',
      'Arquivos e documentos podem ser compartilhados com outro departamento para Leitura ou para Edição, e aparecem nas listas dos dois; no outro departamento, um selo diz quem compartilhou.',
      'Num Arquivo compartilhado, uma mensagem avisa que os Dossiês ficam com o departamento dono. O link de um Dossiê ou Arquivo de outro departamento abre o conteúdo dele, sem trocar de departamento, para quem tem acesso a ele.',
      'Quem já abre os documentos sigilosos pelo perfil não entra mais na lista de usuários com acesso ao salvar um deles.',
      'Pessoas novas recebem um Convite por e-mail e criam a própria senha; o administrador não define mais senhas.',
      'O cadastro de pessoas não pede mais data de nascimento, sexo, endereço nem telefone, e o CPF passa a ser opcional. A lista de usuários mostra os departamentos e o último acesso.',
      'Departamentos têm Responsável. A sigla não muda depois do primeiro Arquivo, só se remove um departamento vazio, e um departamento inativo deixa o que guarda só para leitura.',
      'A Auditoria abre para quem tem "Consultar Auditoria", registra quem concedeu ou retirou cada perfil e oculta os dados de um documento sigiloso de quem não pode abri-lo.',
      'Na Auditoria aparecem os nomes de quem agiu e do usuário afetado. Ativar ou desativar um usuário e mudar uma configuração do sistema também ficam registrados.',
    ],
  },
  {
    date: '2026-12-24',
    changes: [
      'Dois modos de uso: RED, para guardar, organizar e encontrar documentos, e GED, que acrescenta prazos de guarda e Destinação.',
      'Plano de Classificação em árvore. No RED ele se chama Categorias e é opcional.',
      'No GED, Tabela de Temporalidade com histórico de versões e telas para classificar em lote, transferir documentos e aprovar exclusões.',
      'Lixeira: um documento excluído pode ser restaurado em até 30 dias.',
      'Cadastros de Tipos documentais e de Endereçamento, para dizer onde cada Arquivo está guardado.',
      'Faixa no topo com o departamento em que você está trabalhando e a troca para outro.',
      'Dashboard com indicadores e gráficos do departamento ativo, com atalho para as listas.',
      'Entrada no sistema direto no último departamento usado neste dispositivo.',
      'Formulários de Arquivo e de Dossiê em seções, com a prévia do código e, no GED, os prazos da Classe escolhida.',
      'Protocolo em seções, com o nome preenchido a partir do ficheiro e um comprovante com o Número de protocolo.',
      'Detalhe do Documento com o caminho até ele, os dados completos e, no GED, o quadro do ciclo de vida.',
      'Exclusão que explica o que vai acontecer com o documento no RED e no GED.',
      'Tela de entrada com a marca e o selo do Modo de uso.',
      'Nova identidade visual, menu reorganizado e telas que se adaptam ao celular.',
      'Logos próprios para fundo claro e para fundo escuro, no Sistema e no Portal.',
    ],
  },
  {
    date: '2026-11-20',
    changes: [
      'Cores revistas nos Temas claro e escuro, com textos mais legíveis.',
      'Pré-visualização das cores escolhidas nos dois Temas, em Aparência.',
    ],
  },
  {
    date: '2026-11-12',
    changes: ['A área Documentos passou a se chamar Acervo.'],
  },
  {
    date: '2026-09-18',
    changes: [
      'Navegação por Arquivos, Dossiês, Documentos e Avulsos.',
      'Tela de Arquivos.',
      'Cores e Logo próprios para o Sistema e para o Portal.',
    ],
  },
  {
    date: '2026-08-04',
    changes: [
      'Opção "Lembrar de mim neste dispositivo" ao entrar.',
      'Nomes das permissões em português.',
    ],
  },
  {
    date: '2026-07-16',
    changes: ['Dashboard com o resumo dos documentos.'],
  },
  {
    date: '2026-07-15',
    changes: [
      'Portal público de documentos.',
      'Nível de acesso por documento, com escolha de quem pode abrir.',
      'Permissões próprias para criar, editar e excluir documentos.',
    ],
  },
  {
    date: '2026-05-21',
    changes: [
      'Lançamento inicial.',
      'Entrada com e-mail e senha.',
      'Permissões por módulo e por usuário.',
      'Temas claro e escuro.',
    ],
  },
];

export function ReleaseNotes() {
  return (
    <section
      aria-labelledby="sobre-notas"
      className="rounded-card border border-border glass p-6 shadow-sm lg:col-span-2"
    >
      <div className="mb-6 flex items-center gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
          <ClipboardList className="size-6" aria-hidden="true" />
        </span>
        <h2 id="sobre-notas" className="text-lg font-bold text-foreground">
          Notas de versão
        </h2>
      </div>

      <div className="space-y-6">
        {RELEASE_NOTES.map(({ date, changes }) => (
          <div key={date ?? 'recente'}>
            <h3 className="mb-3 text-sm font-semibold text-foreground">
              {date ? <time dateTime={date}>{formatarDataCivil(date)}</time> : 'Atualização mais recente'}
            </h3>
            <ul className="space-y-2">
              {changes.map((change) => (
                <li key={change} className="flex items-start gap-2 text-sm text-muted-foreground">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                  {change}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
