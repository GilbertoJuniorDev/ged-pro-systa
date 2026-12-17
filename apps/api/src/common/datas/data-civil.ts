import { hojeNoFusoDaInstancia } from '@ged/utils';

// Colunas `date` são gravadas pelo TypeORM a partir dos campos LOCAIS do Date. Um Date à
// meia-noite local com o dia civil desejado grava exatamente esse dia, qualquer que seja o
// fuso do processo — diferente de `new Date('AAAA-MM-DD')`, que é meia-noite UTC.
export function dataCivil(iso: string): Date {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return new Date(ano ?? 0, (mes ?? 1) - 1, dia ?? 1);
}

// Hoje no fuso da instância (America/Sao_Paulo), pronto para uma coluna `date`.
export function hojeComoData(agora: Date = new Date()): Date {
  return dataCivil(hojeNoFusoDaInstancia(agora));
}
