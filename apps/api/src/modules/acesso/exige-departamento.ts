import {
  applyDecorators,
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { JwtPayload } from '@ged/types';
import type { Observable } from 'rxjs';
import { ContaAtualService } from './conta-atual.service';

export const EXIGE_DEPARTAMENTO = 'exigeDepartamento';

interface PedidoComDepartamento {
  readonly method: string;
  readonly query: Readonly<Record<string, unknown>>;
  readonly body?: Readonly<Record<string, unknown>>;
  readonly user: JwtPayload;
}

/** Use por `@ExigeDepartamento`. Interceptor, e não guarda: num envio de ficheiro o corpo só existe depois dela. */
@Injectable()
export class DepartamentoInterceptor implements NestInterceptor {
  constructor(private readonly contaAtual: ContaAtualService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const { method, query, body, user } = context.switchToHttp().getRequest<PedidoComDepartamento>();
    const departamentoId = method === 'POST' ? body?.departamentoId : query.departamentoId;
    if (!isUUID(departamentoId)) {
      throw new BadRequestException('Informe o departamento');
    }
    await this.contaAtual.exigirDepartamento(String(departamentoId), user);
    return next.handle();
  }
}

/**
 * Lista, total, fila ou cadastro do Acervo: trabalha num departamento, informado em `departamentoId` (na
 * consulta ou, num cadastro, no corpo). Sem ele, 400; sem acesso, inativo ou inexistente, a mesma 403,
 * também para quem acessa todos. Não é o cabeçalho do Departamento ativo, que só serve ao Documento sem
 * departamento. Com envio de ficheiro, ponha acima do interceptor que lê o formulário.
 */
export const ExigeDepartamento = () =>
  applyDecorators(SetMetadata(EXIGE_DEPARTAMENTO, true), UseInterceptors(DepartamentoInterceptor));
