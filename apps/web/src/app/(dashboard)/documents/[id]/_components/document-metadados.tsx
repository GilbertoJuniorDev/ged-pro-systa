'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { dataHoraNoFusoDaInstancia, formatCnpj, formatCpf } from '@ged/utils';
import { FUNDAMENTO, FUNDAMENTO_LABEL, type DocumentDto } from '@/types';
import { useDepartmentDetails } from '@/hooks/use-departments';
import { enderecoDoDossie, type Guarda, type LocalizacaoDoDocumento } from '@/hooks/use-localizacao-do-documento';
import { useModoUso } from '@/hooks/use-modo-uso';
import { useOpcoesDeAcesso } from '@/hooks/use-documents';
import { tituloDoArquivo } from '@/lib/arquivos';
import { rotuloClasseDoDocumento } from '@/lib/classes';
import { ORIGEM_LABEL } from '@/lib/origem-documento';
import { formatarDataCivil, formatBytes } from '@/lib/utils';
import { DepartmentIcon } from '@/components/departments/department-icon';
import { DepartamentosAdicionaisLista } from '@/components/documents/departamentos-adicionais-lista';
import { LocalDoArquivo } from '@/components/documents/local-do-arquivo';
import { NivelAcessoBadge } from '@/components/documents/nivel-acesso-badge';
import { SemDepartamentoBadge } from '@/components/documents/sem-departamento-badge';
import { SituacaoBadge } from '@/components/documents/situacao-badge';
import { ValidadeDoDocumento } from '@/components/documents/validade-do-documento';

const LINK =
  'inline-flex items-center rounded-sm text-primary transition-colors hover:text-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11';

function Grupo({ titulo, children }: { readonly titulo: string; readonly children: ReactNode }) {
  return (
    <div className="border-t border-border pt-5">
      <h3 className="mb-4 text-base font-semibold text-foreground">{titulo}</h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">{children}</dl>
    </div>
  );
}

function Campo({ nome, largo = false, children }: { readonly nome: string; readonly largo?: boolean; readonly children: ReactNode }) {
  return (
    <div className={largo ? 'min-w-0 sm:col-span-2 xl:col-span-3' : 'min-w-0'}>
      <dt className="text-xs font-medium text-muted-foreground">{nome}</dt>
      <dd className="mt-1 text-sm wrap-anywhere text-foreground">{children}</dd>
    </div>
  );
}

function Vago({ children = 'Não informado' }: { readonly children?: string }) {
  return <span className="text-muted-foreground italic">{children}</span>;
}

// Os nomes são de quem pode mudar as liberações; aos demais, nada aparece.
function UsuariosLiberados({ document: { departamentoId, acoes, acessoUsuarioIds } }: { readonly document: DocumentDto }) {
  const { data } = useOpcoesDeAcesso(departamentoId, acoes.includes('GERENCIAR_NIVEL_ACESSO'));
  const nomes = (data?.pessoas ?? []).filter(({ id }) => acessoUsuarioIds.includes(id)).map(({ nome }) => nome);
  if (nomes.length === 0) return null;
  return (
    <span className="mt-1 block text-xs text-muted-foreground">
      Também visível para: <span className="text-foreground">{nomes.join(', ')}</span>
    </span>
  );
}

function Interessado({ document: { interessadoNome, interessadoDocumento } }: { readonly document: DocumentDto }) {
  if (!interessadoNome) return <Vago />;
  return (
    <>
      <span>{interessadoNome}</span>
      {interessadoDocumento && (
        <span className="block text-xs text-muted-foreground">
          {interessadoDocumento.length === 14 ? formatCnpj(interessadoDocumento) : formatCpf(interessadoDocumento)}
        </span>
      )}
    </>
  );
}

/** Vazio nos Documentos anteriores a ele e nos que mudaram de nível junto com o Dossiê ou o Arquivo. */
function Fundamento({ document: { fundamento, fundamentoTexto } }: { readonly document: DocumentDto }) {
  if (!fundamento) return <Vago />;
  if (fundamento !== FUNDAMENTO.OUTRO || !fundamentoTexto) return <>{FUNDAMENTO_LABEL[fundamento]}</>;
  return <>{`${FUNDAMENTO_LABEL[fundamento]}: ${fundamentoTexto}`}</>;
}

const AUSENTE: Readonly<Record<Exclude<Guarda<unknown>['estado'], 'aberto'>, { dossie: string; local: string }>> = {
  nenhum: { dossie: 'Avulso, fora de Dossiê', local: 'Não informado' },
  carregando: { dossie: 'Carregando…', local: 'Carregando…' },
  'sem-acesso': {
    dossie: 'Em um Dossiê a que você não tem acesso',
    local: 'Depende do Dossiê, a que você não tem acesso',
  },
  erro: { dossie: 'Não foi possível carregar o Dossiê', local: 'Não foi possível carregar a localização' },
};

function Localizacao({ dossie, arquivo }: LocalizacaoDoDocumento) {
  if (arquivo.estado !== 'aberto') {
    // O Dossiê aparece, mas o Arquivo dele não.
    if (arquivo.estado === 'sem-acesso' && dossie.item) return <Vago>Em um Arquivo a que você não tem acesso</Vago>;
    return <Vago>{AUSENTE[arquivo.estado].local}</Vago>;
  }
  return (
    <>
      <Link href={`/documents?arquivo=${arquivo.item.id}`} className={LINK}>
        {tituloDoArquivo(arquivo.item)}
      </Link>
      <span className="block text-xs text-muted-foreground">
        <LocalDoArquivo arquivo={arquivo.item} />
      </span>
    </>
  );
}

interface Props {
  readonly document: DocumentDto;
  readonly localizacao: LocalizacaoDoDocumento;
}

/** Tudo o que o sistema sabe do Documento. Campo vazio diz "Não informado", nunca some. */
export function DocumentMetadados({ document, localizacao }: Props) {
  const { isGed } = useModoUso();
  const detalhesDoDepartamento = useDepartmentDetails();
  const { dossie } = localizacao;

  return (
    <section aria-labelledby="metadados" className="space-y-6 rounded-card border border-border bg-surface p-4 sm:p-6">
      <h2 id="metadados" className="text-lg font-semibold text-foreground">
        Metadados
      </h2>

      <Grupo titulo="Protocolo">
        <Campo nome="Número de protocolo">
          <span className="tabular-nums">{document.numeroProtocolo}</span>
        </Campo>
        <Campo nome="Tipo documental">{document.tipoDocumental?.nome ?? <Vago />}</Campo>
        <Campo nome="Interessado">
          <Interessado document={document} />
        </Campo>
        <Campo nome="Data do documento">{formatarDataCivil(document.dataDocumento)}</Campo>
        <Campo nome="Origem">{document.origem ? ORIGEM_LABEL[document.origem] : <Vago />}</Campo>
        <Campo nome="Atualizado em">{dataHoraNoFusoDaInstancia(new Date(document.updatedAt))}</Campo>
        <Campo nome="Descrição" largo>
          {document.descricao ? <span className="whitespace-pre-line">{document.descricao}</span> : <Vago />}
        </Campo>
      </Grupo>

      <Grupo titulo="Classificação e acesso">
        <Campo nome="Departamento">
          {document.departamentoId === null ? (
            <SemDepartamentoBadge />
          ) : (
            <span className="flex items-center gap-2">
              <DepartmentIcon department={detalhesDoDepartamento(document.departamentoId)} size="sm" />
              <span className="min-w-0">{document.departamentoNome ?? '—'}</span>
            </span>
          )}
        </Campo>
        <Campo nome={isGed ? 'Classe' : 'Categoria'}>
          {document.classe || isGed ? rotuloClasseDoDocumento(document) : <Vago />}
        </Campo>
        <Campo nome="Dossiê">
          {dossie.estado === 'aberto' ? (
            <Link href={enderecoDoDossie(localizacao)} className={LINK}>
              {dossie.item.nome}
            </Link>
          ) : (
            <Vago>{AUSENTE[dossie.estado].dossie}</Vago>
          )}
        </Campo>
        <Campo nome="Localização">
          <Localizacao {...localizacao} />
        </Campo>
        <Campo nome="Nível de acesso">
          <NivelAcessoBadge nivel={document.nivelAcesso} />
          {document.nivelAcesso === 'SIGILOSO' && <UsuariosLiberados document={document} />}
        </Campo>
        {document.nivelAcesso !== 'PUBLICO' && (
          <Campo nome="Fundamento">
            <Fundamento document={document} />
          </Campo>
        )}
        {/* Só o Restrito se compartilha com outros departamentos. */}
        {document.nivelAcesso === 'RESTRITO' && (
          <Campo nome="Departamentos adicionais">
            {document.departamentosAdicionais.length > 0 ? (
              <DepartamentosAdicionaisLista adicionais={document.departamentosAdicionais} />
            ) : (
              <Vago>Nenhum</Vago>
            )}
          </Campo>
        )}
        <Campo nome="Validade">{document.validade ? <ValidadeDoDocumento documento={document} /> : <Vago />}</Campo>
        {!isGed && document.situacao && (
          <Campo nome="Situação">
            <SituacaoBadge situacao={document.situacao} />
          </Campo>
        )}
      </Grupo>

      <Grupo titulo="Conteúdo">
        <Campo nome="Arquivo enviado">{document.arquivoNome}</Campo>
        <Campo nome="Tipo do arquivo enviado">{document.arquivoMimeType}</Campo>
        <Campo nome="Tamanho">{formatBytes(document.arquivoTamanho)}</Campo>
        <Campo nome="Hash SHA-256" largo>
          {document.hashSha256 ? (
            <span className="font-mono text-xs">{document.hashSha256}</span>
          ) : (
            <Vago>Ainda não calculado</Vago>
          )}
        </Campo>
      </Grupo>
    </section>
  );
}
