import { Avaliacao, Company, Document, Dossie, EnvioParaAvaliacao, ListagemDocumento, ListagemEliminacao, ListagemItem } from '@ged/database';
import type { ExecutarListagemInput, ItemRef, ListagemDto } from '@ged/types';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { ConfiguracaoDaAvaliacaoService } from '@/modules/company/avaliacao/configuracao-da-avaliacao.service';
import { AvaliacaoService } from '@/modules/gestao-documental/avaliacao/avaliacao.service';
import { ConteudosEliminadosService } from '@/modules/gestao-documental/eliminacao/conteudos-eliminados.service';
import { EliminacaoService } from '@/modules/gestao-documental/eliminacao/eliminacao.service';
import { ExecutarListagemUseCase } from '@/modules/gestao-documental/eliminacao/executar-listagem.use-case';
import { ItensDaGestaoRepository } from '@/modules/gestao-documental/itens/itens-da-gestao.repository';
import { NumeracaoRepository } from '@/modules/gestao-documental/numeracao.repository';
import type { IStorageService } from '@/modules/storage/interfaces/storage.interface';
import { lerPdf } from '../fakes/texto-do-pdf';
import { AcervoDaGestao, type PessoaDaGestao } from './acervo-da-gestao';

const ORIGEM = { ipCliente: '10.0.0.1', userAgent: 'teste' };
const ANO = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 4);

describe('Eliminação: executar a Listagem (Postgres)', () => {
  let acervo: AcervoDaGestao;
  let eliminacao: EliminacaoService;
  let avaliacao: AvaliacaoService;
  let conteudos: ConteudosEliminadosService;
  let execucao: ExecutarListagemUseCase;
  let desligada: ExecutarListagemUseCase;
  const log = jest.fn();
  const apagarDoStorage = jest.fn<Promise<void>, [string]>();

  beforeAll(async () => {
    acervo = await AcervoDaGestao.criar('executar_listagem');
    const { dataSource } = acervo;
    const auditoria = { log } as unknown as AuditLogsService;
    eliminacao = new EliminacaoService(
      acervo.itens, new NumeracaoRepository(), new ConfiguracaoDaAvaliacaoService(dataSource, auditoria),
      acervo.contaAtual, auditoria, dataSource,
    );
    avaliacao = new AvaliacaoService(acervo.itens, acervo.documents, auditoria, dataSource);
    conteudos = new ConteudosEliminadosService(dataSource, { delete: apagarDoStorage } as unknown as IStorageService);
    const comDisponivel = (disponivel: boolean) =>
      new ExecutarListagemUseCase(disponivel, new ItensDaGestaoRepository(dataSource), eliminacao, conteudos, auditoria);
    execucao = comDisponivel(true);
    desligada = comDisponivel(false);
  });
  afterAll(() => acervo?.destruir());
  beforeEach(async () => {
    await conteudos.apagarPendentes();
    apagarDoStorage.mockReset().mockResolvedValue();
    log.mockClear();
    await acervo.limpar();
    // Sem Edital, para que cada teste diga só o que lhe importa.
    await acervo.dataSource.manager.save(Company, { cnpj: '11222333000181', razaoSocial: 'Fundação São João', editalObrigatorio: false });
  });

  const doDossie = ({ id }: Dossie): ItemRef => ({ tipo: 'DOSSIE', id });
  const doDocumento = ({ id }: Document): ItemRef => ({ tipo: 'DOCUMENTO', id });
  const montar = async (itens: readonly ItemRef[], quem: PessoaDaGestao = 'gestora'): Promise<ListagemDto> => {
    await avaliacao.avaliar({ itens, decisao: 'ELIMINAR' }, acervo.token('comSigilosos'), ORIGEM);
    return eliminacao.montar({ departamentoId: acervo.fin, itens }, acervo.token(quem), ORIGEM);
  };
  const aprovar = (id: string, quem: PessoaDaGestao = 'aprovador') => eliminacao.aprovar(id, acervo.token(quem), ORIGEM);
  const aprovada = async (itens: readonly ItemRef[], quem: PessoaDaGestao = 'gestora'): Promise<ListagemDto> => {
    const { id } = await montar(itens, quem);
    return aprovar(id, 'comSigilosos');
  };
  const executar = (
    { id, numero }: ListagemDto,
    quem: PessoaDaGestao = 'aprovador',
    input: Partial<ExecutarListagemInput> = {},
    caso: ExecutarListagemUseCase = execucao,
  ) => caso.executar(id, { confirmacao: numero, descartes: [], ...input }, acervo.token(quem), ORIGEM);
  const nota = () => acervo.documento('Nota');
  const { objectContaining, stringContaining } = expect;

  /** Uma mudança que os gatilhos impedem: prova que a execução não depende só deles. */
  const porForaDaTrava = (sql: string, parametros: unknown[]) =>
    acervo.dataSource.transaction(async (manager) => {
      await manager.query('SET LOCAL session_replication_role = replica');
      await manager.query(sql, parametros);
    });
  /** Nada saiu do Acervo nem do Storage, e a Listagem segue como estava. */
  const nadaFoiEliminado = async ({ id, status }: ListagemDto, documentos: readonly string[]) => {
    await conteudos.apagarPendentes();
    expect(await acervo.dataSource.manager.count(Document, { where: documentos.map((d) => ({ id: d })) })).toBe(documentos.length);
    expect(await acervo.dataSource.manager.findOneBy(ListagemEliminacao, { id })).toMatchObject({ status, executadaEm: null });
    expect(await acervo.dataSource.manager.countBy(ListagemItem, { listagemId: id, emAndamento: false })).toBe(0);
    expect(apagarDoStorage).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalledWith(objectContaining({ acao: 'EXECUTAR_LISTAGEM' }));
  };

  it('should delete the items and their Conteúdos, keep the copy and touch nothing outside the Listagem', async () => {
    const { manager } = acervo.dataSource;
    const ata = await nota();
    const pasta = await acervo.dossie('Pasta', [{}, { origem: 'DIGITALIZADO', nome: 'Recibo' }]);
    const naLixeira = await acervo.documento('Na Lixeira', { dossieId: pasta.id, excluidoEm: new Date(), motivoExclusao: 'x' });
    const fora = await acervo.dossie('Fora', [{}]);
    const avulsoDeFora = await acervo.documento('Fora também');
    await manager.insert(EnvioParaAvaliacao, { documentId: ata.id, motivo: 'x', enviadoPorNome: 'Ana', enviadoEm: new Date() });
    await acervo.liberar(ata.id, 'deFora');
    const linhas = () =>
      manager.query('SELECT * FROM documents WHERE id = ANY($1) ORDER BY id', [[avulsoDeFora.id, ...fora.documentos.map(({ id }) => id)]]);
    const deFora = await linhas();
    const listagem = await aprovada([doDossie(pasta), doDocumento(ata)]);
    log.mockClear();

    const executada = await executar(listagem, 'aprovador', { descartes: [{ ...doDossie(pasta), metodo: 'Fragmentação' }] });
    await conteudos.apagarPendentes();

    expect(executada).toMatchObject({
      status: 'EXECUTADA', executadaPorNome: 'Pessoa aprovador', executadaEm: expect.any(String), documentos: 3, acoes: [],
      itens: [{ nome: 'Pasta', documentos: 2, metodoDescarte: 'Fragmentação' }, { nome: 'Nota', metodoDescarte: null }],
    });
    for (const { id } of [ata, ...pasta.documentos]) expect(await acervo.gravado(id)).toBeNull();
    expect(await manager.findOneBy(Dossie, { id: pasta.id })).toBeNull();
    expect(await linhas()).toEqual(deFora);
    expect(await manager.findOneBy(Dossie, { id: fora.id })).toMatchObject({ nome: 'Fora' });
    expect(await acervo.gravado(naLixeira.id)).toMatchObject({ dossieId: null, nome: 'Na Lixeira', excluidoEm: expect.any(Date) });

    const apagados = [ata, ...pasta.documentos];
    expect(apagarDoStorage.mock.calls.flat().sort()).toEqual(apagados.map(({ arquivoChave }) => arquivoChave).sort());
    expect(await manager.findOneBy(ListagemDocumento, { documentId: ata.id })).toMatchObject({
      nome: 'Nota', eliminadoEm: expect.any(Date), conteudoApagadoEm: expect.any(Date), falhasNoStorage: 0,
    });

    const { numero, id } = listagem;
    expect(log).toHaveBeenCalledWith(objectContaining({ acao: 'EXECUTAR_LISTAGEM', entidadeId: id, dadosNovos: objectContaining({ numero, itens: 2 }), ...ORIGEM }));
    expect(log).toHaveBeenCalledWith(objectContaining({ acao: 'ELIMINAR_DOSSIE', entidadeId: pasta.id, dadosNovos: { listagem: numero, metodoDescarte: 'Fragmentação' } }));
    expect(log).toHaveBeenCalledWith(objectContaining({
      acao: 'ELIMINAR_DOCUMENTO', entidade: 'Document', entidadeId: ata.id, nivelAcesso: 'RESTRITO', dadosNovos: { listagem: numero, metodoDescarte: null },
    }));
    expect(log.mock.calls.filter(([r]) => r.acao === 'ELIMINAR_DOCUMENTO')).toHaveLength(3);
  });

  it('should refuse everything while the execution is not available', async () => {
    const documento = await nota();
    const listagem = await aprovada([doDocumento(documento)]);

    await expect(executar(listagem, 'aprovador', {}, desligada)).rejects.toMatchObject({ status: 409, message: stringContaining('ainda não está disponível') });
    await nadaFoiEliminado(listagem, [documento.id]);
  });

  describe('quem executa', () => {
    it.each(['gestora', 'systa'] as const)('should never be who assembled it, whatever they can do (%s)', async (quem) => {
      const documento = await nota();
      const listagem = await aprovada([doDocumento(documento)], quem);

      await expect(aprovar(listagem.id, quem)).rejects.toMatchObject({ status: 403 });
      await expect(executar(listagem, quem)).rejects.toMatchObject({ status: 403, message: stringContaining('Quem montou') });
      expect(await eliminacao.detalhe(listagem.id, acervo.token(quem))).toMatchObject({ montadaPorVoce: true, acoes: ['CANCELAR'] });
      await nadaFoiEliminado(listagem, [documento.id]);
    });

    it('should have the permission in the departamento', async () => {
      const documento = await nota();
      const listagem = await aprovada([doDocumento(documento)]);

      await expect(executar(listagem, 'soMonta')).rejects.toMatchObject({ status: 403 });
      await expect(executar(listagem, 'deFora')).rejects.toMatchObject({ status: 404 });
      await nadaFoiEliminado(listagem, [documento.id]);
    });

    it('should see every Documento of it, and the refusal says nothing about them', async () => {
      const pasta = await acervo.dossie('Pasta', [{}, { nivelAcesso: 'SIGILOSO', nome: 'Segredo' }]);
      for (const { id } of pasta.documentos) await acervo.liberar(id, 'gestora');
      const listagem = await aprovada([doDossie(pasta)]);
      const ids = pasta.documentos.map(({ id }) => id);

      for (const quem of ['aprovador', 'systa'] as const) {
        await expect(executar(listagem, quem)).rejects.toMatchObject({
          status: 403, message: 'A Listagem guarda itens a que você não tem acesso. Outra pessoa, com acesso a todos, precisa fazer isto',
        });
      }
      await nadaFoiEliminado(listagem, ids);
    });

    it('should type the number of this Listagem and give the método of what is in paper', async () => {
      const documento = await acervo.documento('Recibo', { origem: 'DIGITALIZADO' });
      const listagem = await aprovada([doDocumento(documento)]);
      const metodo = { ...doDocumento(documento), metodo: 'Reciclagem' };

      for (const confirmacao of ['', '1', `02/${ANO}`]) {
        await expect(executar(listagem, 'aprovador', { confirmacao, descartes: [metodo] })).rejects.toMatchObject({ status: 400 });
      }
      await expect(executar(listagem)).rejects.toMatchObject({ status: 400, message: stringContaining('O Documento “Recibo” tem itens em papel') });
      const deOutro = { tipo: 'DOSSIE' as const, id: documento.id, metodo: 'x' };
      await expect(executar(listagem, 'aprovador', { descartes: [metodo, deOutro] })).rejects.toMatchObject({ status: 400 });
      await nadaFoiEliminado(listagem, [documento.id]);

      expect((await executar(listagem, 'aprovador', { descartes: [metodo] })).itens).toMatchObject([{ metodoDescarte: 'Reciclagem' }]);
    });
  });

  describe('a situação da Listagem', () => {
    it('should be approved, and neither refused nor cancelled', async () => {
      const documento = await nota();
      const listagem = await montar([doDocumento(documento)]);
      await expect(executar(listagem)).rejects.toMatchObject({ status: 409 });
      await nadaFoiEliminado(listagem, [documento.id]);

      await eliminacao.cancelar(listagem.id, acervo.token('gestora'), ORIGEM);
      await expect(executar(listagem)).rejects.toMatchObject({ status: 409, message: stringContaining('foi cancelada') });
      expect(await acervo.gravado(documento.id)).not.toBeNull();
    });

    it('should have its Edital published when the empresa demands it, also when it began to demand after the approval', async () => {
      const { manager } = acervo.dataSource;
      const documento = await nota();
      const listagem = await aprovada([doDocumento(documento)]);
      await manager.query('UPDATE company SET edital_obrigatorio = true');

      await expect(executar(listagem)).rejects.toMatchObject({ status: 409, message: stringContaining('Publique o edital') });
      await manager.query('DELETE FROM company');
      await expect(executar(listagem)).rejects.toMatchObject({ status: 409, message: stringContaining('Publique o edital') });
      await nadaFoiEliminado(listagem, [documento.id]);
    });

    it('should open only on the day after the last of the Edital, by the calendar of Brazil', async () => {
      const { manager } = acervo.dataSource;
      await manager.query('UPDATE company SET edital_obrigatorio = true');
      const documento = await nota();
      const { id } = await aprovada([doDocumento(documento)]);
      const listagem = await eliminacao.publicarEdital(id, acervo.token('gestora'), ORIGEM);
      await expect(executar(listagem)).rejects.toMatchObject({ status: 409 });
      await manager.update(ListagemEliminacao, id, { editalAte: '2030-03-31' });
      const as = async (instante: string, fazer: () => Promise<unknown>) => {
        // Só o relógio: o banco e as conexões seguem no tempo de verdade.
        jest.useFakeTimers({
          now: new Date(instante),
          doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
        });
        try {
          await fazer();
        } finally {
          jest.useRealTimers();
        }
      };

      // 31/03 às 23:59 em São Paulo já é 1º de abril em UTC.
      for (const instante of ['2030-03-31T12:00:00Z', '2030-04-01T00:00:00Z', '2030-04-01T02:59:59Z']) {
        await as(instante, async () => {
          await expect(executar(listagem)).rejects.toMatchObject({ status: 409, message: stringContaining('vai até 31/03/2030, inclusive') });
          expect((await eliminacao.detalhe(id, acervo.token('aprovador'))).acoes).toEqual(['CANCELAR']);
        });
      }
      await nadaFoiEliminado(listagem, [documento.id]);

      await as('2030-04-01T03:00:00Z', async () => {
        expect((await eliminacao.detalhe(id, acervo.token('aprovador'))).acoes).toEqual(['EXECUTAR', 'CANCELAR']);
        expect((await executar(listagem)).status).toBe('EXECUTADA');
      });
      expect(await acervo.gravado(documento.id)).toBeNull();
    });
  });

  describe('o que mudou entre a aprovação e a execução', () => {
    const documento = (sql: string) => (d: Document) => porForaDaTrava(`UPDATE documents SET ${sql} WHERE id = $1`, [d.id]);
    const decisao = (dados: Partial<Avaliacao>) => async ({ id }: Document) => {
      const { manager } = acervo.dataSource;
      await manager.update(Avaliacao, { itemId: id }, { substituidaEm: new Date() });
      await manager.insert(Avaliacao, { itemTipo: 'DOCUMENTO', itemId: id, documentos: [id], decididoPorNome: 'Ana', decididoEm: new Date(), ...dados });
    };

    it.each([
      ['was recolhido', documento(`fase = 'PERMANENTE'`)],
      ['went back to the Fase Corrente', documento(`fase = 'CORRENTE'`)],
      ['is no longer due', documento('fase_desde = CURRENT_DATE')],
      ['has another name', documento(`nome = 'Outro'`)],
      ['has another date', documento(`data_documento = '2010-02-01'`)],
      ['has another Conteúdo', documento(`arquivo_chave = 'outra'`)],
      ['is in the Lixeira', documento(`excluido_em = now(), motivo_exclusao = 'x'`)],
      ['is gone', (d: Document) => porForaDaTrava('DELETE FROM documents WHERE id = $1', [d.id])],
      ['is for guarda permanente', (d: Document) => porForaDaTrava('UPDATE documents SET temporalidade_id = $2 WHERE id = $1', [d.id, acervo.contratos.temporalidade.id])],
      ['is of another departamento', (d: Document) => porForaDaTrava(`UPDATE documents SET departamento_id = $2, nivel_acesso = 'PUBLICO' WHERE id = $1`, [d.id, acervo.rh])],
      ['was prorrogado', decisao({ decisao: 'PRORROGAR', prorrogadoAte: '2999-01-01' })],
      ['was avaliado for guarda permanente', decisao({ decisao: 'PERMANENTE' })],
      ['was avaliado again, with the same decision', decisao({ decisao: 'ELIMINAR' })],
    ])('should eliminate nothing, and name the item, when it %s', async (_caso, mudar) => {
      const boa = await acervo.documento('Boa');
      const mudou = await acervo.documento('A que mudou');
      const listagem = await aprovada([doDocumento(boa), doDocumento(mudou)]);
      await mudar(mudou);
      const restam = [boa.id, ...((await acervo.gravado(mudou.id)) ? [mudou.id] : [])];

      const recusa: unknown = await executar(listagem).catch((erro: unknown) => erro);

      expect(recusa).toMatchObject({
        status: 409,
        message: 'Nada foi eliminado. Mudou depois que a Listagem foi montada: O Documento “A que mudou”. Cancele a Listagem e avalie de novo',
        response: { details: { itens: [objectContaining(doDocumento(mudou))] } },
      });
      await nadaFoiEliminado(listagem, restam);
    });

    it('should eliminate nothing when a Documento entered or left a Dossiê, without naming the one the person cannot see', async () => {
      for (const mudar of [
        (pasta: Dossie) =>
          porForaDaTrava(
            `INSERT INTO documents (nome, dossie_id, departamento_id, nivel_acesso, fase, fase_desde, data_documento, temporalidade_id,
               numero_protocolo, arquivo_nome, arquivo_chave, arquivo_mime_type, arquivo_tamanho)
             VALUES ('Segredo', $1, $2, 'SIGILOSO', 'INTERMEDIARIA', '2012-01-01', '2010-01-01', $3, '2093/000001', 'a', 'b', 'c', 1)`,
            [pasta.id, acervo.fin, acervo.notas.temporalidade.id],
          ),
        (pasta: Dossie) => porForaDaTrava(`DELETE FROM documents WHERE dossie_id = $1 AND nome = 'Pasta, peça 2'`, [pasta.id]),
      ]) {
        const pasta = await acervo.dossie('Pasta', [{}, {}]);
        const listagem = await aprovada([doDossie(pasta)]);
        await mudar(pasta);

        const recusa: unknown = await executar(listagem).catch((erro: unknown) => erro);

        expect(recusa).toMatchObject({ status: 409, message: stringContaining('O Dossiê “Pasta”') });
        expect(JSON.stringify(recusa)).not.toContain('Segredo');
        await nadaFoiEliminado(listagem, [pasta.documentos[0]?.id ?? '']);
      }
    });

    it('should undo everything when the database refuses a part of it', async () => {
      const pasta = await acervo.dossie('Pasta', [{}]);
      const listagem = await aprovada([doDossie(pasta)]);
      const { dataSource } = acervo;
      await dataSource.query(`CREATE FUNCTION falha_de_teste() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha'; END $$`);
      await dataSource.query('CREATE TRIGGER falha_de_teste BEFORE DELETE ON dossies FOR EACH ROW EXECUTE FUNCTION falha_de_teste()');
      try {
        await expect(executar(listagem)).rejects.toThrow('falha');
      } finally {
        await dataSource.query('DROP FUNCTION falha_de_teste() CASCADE');
      }
      await nadaFoiEliminado(listagem, pasta.documentos.map(({ id }) => id));
      expect((await executar(listagem)).status).toBe('EXECUTADA');
    });
  });

  it('should execute once when two people execute at the same time, or one cancels meanwhile', async () => {
    const primeira = await aprovada([doDocumento(await nota())]);
    const respostas = await Promise.allSettled([executar(primeira), executar(primeira, 'comSigilosos')]);
    await conteudos.apagarPendentes();
    expect(respostas.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(respostas.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { status: 409, message: stringContaining('já foi executada') } });
    expect(apagarDoStorage).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.filter(([r]) => r.acao === 'EXECUTAR_LISTAGEM')).toHaveLength(1);

    const documento = await nota();
    const segunda = await aprovada([doDocumento(documento)]);
    const [executou] = await Promise.allSettled([executar(segunda), eliminacao.cancelar(segunda.id, acervo.token('gestora'), ORIGEM)]);
    const { status } = await eliminacao.detalhe(segunda.id, acervo.token('gestora'));
    expect(status).toBe(executou.status === 'fulfilled' ? 'EXECUTADA' : 'CANCELADA');
    expect((await acervo.gravado(documento.id)) === null).toBe(executou.status === 'fulfilled');
  });

  describe('o Conteúdo no Storage', () => {
    const pendente = (documentId: string) => acervo.dataSource.manager.findOneByOrFail(ListagemDocumento, { documentId });

    it('should note the one that the Storage did not delete, go on with the others and try it again later', async () => {
      const [ruim, boa] = [await nota(), await nota()];
      apagarDoStorage.mockImplementation((chave) => (chave === ruim.arquivoChave ? Promise.reject(new Error('sem resposta')) : Promise.resolve()));

      expect((await executar(await aprovada([doDocumento(ruim), doDocumento(boa)]))).status).toBe('EXECUTADA');
      await conteudos.apagarPendentes();

      expect(await acervo.gravado(ruim.id)).toBeNull();
      const { falhasNoStorage, ...anotado } = await pendente(ruim.id);
      expect(anotado).toMatchObject({ conteudoApagadoEm: null, ultimaFalha: 'sem resposta', arquivoChave: ruim.arquivoChave });
      expect(falhasNoStorage).toBeGreaterThan(0);
      expect(await pendente(boa.id)).toMatchObject({ conteudoApagadoEm: expect.any(Date), falhasNoStorage: 0 });

      apagarDoStorage.mockReset().mockResolvedValue();
      await conteudos.apagarPendentes();
      expect(apagarDoStorage.mock.calls).toEqual([[ruim.arquivoChave]]);
      expect(await pendente(ruim.id)).toMatchObject({ conteudoApagadoEm: expect.any(Date) });

      await conteudos.apagarPendentes();
      expect(apagarDoStorage).toHaveBeenCalledTimes(1);
    });

    it('should stop insisting in the same pass when the Storage is down, and lose none', async () => {
      const documentos = await Promise.all(Array.from({ length: 8 }, nota));
      apagarDoStorage.mockRejectedValue(new Error('fora do ar'));
      await executar(await aprovada(documentos.map(doDocumento)));
      await conteudos.apagarPendentes();
      apagarDoStorage.mockClear();
      await conteudos.apagarPendentes();
      expect(apagarDoStorage).toHaveBeenCalledTimes(5);

      apagarDoStorage.mockReset().mockResolvedValue();
      await conteudos.apagarPendentes();

      expect(apagarDoStorage.mock.calls.flat().sort()).toEqual(documentos.map(({ arquivoChave }) => arquivoChave).sort());
    });

    it('should never delete the Conteúdo of what is only listed, refused or cancelled', async () => {
      const documento = await nota();
      const { id } = await aprovada([doDocumento(documento)]);
      await conteudos.apagarPendentes();
      await eliminacao.cancelar(id, acervo.token('gestora'), ORIGEM);
      await conteudos.apagarPendentes();

      expect(apagarDoStorage).not.toHaveBeenCalled();
    });
  });

  it('should prove the ato with a Termo that is still whole after the Acervo no longer has the items', async () => {
    const { manager } = acervo.dataSource;
    const { id: companyId } = await manager.findOneByOrFail(Company, {});
    await manager.query(`INSERT INTO comissao_membros (company_id, ordem, nome, cargo) VALUES ($1, 0, 'João Araújo', 'Arquivista'), ($1, 1, 'Conceição Muñoz', 'Contadora')`, [companyId]);
    const pasta = await acervo.dossie('Ações de 2010', [{ nome: 'Petição inicial', origem: 'DIGITALIZADO' }]);
    const segredo = await acervo.documento('Segredo', { nivelAcesso: 'SIGILOSO' });
    await acervo.liberar(segredo.id, 'gestora');
    const listagem = await aprovada([doDossie(pasta), doDocumento(segredo)]);
    await executar(listagem, 'comSigilosos', { descartes: [{ ...doDossie(pasta), metodo: 'Fragmentação' }] });
    const termo = async (quem: PessoaDaGestao) => {
      const { nome, conteudo } = await eliminacao.pdf(listagem.id, 'termo', acervo.token(quem));
      return { nome, texto: lerPdf(conteudo).texto.replace(/\s+/g, ' ') };
    };

    const { nome, texto } = await termo('comSigilosos');

    expect(nome).toBe(`termo-de-eliminacao-01-${ANO}.pdf`);
    for (const trecho of [
      `Termo de Eliminação nº 01/${ANO}`, 'Fundação São João', 'Pessoa comSigilosos', 'Dossiê: Ações de 2010', 'Petição inicial', 'Segredo',
      'Descarte: Fragmentação', 'até 90 dias', 'João Araújo', 'Conceição Muñoz', 'Contadora', '© 2026 Systa Marketing e Tecnologia',
    ]) {
      expect(texto).toContain(trecho);
    }
    // Sem o Documento, não há mais a liberação dele: vale o Nível que tinha.
    for (const quem of ['gestora', 'aprovador'] as const) expect((await termo(quem)).texto).not.toContain('Segredo');
  });
});
