import { Lock } from 'lucide-react';
import type { OpcoesDeAcessoDto } from '@ged/types';
import { useAuth } from '@/hooks/use-auth';
import { InfoNote } from '@/components/ui/info-note';
import { MultiCombobox } from '@/components/ui/multi-combobox';

export interface Autor {
  readonly id: string;
  readonly nome: string;
}

interface Props {
  /** Ausentes enquanto carregam. */
  readonly opcoes: OpcoesDeAcessoDto | undefined;
  readonly autor?: Autor;
  readonly values: readonly string[];
  readonly onChange: (pessoaIds: string[]) => void;
  readonly error?: string;
}

const MAXIMO_DE_NOMES = 5;
const emLista = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

function listar(nomes: readonly string[]): string {
  const mais = nomes.length - MAXIMO_DE_NOMES;
  if (mais <= 1) return emLista.format(nomes);
  return emLista.format([...nomes.slice(0, MAXIMO_DE_NOMES), `mais ${mais} pessoas`]);
}

function fraseDasLiberadas(nomes: readonly string[], comigo: boolean, soEstas: boolean): string {
  if (nomes.length > 1) return `Vão poder abrir este documento: ${listar(nomes)}.`;
  if (comigo) return `${soEstas ? 'Só você' : 'Você'} vai poder abrir este documento.`;
  return `Vai poder abrir este documento: ${listar(nomes)}.`;
}

function fraseDosPerfis(nomes: readonly string[], soEstes: boolean): string {
  const abrem = nomes.length === 1 ? 'abre' : 'abrem';
  const inicio = soEstes ? `Só ${abrem} este documento` : `Também ${abrem}`;
  return `${inicio}, porque o perfil no departamento acessa os sigilosos: ${listar(nomes)}.`;
}

/** Quem é liberado para abrir e baixar um Documento Sigiloso, e quem vai poder abri-lo assim. */
export function PessoasLiberadasField({ opcoes, autor, values, onChange, error }: Props) {
  const { user } = useAuth();
  const euId = user?.id ?? '';
  const pessoas = opcoes?.pessoas ?? [];
  const outras = values.filter((id) => id !== euId);
  // Quem já abre os Sigilosos pelo perfil não precisa de liberação; a que já tem continua. A API segue a mesma regra.
  const euAbroPeloPerfil = opcoes?.abremSigilosos.some(({ id }) => id === euId) ?? false;
  const euNaLista = values.includes(euId) || !euAbroPeloPerfil;
  // Conta desativada e, para quem não é um, Super Admin não são oferecidos, mas os já liberados continuam.
  const ocultas = opcoes ? outras.filter((id) => !pessoas.some((p) => p.id === id)) : [];
  const escolhidas = outras.filter((id) => !ocultas.includes(id));

  const nomesDasLiberadas = pessoas.filter(({ id }) => escolhidas.includes(id)).map(({ nome }) => nome);
  const vaoAbrir = [...(euNaLista ? ['você'] : []), ...nomesDasLiberadas];
  const pelosPerfis = (opcoes?.abremSigilosos ?? []).filter(({ id }) => id !== euId && !values.includes(id));
  const abremPeloPerfil = [...(euNaLista ? [] : ['você']), ...pelosPerfis.map(({ nome }) => nome)];
  const autorFicaDeFora =
    autor !== undefined &&
    autor.id !== euId &&
    !values.includes(autor.id) &&
    pessoas.some(({ id }) => id === autor.id) &&
    !pelosPerfis.some(({ id }) => id === autor.id);

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="acesso-pessoas" className="mb-1 block text-sm text-muted-foreground">
          Usuários com acesso
        </label>
        {euNaLista && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <span
              title="Quem escolhe o acesso não pode ficar sem abrir o documento"
              className="inline-flex items-center gap-1 rounded-md bg-foreground/10 px-2 py-1 text-xs font-medium text-foreground"
            >
              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
              Você{user?.name ? ` (${user.name})` : ''}
            </span>
          </div>
        )}
        <MultiCombobox
          id="acesso-pessoas"
          values={escolhidas}
          onValuesChange={(ids) => onChange([...(euNaLista && euId ? [euId] : []), ...ids, ...ocultas])}
          options={pessoas
            .filter(({ id }) => id !== euId)
            .map(({ id, nome, email }) => ({ value: id, label: `${nome} (${email})` }))}
          disabled={!opcoes}
          placeholder="Selecionar usuários"
          searchPlaceholder="Buscar usuário…"
          error={!!error}
        />
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
        <p className="mt-1 text-xs text-muted-foreground">
          A liberação inclui baixar o documento, mesmo sem a permissão “Baixar”.
        </p>
        {ocultas.length > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">
            {ocultas.length === 1
              ? 'Mais 1 usuário, que não aparece nesta lista, continua liberado.'
              : `Mais ${ocultas.length} usuários, que não aparecem nesta lista, continuam liberados.`}
          </p>
        )}
      </div>

      {opcoes && (
        <div aria-live="polite">
          <InfoNote>
            {vaoAbrir.length > 0 && <p>{fraseDasLiberadas(vaoAbrir, euNaLista, abremPeloPerfil.length + ocultas.length === 0)}</p>}
            {abremPeloPerfil.length > 0 && <p>{fraseDosPerfis(abremPeloPerfil, vaoAbrir.length + ocultas.length === 0)}</p>}
            {autorFicaDeFora && (
              <p className="font-medium">{`${autor.nome}, que protocolou este documento, não vai mais poder abri-lo.`}</p>
            )}
          </InfoNote>
        </div>
      )}
    </div>
  );
}
