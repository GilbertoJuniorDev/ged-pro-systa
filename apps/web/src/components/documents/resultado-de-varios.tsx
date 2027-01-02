'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { LinhaDoEnvio } from './linha-do-envio';
import { foiRegistrado, type Envio } from './use-envio-de-varios';

const BOTAO =
  'flex min-h-11 cursor-pointer items-center justify-center rounded-pill px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface';
const PRINCIPAL = `${BOTAO} bg-primary text-primary-foreground hover:bg-primary-hover`;
const SECUNDARIO = `${BOTAO} border border-border text-foreground hover:bg-foreground/5`;

function tituloDe(envios: readonly Envio[], enviando: boolean): string {
  const total = envios.length;
  if (enviando) {
    const atual = envios.findIndex(({ situacao }) => situacao === 'enviando');
    return `Protocolando documento ${Math.max(atual, 0) + 1} de ${total}`;
  }
  const registrados = envios.filter(foiRegistrado).length;
  if (registrados === 0) return total === 1 ? 'O documento não foi protocolado' : 'Nenhum documento foi protocolado';
  if (registrados < total) return `${registrados} de ${total} documentos protocolados`;
  return total === 1 ? 'Documento protocolado' : `${total} documentos protocolados`;
}

interface Props {
  readonly envios: readonly Envio[];
  readonly enviando: boolean;
  readonly progresso: number;
  readonly onTentarDeNovo: () => void;
  readonly onCorrigir: () => void;
  readonly onNovo: () => void;
}

/** O envio de vários documentos: o andamento e, no fim, os registrados com o número e os que falharam. */
export function ResultadoDeVarios({ envios, enviando, progresso, onTentarDeNovo, onCorrigir, onNovo }: Props) {
  const tituloRef = useRef<HTMLHeadingElement>(null);
  // O formulário, ou o botão que recomeçou o envio, saiu da tela com o foco.
  useEffect(() => tituloRef.current?.focus(), [enviando]);
  const falhas = envios.filter(({ situacao }) => situacao === 'falhou').length;

  return (
    <section aria-labelledby="resultado-titulo" className="space-y-5">
      <h2
        id="resultado-titulo"
        ref={tituloRef}
        tabIndex={-1}
        className="text-lg font-semibold text-foreground focus:outline-none"
      >
        {tituloDe(envios, enviando)}
      </h2>

      <ul className="space-y-3">
        {envios.map((envio) => (
          <LinhaDoEnvio key={envio.pedido.id} envio={envio} progresso={progresso} />
        ))}
      </ul>

      {!enviando && (
        <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
          {falhas > 0 ? (
            <>
              <button type="button" onClick={onCorrigir} className={SECUNDARIO}>
                {falhas === 1 ? 'Corrigir o que falhou' : 'Corrigir os que falharam'}
              </button>
              <button type="button" onClick={onTentarDeNovo} className={PRINCIPAL}>
                Tentar de novo
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onNovo} className={SECUNDARIO}>
                Protocolar outros documentos
              </button>
              <Link href="/documents" className={PRINCIPAL}>
                Ir para o Acervo
              </Link>
            </>
          )}
        </div>
      )}
    </section>
  );
}
