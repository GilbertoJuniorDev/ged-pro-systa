import type { UserDto } from '@/types';
import { AtivoBadge } from './ativo-badge';

const emData = (iso: string): string => new Date(iso).toLocaleDateString('pt-BR');

/** O que falta para a pessoa aceitar o Convite. Nada se diz de um e-mail que não saiu como se tivesse saído. */
export function andamentoDoConvite({ isActive, convite }: UserDto): string | undefined {
  if (!convite) return undefined;
  if (!isActive) return 'O link não vale com o usuário inativo';
  const { enviado, expiraEm, vencido } = convite;
  if (!enviado) return 'E-mail não enviado: reenvie o Convite';
  return vencido ? `Venceu em ${emData(expiraEm)}: reenvie o Convite` : `Vence em ${emData(expiraEm)}`;
}

/** Quem ainda não aceitou o Convite não entra: "Ativo" diria o contrário. */
export function SituacaoDaConta({ user: { isActive, convite } }: { readonly user: UserDto }) {
  if (!convite) return <AtivoBadge isActive={isActive} />;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {!isActive && <AtivoBadge isActive={false} />}
      <span className="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium text-warning ring-1 ring-inset ring-warning/40">
        Convite pendente
      </span>
    </span>
  );
}

export function UltimoAcesso({ user: { convite, ultimoAcessoEm } }: { readonly user: UserDto }) {
  if (ultimoAcessoEm) {
    return new Date(ultimoAcessoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }
  // Quem já entrava antes de o sistema guardar isto pode ter entrado sem deixar registro.
  return convite ? 'Ainda não entrou' : 'Sem registro';
}
