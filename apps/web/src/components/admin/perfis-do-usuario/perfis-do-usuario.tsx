'use client';

import { ESCOPO } from '@ged/types';
import { FormSection } from '@/components/ui/form-section';
import { InfoNote } from '@/components/ui/info-note';
import { useDepartments } from '@/hooks/use-departments';
import { useConcessao, usePerfis } from '@/hooks/use-perfis';
import { PerfilField } from './perfil-field';
import { comPerfilEm, perfilEm, type PerfisEscolhidos } from './perfis-escolhidos';

interface Props {
  readonly value: PerfisEscolhidos;
  /** Os que a pessoa já tem gravados. */
  readonly atual: PerfisEscolhidos;
  readonly onChange: (perfis: PerfisEscolhidos) => void;
  /** Com ele, nada muda: a tela mostra os perfis e o motivo. */
  readonly motivoBloqueio?: string;
}

/**
 * O perfil da empresa e o de cada departamento de uma pessoa. O que quem está conectado não pode
 * dar nem retirar vem da API (`useConcessao`) e aparece desabilitado, com o motivo.
 */
export function PerfisDoUsuario({ value, atual, onChange, motivoBloqueio }: Props) {
  const perfis = usePerfis();
  const concessao = useConcessao();
  const departamentos = useDepartments();

  if (perfis.isError || concessao.isError || departamentos.isError) {
    return (
      <p role="alert" className="text-sm text-danger">
        Não foi possível carregar os perfis.
      </p>
    );
  }
  if (!perfis.data || !concessao.data || !departamentos.data) {
    return (
      <div className="space-y-3" role="status" aria-label="Carregando os perfis…">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-11 animate-pulse rounded-control bg-border" />
        ))}
      </div>
    );
  }

  const falta = concessao.data;
  const doEscopo = (escopo: string) => perfis.data.filter((perfil) => perfil.escopo === escopo);
  const daEmpresa = doEscopo(ESCOPO.EMPRESA).find(({ id }) => id === value.perfilEmpresaId);
  // Um inativo só aparece enquanto a pessoa tem perfil nele, para ficar como está ou ser retirado.
  const lugares = departamentos.data
    .filter(({ id, isActive }) => isActive || perfilEm(atual, id) !== null)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  return (
    <div className="space-y-6">
      {motivoBloqueio && (
        <InfoNote>
          <p>{motivoBloqueio}</p>
        </InfoNote>
      )}

      <PerfilField
        id="perfil-empresa"
        label="Perfil da empresa"
        semPerfil="Nenhum"
        perfis={doEscopo(ESCOPO.EMPRESA)}
        falta={falta.empresa}
        value={value.perfilEmpresaId}
        atual={atual.perfilEmpresaId}
        disabled={motivoBloqueio !== undefined}
        onChange={(perfilEmpresaId) => onChange({ ...value, perfilEmpresaId })}
      />

      <FormSection title="Perfil em cada departamento">
        {daEmpresa?.permissoes.includes('ACESSAR_TODOS_DEPARTAMENTOS') && (
          <InfoNote>
            <p>
              O perfil {daEmpresa.nome} já acessa todos os departamentos, com todas as permissões menos
              &quot;Acessar sigilosos&quot;.
            </p>
          </InfoNote>
        )}
        {lugares.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum departamento cadastrado.</p>
        ) : (
          <ul className="divide-y divide-border">
            {lugares.map(({ id, nome, isActive }) => (
              <li key={id} className="py-3 first:pt-0 last:pb-0">
                <PerfilField
                  id={`perfil-${id}`}
                  label={isActive ? nome : `${nome} (inativo)`}
                  semPerfil="Sem acesso"
                  perfis={doEscopo(ESCOPO.DEPARTAMENTO).filter((perfil) => isActive || perfil.id === perfilEm(atual, id))}
                  falta={falta.departamentos[id] ?? falta.demaisDepartamentos}
                  value={perfilEm(value, id)}
                  atual={perfilEm(atual, id)}
                  disabled={motivoBloqueio !== undefined}
                  onChange={(perfilId) => onChange(comPerfilEm(value, id, perfilId))}
                />
              </li>
            ))}
          </ul>
        )}
      </FormSection>
    </div>
  );
}
