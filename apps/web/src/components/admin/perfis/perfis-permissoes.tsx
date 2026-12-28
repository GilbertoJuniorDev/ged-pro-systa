'use client';

import { ESCOPO } from '@ged/types';
import { usePerfis } from '@/hooks/use-perfis';
import { MatrizDePerfis } from './matriz-de-perfis';

/** O que cada perfil permite: os da empresa e os do departamento, em matrizes separadas. */
export function PerfisPermissoes() {
  const { data: perfis, isError } = usePerfis();

  return (
    <div className="space-y-10">
      <MatrizDePerfis
        titulo="Perfis da empresa"
        explicacao="Valem para o sistema inteiro. Uma pessoa tem no máximo um."
        escopo={ESCOPO.EMPRESA}
        perfis={perfis}
        isError={isError}
      />
      <MatrizDePerfis
        titulo="Perfis do departamento"
        explicacao="Valem só no departamento em que a pessoa os recebe. Ela tem um em cada departamento."
        escopo={ESCOPO.DEPARTAMENTO}
        perfis={perfis}
        isError={isError}
      />
    </div>
  );
}
