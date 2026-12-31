'use client';

import Link from 'next/link';
import { InfoNote } from '@/components/ui/info-note';
import { usePerfis } from '@/hooks/use-perfis';
import { quantos } from '@/lib/quantos';
import { PERMISSOES_SO_DO_GED } from './modos';

/** Os perfis em que a troca põe alguma permissão em vigor. No RED, só aqui elas aparecem. */
export function PerfisARever() {
  const { data: perfis } = usePerfis();
  const guardadas = (perfis ?? []).flatMap(({ id, nome, pessoas, permissoes }) => {
    const nomes = PERMISSOES_SO_DO_GED.filter(({ codigo }) => permissoes.includes(codigo)).map(
      ({ rotulo }) => `"${rotulo}"`,
    );
    return nomes.length === 0 ? [] : [{ id, nome, pessoas, nomes: nomes.join(', ') }];
  });
  if (guardadas.length === 0) return null;

  return (
    <div className="mt-6">
      <InfoNote>
        <p>
          Antes de trocar, veja em{' '}
          <Link href="/admin/perfis" className="font-medium text-primary underline underline-offset-2">
            Perfis e permissões
          </Link>{' '}
          se estes perfis, que guardam permissões do GED, estão com as pessoas certas:
        </p>
        <ul aria-label="Perfis com permissões guardadas" className="list-disc space-y-1 pl-5">
          {guardadas.map(({ id, nome, pessoas, nomes }) => (
            <li key={id}>
              <span className="font-medium">{nome}</span> (
              {pessoas === 0 ? 'ninguém' : quantos(pessoas, 'pessoa', 'pessoas')}
              ): {nomes}
            </li>
          ))}
        </ul>
      </InfoNote>
    </div>
  );
}
