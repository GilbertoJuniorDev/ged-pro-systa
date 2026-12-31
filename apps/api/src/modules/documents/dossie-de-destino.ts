import { BadRequestException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { Dossie } from '@ged/database';
import type { Acesso } from '../acesso/acesso';
import { podeNoDossie } from '../acesso/acesso-ao-arquivo-e-dossie';
import { assertDossieRecebeDocumentos } from './temporalidade-do-dossie';

/**
 * O Dossiê em que um Documento do departamento vai entrar, ao Protocolar ou ao editar. O que a pessoa não
 * vê responde como o que não existe.
 */
export async function dossieDeDestino(
  dossieRepo: Pick<Repository<Dossie>, 'findOne'>,
  dossieId: string,
  departamentoId: string | null,
  acesso: Acesso,
): Promise<Dossie> {
  const dossie = await dossieRepo.findOne({ where: { id: dossieId } });
  if (!dossie || !podeNoDossie(acesso, 'VISUALIZAR', dossie)) {
    throw new BadRequestException('Dossiê não encontrado');
  }
  if (dossie.departamentoId !== departamentoId) {
    throw new BadRequestException('O dossiê deve pertencer ao mesmo departamento do documento');
  }
  assertDossieRecebeDocumentos(dossie);
  return dossie;
}
