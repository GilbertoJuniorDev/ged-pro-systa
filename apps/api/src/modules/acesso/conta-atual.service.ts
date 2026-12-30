import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { Department, RefreshToken, User } from '@ged/database';
import {
  PERMISSOES_DA_EMPRESA,
  PERMISSOES_DO_DEPARTAMENTO,
  RECUSA_DE_DEPARTAMENTO,
  type JwtPayload,
  type MeResponseDto,
} from '@ged/types';
import {
  lerAcesso,
  temEmTodosOsDepartamentos,
  temNaEmpresa,
  temNoDepartamento,
  type Acesso,
} from './acesso';

/**
 * A pessoa do token como ela está no banco agora, a cada requisição. Quem saiu, foi desativado ou
 * excluído deixa de entrar na hora, e quem é Super Admin se lê aqui, não no token.
 */
@Injectable()
export class ContaAtualService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** `sessaoId`: a sessão que o token diz ser a dele. */
  async resolver({ sub, email, departamentoAtivoId }: Omit<JwtPayload, 'superAdmin'>, sessaoId: unknown): Promise<JwtPayload> {
    const { manager } = this.dataSource;
    const [usuario, aberta] = await Promise.all([
      manager.findOne(User, { where: { id: sub } }),
      typeof sessaoId === 'string' && manager.existsBy(RefreshToken, { userId: sub, sessaoId }),
    ]);
    if (!aberta || !usuario?.isActive || usuario.convitePendente) {
      throw new UnauthorizedException('Token de acesso inválido');
    }
    return { sub, email, superAdmin: usuario.superAdmin, ...(departamentoAtivoId !== undefined && { departamentoAtivoId }) };
  }

  /** Os perfis da pessoa agora, para decidir o que ela pode. */
  async acesso({ sub, departamentoAtivoId: informado }: JwtPayload): Promise<Acesso> {
    const acesso = await lerAcesso(this.dataSource.manager, sub);
    if (!acesso?.ativo) {
      throw new UnauthorizedException('Token de acesso inválido');
    }
    const departamentoAtivoId = informado?.toLowerCase();
    return departamentoAtivoId !== undefined && (await this.trabalhaEm(departamentoAtivoId, acesso))
      ? { ...acesso, departamentoAtivoId }
      : acesso;
  }

  /**
   * Só segue se a pessoa pode trabalhar no departamento. Sem acesso, inativo e inexistente dão a mesma
   * recusa, também a quem acessa todos. Nas rotas, use por `@ExigeDepartamento`.
   */
  async exigirDepartamento(departamentoId: string, user: JwtPayload): Promise<void> {
    // Chega antes do `EntradaPipe`, que deixa os ids em minúsculas.
    const id = departamentoId.toLowerCase();
    const alcanca = temNoDepartamento(await this.acesso(user), 'VISUALIZAR', id);
    if (!alcanca || !(await this.dataSource.manager.existsBy(Department, { id, isActive: true }))) {
      throw new ForbiddenException({
        message: 'Você não tem acesso a este departamento',
        details: { recusa: RECUSA_DE_DEPARTAMENTO },
      });
    }
  }

  // Pelo perfil nele, e não por acessar todos. O mapa vem antes: só um id do banco chega à consulta.
  private async trabalhaEm(departamentoId: string, acesso: Acesso): Promise<boolean> {
    return (
      acesso.departamentos.has(departamentoId) &&
      (await this.dataSource.manager.existsBy(Department, { id: departamentoId, isActive: true }))
    );
  }

  /** Os departamentos ativos que a pessoa alcança: os da seleção de departamento. */
  departamentosDe(acesso: Acesso): Promise<Department[]> {
    return this.dataSource.manager.find(Department, {
      where: {
        isActive: true,
        ...(!temEmTodosOsDepartamentos(acesso, 'VISUALIZAR') && { id: In([...acesso.departamentos.keys()]) }),
      },
      order: { nome: 'ASC' },
    });
  }

  /** O que a pessoa pode agora, na empresa e em cada departamento não inativo que alcança. */
  async perfil(usuarioId: string): Promise<Omit<MeResponseDto, keyof JwtPayload | 'modoUso'>> {
    const { manager } = this.dataSource;
    const acesso = await lerAcesso(manager, usuarioId);
    if (!acesso) return { permissoesDaEmpresa: [], departamentos: [], veDepartamentoInativo: false };

    const departamentos = await this.departamentosDe(acesso);
    return {
      permissoesDaEmpresa: PERMISSOES_DA_EMPRESA.filter((codigo) => temNaEmpresa(acesso, codigo)),
      departamentos: departamentos.map(({ id, nome, sigla, icone, cor }) => {
        const perfil = acesso.departamentos.get(id);
        return {
          id,
          nome,
          sigla,
          icone,
          cor,
          perfil: perfil ? { id: perfil.id, nome: perfil.nome } : null,
          permissoes: PERMISSOES_DO_DEPARTAMENTO.filter((codigo) => temNoDepartamento(acesso, codigo, id)),
        };
      }),
      veDepartamentoInativo: [...acesso.departamentosInativos].some((id) => temNoDepartamento(acesso, 'VISUALIZAR', id)),
    };
  }
}
