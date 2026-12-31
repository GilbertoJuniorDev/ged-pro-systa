import type { HttpRequest } from '../../common/interfaces/http-request.interface';

/** De onde veio o pedido, para a Auditoria. */
export interface OrigemDoPedido {
  readonly ipCliente: string | null;
  readonly userAgent: string | null;
}

export const origemDoPedido = ({ ip, headers }: HttpRequest): OrigemDoPedido => ({
  ipCliente: ip ?? null,
  userAgent: headers['user-agent'] ?? null,
});
