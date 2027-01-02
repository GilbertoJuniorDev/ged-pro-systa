'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConfirmDialog } from './confirm-dialog';
import { useLeaveGuard } from './use-modal';

interface Props {
  readonly active: boolean;
  /** Quando o que se perde não é o digitado. */
  readonly title?: string;
  readonly description?: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  /** A pessoa confirmou a saída; a outra tela ainda pode demorar a abrir. */
  readonly onLeave?: () => void;
}

/** Para onde a pessoa queria ir: um endereço do app, ou outra página do histórico. */
type Destination = { readonly href: string } | { readonly proceed: () => void };

/** O endereço de um clique que sairia desta tela, na mesma aba e dentro do app. */
function clickedHref(event: MouseEvent): string | null {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return null;
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link?.href || link.hasAttribute('download') || (link.target !== '' && link.target !== '_self')) {
    return null;
  }
  const url = new URL(link.href);
  const { origin, pathname, search } = window.location;
  if (url.origin !== origin || (url.pathname === pathname && url.search === search)) return null;
  return url.pathname + url.search + url.hash;
}

/**
 * Formulário fora de janela com dados não salvos: pergunta antes de seguir um link do app ou de
 * voltar, e deixa o navegador avisar ao recarregar ou fechar. A `Dialog` já faz isso sozinha.
 */
export function LeavePageGuard({
  active,
  title = 'Sair sem salvar?',
  description = 'As alterações desta tela ainda não foram salvas e serão perdidas.',
  confirmLabel = 'Sair sem salvar',
  cancelLabel = 'Continuar editando',
  onLeave,
}: Props) {
  const router = useRouter();
  const [destination, setDestination] = useState<Destination | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const guarding = active && !isLeaving;
  // Deixou de haver o que perder com a pergunta aberta (o envio terminou): ela não tem mais sentido.
  if (!active && !isLeaving && destination !== null) setDestination(null);

  useLeaveGuard(guarding, (proceed) => setDestination({ proceed }));

  useEffect(() => {
    if (!guarding) return;
    function handleClick(event: MouseEvent): void {
      const href = clickedHref(event);
      if (href === null) return;
      event.preventDefault();
      event.stopPropagation();
      setDestination({ href });
    }
    // Na janela e na captura, para chegar antes do clique do `next/link`.
    window.addEventListener('click', handleClick, true);
    return () => window.removeEventListener('click', handleClick, true);
  }, [guarding]);

  // Só navega depois que a guarda acima foi desligada.
  useEffect(() => {
    if (!isLeaving || destination === null) return;
    if ('proceed' in destination) destination.proceed();
    else router.push(destination.href);
  }, [isLeaving, destination, router]);

  if (destination === null || isLeaving) return null;
  return (
    <ConfirmDialog
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      pendingLabel="Saindo…"
      cancelLabel={cancelLabel}
      tone="danger"
      isPending={false}
      onConfirm={() => {
        onLeave?.();
        setIsLeaving(true);
      }}
      onCancel={() => setDestination(null)}
    />
  );
}
