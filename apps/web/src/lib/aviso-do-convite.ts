import { toast } from 'sonner';
import type { UserDto } from '@ged/types';

/** Diz se o e-mail do Convite saiu, conforme a API: uma pessoa salva sem ele ainda não tem como entrar. */
export function avisarDoConvite(feito: string, { email, convite }: Pick<UserDto, 'email' | 'convite'>): void {
  if (convite?.enviado) {
    toast.success(`${feito} O Convite foi enviado para ${email}.`);
    return;
  }
  toast.warning(`${feito} O e-mail com o Convite não foi enviado. Use "Reenviar Convite" para tentar de novo.`, {
    duration: 10_000,
  });
}
