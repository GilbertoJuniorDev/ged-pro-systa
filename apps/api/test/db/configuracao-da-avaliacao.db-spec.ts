import { Company, ComissaoMembro, User } from '@ged/database';
import type { DataSource } from 'typeorm';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { ConfiguracaoDaAvaliacaoService } from '@/modules/company/avaliacao/configuracao-da-avaliacao.service';
import { createEmptyDatabase, type EmptyDatabase } from './test-database';

const NOVA = {
  comissao: [
    { nome: 'Zélia Souza', cargo: 'Presidente' },
    { nome: 'Ana Lima', cargo: 'Arquivista' },
  ],
  editalObrigatorio: false,
  editalPrazoDias: 45,
};
const PADRAO = { comissao: [], editalObrigatorio: true, editalPrazoDias: 30 };

// Banco próprio: a empresa é uma só por instalação, e aqui ela também falta.
describe('Configuração da Avaliação (Postgres)', () => {
  let banco: EmptyDatabase;
  let dataSource: DataSource;
  let service: ConfiguracaoDaAvaliacaoService;
  let usuarioId: string;
  const log = jest.fn();

  beforeAll(async () => {
    banco = await createEmptyDatabase('avaliacao_config');
    await banco.migrar();
    dataSource = banco.dataSource;
    const ana = await dataSource.manager.save(User, { name: 'Ana', email: 'ana@teste.local', passwordHash: 'x' });
    usuarioId = ana.id;
  });
  afterAll(() => banco?.destroy());

  beforeEach(async () => {
    log.mockClear();
    await dataSource.manager.createQueryBuilder().delete().from(Company).execute();
    service = new ConfiguracaoDaAvaliacaoService(dataSource, { log } as unknown as AuditLogsService);
  });

  const cadastrar = () => dataSource.manager.save(Company, { cnpj: '11222333000181', razaoSocial: 'Empresa S.A.' });

  it('should answer the defaults when the company is not registered', async () => {
    expect(await service.ler()).toEqual(PADRAO);
  });

  it('should ask for the company data first, and write nothing, when it is not registered', async () => {
    await expect(service.gravar(NOVA, usuarioId)).rejects.toMatchObject({
      status: 409,
      message: 'Cadastre primeiro os dados da empresa',
    });

    expect(await dataSource.manager.count(ComissaoMembro)).toBe(0);
    expect(log).not.toHaveBeenCalled();
  });

  it('should answer the defaults of a company that never set it', async () => {
    await cadastrar();

    expect(await service.ler()).toEqual(PADRAO);
  });

  it('should write the settings and the Comissão in the given order, replacing the previous one', async () => {
    const { id } = await cadastrar();

    expect(await service.gravar(NOVA, usuarioId)).toEqual(NOVA);
    expect(await service.ler()).toEqual(NOVA);

    const outra = { ...PADRAO, comissao: [{ nome: 'Bia Reis', cargo: 'Gestora' }] };
    await service.gravar(outra, usuarioId);
    expect(await service.ler()).toEqual(outra);
    expect(log).toHaveBeenLastCalledWith(
      expect.objectContaining({
        usuarioId,
        acao: 'company.avaliacao.updated',
        entidade: 'company',
        entidadeId: id,
        dadosAnteriores: NOVA,
        dadosNovos: outra,
      }),
    );
  });

  it('should keep one of the two Comissões whole when they are written at the same time', async () => {
    await cadastrar();
    const outra = { ...NOVA, comissao: [{ nome: 'Bia Reis', cargo: 'Gestora' }] };

    await Promise.all([service.gravar(NOVA, usuarioId), service.gravar(outra, usuarioId)]);

    expect([NOVA, outra]).toContainEqual(await service.ler());
  });
});
