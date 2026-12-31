'use client';

import { ESCOPO } from '@ged/types';
import { useEdicaoDePerfis, usePerfis } from '@/hooks/use-perfis';
import { SecaoDePerfis } from './secao-de-perfis';

/** Os perfis da empresa e os do departamento: o que cada um permite, criar, alterar e remover. */
export function PerfisPermissoes() {
  const { data: perfis, isError } = usePerfis();
  const edicao = useEdicaoDePerfis();

  return (
    <div className="space-y-10">
      {edicao.isError && (
        <p role="alert" className="text-sm text-danger">
          Não foi possível saber o que você pode mudar. Atualize a página para tentar de novo.
        </p>
      )}
      <SecaoDePerfis
        escopo={ESCOPO.EMPRESA}
        explicacao="Valem para o sistema inteiro. Uma pessoa tem no máximo um."
        perfis={perfis}
        isError={isError}
        edicao={edicao.data}
      />
      <SecaoDePerfis
        escopo={ESCOPO.DEPARTAMENTO}
        explicacao="Valem só no departamento em que a pessoa os recebe. Ela tem um em cada departamento."
        perfis={perfis}
        isError={isError}
        edicao={edicao.data}
      />
    </div>
  );
}
