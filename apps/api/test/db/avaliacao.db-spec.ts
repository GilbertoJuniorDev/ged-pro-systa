import { Avaliacao, type Document, EnvioParaAvaliacao, Temporalidade, type Dossie } from '@ged/database';
import type { AbaAvaliacao, AvaliarInput, ItemRef } from '@ged/types';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AvaliacaoService } from '@/modules/gestao-documental/avaliacao/avaliacao.service';
import { AcervoDaGestao, type PessoaDaGestao } from './acervo-da-gestao';

const ORIGEM = { ipCliente: '10.0.0.1', userAgent: 'teste' };
const FUTURO = '2099-12-31';

describe('Avaliação (Postgres)', () => {
  let acervo: AcervoDaGestao;
  let service: AvaliacaoService;
  const log = jest.fn();

  beforeAll(async () => {
    acervo = await AcervoDaGestao.criar('avaliacao');
    service = new AvaliacaoService(acervo.itens, acervo.documents, { log } as unknown as AuditLogsService, acervo.dataSource);
  });
  afterAll(() => acervo?.destruir());
  beforeEach(async () => {
    log.mockClear();
    await acervo.limpar();
  });

  const doDossie = ({ id }: Dossie): ItemRef => ({ tipo: 'DOSSIE', id });
  const doDocumento = ({ id }: Document): ItemRef => ({ tipo: 'DOCUMENTO', id });
  const aba = (qual: AbaAvaliacao, quem: PessoaDaGestao = 'gestora', pagina = {}) =>
    service.listar({ departamentoId: acervo.fin, aba: qual, ...pagina }, acervo.token(quem));
  const nomes = async (qual: AbaAvaliacao, quem?: PessoaDaGestao) => (await aba(qual, quem)).data.map(({ nome }) => nome);
  const avaliar = (input: AvaliarInput, quem: PessoaDaGestao = 'gestora') => service.avaliar(input, acervo.token(quem), ORIGEM);
  const emVigor = (id: string) =>
    acervo.dataSource.manager.find(Avaliacao, { where: { itemId: id }, order: { decididoEm: 'ASC' } });

  describe('as abas', () => {
    it('should list what met every deadline by the expected Destinação, with the rule applied', async () => {
      const nota = await acervo.documento('Nota antiga');
      await acervo.documento('Contrato antigo', {
        classeId: acervo.contratos.classe.id, temporalidadeId: acervo.contratos.temporalidade.id,
      });

      const { data, total } = await aba('ELIMINACAO');

      expect(total).toBe(1);
      expect(data).toEqual([
        {
          tipo: 'DOCUMENTO',
          id: nota.id,
          nome: 'Nota antiga',
          numeroProtocolo: nota.numeroProtocolo,
          documentos: 1,
          regra: {
            classeCodigo: '010', classeNome: 'Notas fiscais', temporalidadeVersao: 3,
            inicioContagem: '2012-03-10', cumpridoEm: '2013-03-10', destinacaoPrevista: 'ELIMINACAO',
          },
          pendencia: null,
          avaliacao: null,
          localizacao: null,
          impedimento: null,
        },
      ]);
      expect(await nomes('RECOLHIMENTO')).toEqual(['Contrato antigo']);
    });

    it('should leave out what has not met a deadline, is in the Lixeira or in another departamento', async () => {
      await acervo.corrente('Na Corrente');
      await acervo.documento('Recém-transferido', { faseDesde: new Date().toISOString().slice(0, 10) });
      await acervo.documento('Recolhido', { fase: 'PERMANENTE' });
      await acervo.documento('Na Lixeira', { excluidoEm: new Date(), motivoExclusao: 'x' });
      await acervo.documento('Sem Temporalidade', { temporalidadeId: null });
      await acervo.documento('Do RH', { departamentoId: acervo.rh });
      await acervo.dossie('Um ainda na Corrente', [{}, { fase: 'CORRENTE' }]);
      await acervo.dossie('Vazio', []);
      await acervo.dossie('Só com a Lixeira', [{ excluidoEm: new Date(), motivoExclusao: 'x' }]);

      expect(await nomes('ELIMINACAO')).toEqual([]);
      expect(await nomes('RECOLHIMENTO')).toEqual([]);
    });

    it('should take a Dossiê to Eliminação only if every Documento goes there, and show the last deadline met', async () => {
      await acervo.dossie('Todos', [{ faseDesde: '2012-01-01' }, { faseDesde: '2015-06-30' }, { excluidoEm: new Date(), motivoExclusao: 'x' }]);
      await acervo.dossie('Um é para guardar', [{}, { temporalidadeId: acervo.contratos.temporalidade.id }]);
      await acervo.dossie('Um já recolhido', [{}, { fase: 'PERMANENTE' }]);

      const { data } = await aba('ELIMINACAO');
      expect(data).toEqual([
        expect.objectContaining({
          tipo: 'DOSSIE', nome: 'Todos', documentos: 2, numeroProtocolo: null,
          regra: expect.objectContaining({ inicioContagem: '2015-06-30', cumpridoEm: '2016-06-30' }),
        }),
      ]);
      expect((await nomes('RECOLHIMENTO')).sort()).toEqual(['Um já recolhido', 'Um é para guardar']);
    });

    it('should show a Dossiê with Documentos the person cannot see, count only the others and hide an avulso', async () => {
      await acervo.dossie('Misto', [{}, { nivelAcesso: 'SIGILOSO' }]);
      await acervo.documento('Avulso sigiloso', { nivelAcesso: 'SIGILOSO' });

      expect((await aba('ELIMINACAO')).data).toEqual([
        expect.objectContaining({ nome: 'Misto', documentos: 1, impedimento: 'GUARDA_ITENS_SEM_ACESSO' }),
      ]);
      expect((await aba('ELIMINACAO', 'comSigilosos')).data).toEqual([
        expect.objectContaining({ nome: 'Avulso sigiloso', impedimento: null }),
        expect.objectContaining({ nome: 'Misto', documentos: 2, impedimento: null }),
      ]);
    });

    it('should page in a stable order and still count past the last page', async () => {
      for (const nome of ['C', 'A', 'B']) await acervo.documento(nome);

      expect((await aba('ELIMINACAO', 'gestora', { page: 2, limit: 2 })).data.map(({ nome }) => nome)).toEqual(['C']);
      expect(await aba('ELIMINACAO', 'gestora', { page: 9, limit: 2 })).toMatchObject({ data: [], total: 3, page: 9, limit: 2 });
    });

    it('should agree with the rule that decides, for every kind of deadline', async () => {
      const { manager } = acervo.dataSource;
      const { id: emMeses } = await manager.save(Temporalidade, {
        classeId: acervo.notas.classe.id, versao: 4, prazoCorrente: 1, prazoIntermediario: 1, unidade: 'MESES',
        eventoInicio: 'DATA_DOCUMENTO', destinacao: 'ELIMINACAO', vigenteDesde: '2009-01-01',
      } as unknown as Partial<Temporalidade>);
      const dia = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
      const casos = [0, 27, 28, 29, 30, 31, 32, 33].map((dias) => ({ faseDesde: dia(dias), temporalidadeId: emMeses }));
      const documentos = await Promise.all(casos.map((caso, i) => acervo.documento(`Caso ${i}`, caso)));

      const listados = new Set((await aba('ELIMINACAO')).data.map(({ id }) => id));

      for (const documento of documentos) {
        const aceita = await avaliar({ itens: [doDocumento(documento)], decisao: 'ELIMINAR' }).then(() => true, () => false);
        expect([documento.nome, aceita]).toEqual([documento.nome, listados.has(documento.id)]);
      }
      await manager.query('TRUNCATE avaliacoes, documents CASCADE');
      await manager.delete(Temporalidade, emMeses);
    });

    it.each(['leitora', 'soMonta', 'deFora'] as const)('should refuse the list to %s', async (quem) => {
      await expect(aba('ELIMINACAO', quem)).rejects.toMatchObject({ status: 403 });
    });
  });

  describe('a decisão vale para os Documentos que o Dossiê tinha', () => {
    it.each(['ELIMINAR', 'PRORROGAR'] as const)('should ask again, after %s, once another Documento enters', async (decisao) => {
      const pasta = await acervo.dossie('Pasta', [{}, {}]);
      await avaliar({ itens: [doDossie(pasta)], decisao, ...(decisao === 'PRORROGAR' && { justificativa: 'x', prorrogadoAte: FUTURO }) });
      const nova = await acervo.documento('Nova', { dossieId: pasta.id });

      expect((await aba('ELIMINACAO')).data).toEqual([expect.objectContaining({ nome: 'Pasta', avaliacao: null })]);

      await avaliar({ itens: [doDossie(pasta)], decisao: 'ELIMINAR' });
      const [primeira, segunda] = await emVigor(pasta.id);
      expect(primeira?.substituidaEm).toEqual(expect.any(Date));
      expect([segunda?.substituidaEm, segunda?.documentos.length, segunda?.documentos.includes(nova.id)]).toEqual([null, 3, true]);
    });

    it('should keep the decision when a Documento leaves the Dossiê', async () => {
      const pasta = await acervo.dossie('Pasta', [{}, {}]);
      await avaliar({ itens: [doDossie(pasta)], decisao: 'ELIMINAR' });
      await acervo.dataSource.query('DELETE FROM documents WHERE id = $1', [pasta.documentos[0]?.id]);

      expect((await aba('ELIMINACAO')).data).toEqual([
        expect.objectContaining({ nome: 'Pasta', avaliacao: expect.objectContaining({ decisao: 'ELIMINAR' }) }),
      ]);
    });
  });

  describe('decidir', () => {
    it('should register the expected decision of a lote, audited item by item', async () => {
      const nota = await acervo.documento('Nota');
      const dossie = await acervo.dossie('Notas de 2010', [{}, {}]);

      await avaliar({ itens: [doDocumento(nota), doDossie(dossie)], decisao: 'ELIMINAR' });

      for (const { avaliacao } of (await aba('ELIMINACAO')).data) {
        expect(avaliacao).toMatchObject({ decisao: 'ELIMINAR', justificativa: null, prorrogadoAte: null, decididoPorNome: 'Pessoa gestora' });
      }
      const comum = { usuarioId: acervo.id('gestora'), dadosAnteriores: null, ...ORIGEM };
      expect(log.mock.calls.map(([registro]) => registro)).toEqual([
        expect.objectContaining({ ...comum, acao: 'AVALIAR_DOCUMENTO', entidade: 'Document', entidadeId: nota.id, nivelAcesso: 'RESTRITO' }),
        expect.objectContaining({ ...comum, acao: 'AVALIAR_DOSSIE', entidade: 'Dossie', entidadeId: dossie.id }),
      ]);
    });

    it('should let the decision change, and keep the previous one in the history', async () => {
      const nota = await acervo.documento('Nota');
      await avaliar({ itens: [doDocumento(nota)], decisao: 'ELIMINAR' });
      await avaliar({ itens: [doDocumento(nota)], decisao: 'PERMANENTE', justificativa: 'Valor histórico' });

      expect(await emVigor(nota.id)).toEqual([
        expect.objectContaining({ decisao: 'ELIMINAR', substituidaEm: expect.any(Date) }),
        expect.objectContaining({ decisao: 'PERMANENTE', substituidaEm: null }),
      ]);
      expect(await nomes('ELIMINACAO')).toEqual([]);
      expect(await nomes('RECOLHIMENTO')).toEqual(['Nota']);
      expect(log).toHaveBeenLastCalledWith(
        expect.objectContaining({
          dadosAnteriores: expect.objectContaining({ decisao: 'ELIMINAR' }),
          dadosNovos: { decisao: 'PERMANENTE', justificativa: 'Valor histórico', prorrogadoAte: null },
        }),
      );
    });

    it('should ask for a justificativa when the decision is not the expected one, or postpones', async () => {
      const nota = await acervo.documento('Nota');
      const itens = [doDocumento(nota)];

      for (const justificativa of [undefined, '   ']) {
        await expect(avaliar({ itens, decisao: 'PERMANENTE', justificativa })).rejects.toMatchObject({ status: 400 });
        await expect(avaliar({ itens, decisao: 'PRORROGAR', prorrogadoAte: FUTURO, justificativa })).rejects.toMatchObject({ status: 400 });
      }
      expect(await emVigor(nota.id)).toEqual([]);
    });

    it('should postpone only to a future date, hide the item until it, and bring it back on the day', async () => {
      const nota = await acervo.documento('Nota');
      const itens = [doDocumento(nota)];
      const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
      for (const prorrogadoAte of [undefined, hoje, '2001-01-01']) {
        await expect(avaliar({ itens, decisao: 'PRORROGAR', justificativa: 'Em ação', prorrogadoAte })).rejects.toMatchObject({ status: 400 });
      }

      await avaliar({ itens, decisao: 'PRORROGAR', justificativa: 'Em ação', prorrogadoAte: FUTURO });
      expect(await nomes('ELIMINACAO')).toEqual([]);

      await acervo.dataSource.manager.update(Avaliacao, { itemId: nota.id }, { prorrogadoAte: hoje });
      expect(await nomes('ELIMINACAO')).toEqual(['Nota']);
    });

    it('should refuse to eliminate what is expected to be kept, even with a justificativa', async () => {
      const dossie = await acervo.dossie('Um é para guardar', [{}, { temporalidadeId: acervo.contratos.temporalidade.id }]);

      await expect(avaliar({ itens: [doDossie(dossie)], decisao: 'ELIMINAR', justificativa: 'Espaço' })).rejects.toMatchObject({
        status: 409, message: expect.stringContaining('guarda permanente'),
      });
    });

    it('should refuse to eliminate a Dossiê with hidden Documentos without saying which or how many, and accept the other decisions', async () => {
      const dossie = await acervo.dossie('Misto', [{}, { nivelAcesso: 'SIGILOSO', nome: 'Segredo' }, { nivelAcesso: 'SIGILOSO' }]);
      const itens = [doDossie(dossie)];

      for (const quem of ['gestora', 'systa'] as const) {
        await expect(avaliar({ itens, decisao: 'ELIMINAR' }, quem)).rejects.toMatchObject({
          status: 403,
          message: 'O Dossiê “Misto” guarda itens a que você não tem acesso, e você não pode decidir eliminá-lo',
        });
      }
      await avaliar({ itens, decisao: 'PERMANENTE', justificativa: 'Valor histórico' });
      await avaliar({ itens, decisao: 'ELIMINAR' }, 'comSigilosos');
    });

    it('should write nothing when one item of the lote is refused, and say which', async () => {
      const boa = await acervo.documento('Boa');
      const cedo = await acervo.corrente('Cedo');

      await expect(avaliar({ itens: [doDocumento(boa), doDocumento(cedo)], decisao: 'ELIMINAR' })).rejects.toMatchObject({
        status: 409,
        response: { details: { itens: [{ tipo: 'DOCUMENTO', id: cedo.id, motivo: expect.stringContaining('Cedo') }] } },
      });
      expect(await emVigor(boa.id)).toEqual([]);
      expect(log).not.toHaveBeenCalled();
    });

    it('should not tell what is hidden from what does not exist', async () => {
      const segredo = await acervo.documento('Segredo', { nivelAcesso: 'SIGILOSO' });
      const recusas = await Promise.all(
        [segredo.id, '00000000-0000-4000-8000-000000000404'].map((id) =>
          avaliar({ itens: [{ tipo: 'DOCUMENTO', id }], decisao: 'ELIMINAR' }).catch((erro) => [erro.status, erro.message]),
        ),
      );

      expect(recusas[0]).toEqual([404, expect.any(String)]);
      expect(recusas[1]).toEqual(recusas[0]);
    });

    it('should refuse who only reads, and a departamento that became inactive', async () => {
      const nota = await acervo.documento('Nota');
      const input = { itens: [doDocumento(nota)], decisao: 'ELIMINAR' } as const;
      await expect(avaliar(input, 'leitora')).rejects.toMatchObject({ status: 403 });

      await acervo.dataSource.query('UPDATE departments SET is_active = false WHERE id = $1', [acervo.fin]);
      await expect(avaliar(input)).rejects.toMatchObject({ status: 403 });
      await acervo.dataSource.query('UPDATE departments SET is_active = true WHERE id = $1', [acervo.fin]);
    });

    it('should keep one decision in force when two people decide at the same time', async () => {
      const nota = await acervo.documento('Nota');
      const itens = [doDocumento(nota)];

      await Promise.all([
        avaliar({ itens, decisao: 'ELIMINAR' }),
        avaliar({ itens, decisao: 'PERMANENTE', justificativa: 'Valor histórico' }, 'aprovador'),
      ]);

      const decisoes = await emVigor(nota.id);
      expect(decisoes).toHaveLength(2);
      expect(decisoes.filter(({ substituidaEm }) => substituidaEm === null)).toHaveLength(1);
    });
  });

  describe('enviados pelo Acervo', () => {
    const enviar = (documento: Document, quem: PessoaDaGestao = 'gestora') =>
      service.enviar({ documentId: documento.id, motivo: 'Certidão vencida' }, acervo.token(quem), ORIGEM);

    it('should bring a Documento with an expired Validade to its own aba, and only there', async () => {
      const certidao = await acervo.corrente('Certidão', { validade: '2020-01-01', dataDocumento: '2099-01-10' });

      await enviar(certidao);

      expect((await aba('ENVIADOS')).data).toEqual([
        expect.objectContaining({
          nome: 'Certidão',
          envio: { motivo: 'Certidão vencida', enviadoPorNome: 'Pessoa gestora', enviadoEm: expect.any(String) },
          // Um ano de Corrente e um de Intermediária: não acaba antes disso.
          regra: expect.objectContaining({ inicioContagem: '2099-01-10', cumpridoEm: '2101-01-10' }),
        }),
      ]);
      expect(await nomes('ELIMINACAO')).toEqual([]);
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ENVIAR_PARA_AVALIACAO', entidadeId: certidao.id, nivelAcesso: 'RESTRITO' }));
    });

    it('should never bring the Eliminação forward: the deadline still decides', async () => {
      const certidao = await acervo.corrente('Certidão', { validade: '2020-01-01' });
      await enviar(certidao);

      await expect(avaliar({ itens: [doDocumento(certidao)], decisao: 'ELIMINAR' })).rejects.toMatchObject({ status: 409 });
      // O prazo dela já teria acabado, mas nunca foi transferida: a tela não oferece a decisão.
      expect((await aba('ENVIADOS')).data).toEqual([expect.objectContaining({ nome: 'Certidão', impedimento: 'PRAZO_NAO_CUMPRIDO' })]);
    });

    it('should refuse one that is still valid, has no Validade, was recolhido or was already sent', async () => {
      const recusados = [
        await acervo.documento('Válido', { validade: '2099-01-01' }),
        await acervo.documento('Sem Validade'),
        await acervo.documento('Recolhido', { validade: '2020-01-01', fase: 'PERMANENTE' }),
      ];
      for (const documento of recusados) await expect(enviar(documento)).rejects.toMatchObject({ status: 409 });

      const vencido = await acervo.documento('Vencido', { validade: '2020-01-01' });
      const envios = await Promise.allSettled([enviar(vencido), enviar(vencido, 'aprovador')]);
      expect(envios.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
      await expect(enviar(vencido)).rejects.toMatchObject({ status: 409, message: 'O documento já foi enviado para avaliação' });
    });

    it('should refuse who cannot see the Documento with 404, and who only reads with 403', async () => {
      const vencido = await acervo.documento('Vencido', { validade: '2020-01-01' });
      await expect(enviar(vencido, 'leitora')).rejects.toMatchObject({ status: 403 });
      await expect(enviar(vencido, 'deFora')).rejects.toMatchObject({ status: 404 });
    });

    it('should keep the Documento as it is, and allow sending it again', async () => {
      const vencido = await acervo.documento('Vencido', { validade: '2020-01-01' });
      await enviar(vencido);
      const antes = await acervo.gravado(vencido.id);

      await service.manter(vencido.id, acervo.token('gestora'), ORIGEM);

      expect(await nomes('ENVIADOS')).toEqual([]);
      expect(await acervo.gravado(vencido.id)).toEqual(antes);
      expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ acao: 'MANTER_NA_AVALIACAO', entidadeId: vencido.id }));
      await expect(service.manter(vencido.id, acervo.token('gestora'), ORIGEM)).rejects.toMatchObject({ status: 404 });
      await enviar(vencido);
    });

    it('should leave the aba once decided', async () => {
      const vencido = await acervo.documento('Vencido', { validade: '2020-01-01' });
      await enviar(vencido);

      await avaliar({ itens: [doDocumento(vencido)], decisao: 'ELIMINAR' });

      expect(await nomes('ENVIADOS')).toEqual([]);
      expect(await acervo.dataSource.manager.findOneByOrFail(EnvioParaAvaliacao, { documentId: vencido.id })).toMatchObject({
        resolvidoPor: acervo.id('gestora'), resolvidoEm: expect.any(Date),
      });
    });

    it('should show one from inside a Dossiê, but decide the Dossiê as a whole', async () => {
      const dossie = await acervo.dossie('Pasta', [{ validade: '2020-01-01' }]);
      const [peca] = dossie.documentos;
      if (!peca) throw new Error('sem peça');
      await enviar(peca);

      expect((await aba('ENVIADOS')).data).toEqual([expect.objectContaining({ nome: 'Pasta, peça 1', impedimento: 'DENTRO_DE_DOSSIE' })]);
      await expect(avaliar({ itens: [doDocumento(peca)], decisao: 'ELIMINAR' })).rejects.toMatchObject({
        status: 409, message: expect.stringContaining('avaliado inteiro'),
      });
    });
  });
});
