import { Ato, Avaliacao, Company, Enderecamento, Arquivo, type Document, type Dossie } from '@ged/database';
import type { ItemRef, RegistrarAtoInput, TipoAto } from '@ged/types';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { AtosService, type ConsultaDeItensDoAto } from '@/modules/gestao-documental/atos/atos.service';
import { AvaliacaoService } from '@/modules/gestao-documental/avaliacao/avaliacao.service';
import { NumeracaoRepository } from '@/modules/gestao-documental/numeracao.repository';
import { lerPdf } from '../fakes/texto-do-pdf';
import { AcervoDaGestao, type PessoaDaGestao } from './acervo-da-gestao';

const ORIGEM = { ipCliente: '10.0.0.1', userAgent: 'teste' };
const HOJE = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const ANO = HOJE.slice(0, 4);

describe('Transferência e Recolhimento em lote (Postgres)', () => {
  let acervo: AcervoDaGestao;
  let service: AtosService;
  let avaliacao: AvaliacaoService;
  const log = jest.fn();

  beforeAll(async () => {
    acervo = await AcervoDaGestao.criar('atos');
    const auditoria = { log } as unknown as AuditLogsService;
    service = new AtosService(acervo.itens, new NumeracaoRepository(), acervo.contaAtual, auditoria, acervo.dataSource);
    avaliacao = new AvaliacaoService(acervo.itens, acervo.documents, auditoria, acervo.dataSource);
  });
  afterAll(() => acervo?.destruir());
  beforeEach(async () => {
    log.mockClear();
    await acervo.limpar();
  });

  const ref = (tipo: ItemRef['tipo']) => ({ id }: { readonly id: string }): ItemRef => ({ tipo, id });
  const doDossie = ref('DOSSIE') as (dossie: Dossie) => ItemRef;
  const doDocumento = ref('DOCUMENTO') as (documento: Document) => ItemRef;
  const registrar = (tipo: TipoAto, itens: readonly ItemRef[], extra: Partial<RegistrarAtoInput> = {}, quem: PessoaDaGestao = 'gestora') =>
    service.registrar({ tipo, departamentoId: acervo.fin, itens, ...extra }, acervo.token(quem), ORIGEM);
  const transferir = (itens: readonly ItemRef[], extra?: Partial<RegistrarAtoInput>, quem?: PessoaDaGestao) =>
    registrar('TRANSFERENCIA', itens, extra, quem);
  const itens = async (tipo: TipoAto, extra: Partial<ConsultaDeItensDoAto> = {}) =>
    (await service.listarItens({ tipo, departamentoId: acervo.fin, ...extra }, acervo.token('gestora'))).data;
  const paraGuarda = (refs: readonly ItemRef[]) =>
    avaliacao.avaliar({ itens: refs, decisao: 'PERMANENTE', justificativa: 'Valor histórico' }, acervo.token('gestora'), ORIGEM);
  const atos = () => acervo.dataSource.manager.count(Ato);
  const pdf = async (id: string, quem: PessoaDaGestao = 'gestora') => {
    const { nome, conteudo } = await service.pdf(id, acervo.token(quem));
    const { texto } = lerPdf(conteudo);
    return { nome, texto: texto.replace(/\s+/g, ' ') };
  };

  describe('o que pode ser transferido', () => {
    it('should list everything in the Fase Corrente, with the end of its deadline or what is missing', async () => {
      await acervo.corrente('A apto');
      await acervo.corrente('B futuro', { dataDocumento: '2099-05-20' });
      await acervo.corrente('C sem Classe', { classeId: null, temporalidadeId: null });
      await acervo.corrente('D sem Temporalidade', { temporalidadeId: null });
      await acervo.dossie('E aberto', [{ fase: 'CORRENTE', temporalidadeId: acervo.projetos.temporalidade.id }], { classeId: acervo.projetos.classe.id });
      await acervo.documento('F já na Intermediária');

      expect((await itens('TRANSFERENCIA')).map(({ nome, regra, pendencia }) => [nome, regra?.cumpridoEm ?? null, pendencia])).toEqual([
        ['A apto', '2011-01-15', null],
        ['B futuro', '2100-05-20', null],
        ['C sem Classe', null, 'SEM_CLASSE'],
        ['D sem Temporalidade', null, 'SEM_TEMPORALIDADE'],
        ['E aberto', null, 'CONTAGEM_NAO_INICIADA'],
      ]);
      expect((await itens('TRANSFERENCIA', { aptos: true })).map(({ nome }) => nome)).toEqual(['A apto']);
      expect((await itens('TRANSFERENCIA', { classeId: acervo.projetos.classe.id })).map(({ nome }) => nome)).toEqual(['E aberto']);
    });
  });

  describe('transferir', () => {
    it('should transfer a Dossiê and an avulso together, number the Guia and audit it and each Documento', async () => {
      const ata = await acervo.corrente('Ata');
      const pasta = await acervo.dossie('Pasta', [{ fase: 'CORRENTE' }, { fase: 'CORRENTE' }, { fase: 'INTERMEDIARIA', faseDesde: '2020-02-02' }]);

      const ato = await transferir([doDocumento(ata), doDossie(pasta)], { novaLocalizacao: 'Depósito 2' });

      expect(ato).toEqual({
        id: expect.any(String), tipo: 'TRANSFERENCIA', numero: `01/${ANO}`, itens: 2, documentos: 3,
        registradoPorNome: 'Pessoa gestora', registradoEm: expect.any(String),
      });
      const [primeira, segunda, jaEstava] = pasta.documentos;
      for (const documento of [ata, primeira, segunda]) {
        expect(await acervo.gravado(documento?.id ?? '')).toMatchObject({ fase: 'INTERMEDIARIA', faseDesde: HOJE });
      }
      expect(await acervo.gravado(jaEstava?.id ?? '')).toMatchObject({ faseDesde: '2020-02-02' });

      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({
          acao: 'REGISTRAR_GUIA_TRANSFERENCIA', entidade: 'Ato', entidadeId: ato.id,
          dadosNovos: expect.objectContaining({ numero: `01/${ANO}`, itens: 2, novaLocalizacao: 'Depósito 2' }), ...ORIGEM,
        }),
      );
      const porDocumento = log.mock.calls.map(([r]) => r).filter(({ acao }) => acao === 'TRANSFERIR_DOCUMENTO');
      expect(porDocumento.map(({ entidadeId }) => entidadeId).sort()).toEqual([ata.id, primeira?.id, segunda?.id].sort());
      expect(porDocumento[0]).toMatchObject({
        nivelAcesso: 'RESTRITO',
        dadosAnteriores: { fase: 'CORRENTE', faseDesde: '2010-01-15' },
        dadosNovos: { fase: 'INTERMEDIARIA', faseDesde: HOJE, ato: `01/${ANO}` },
      });
    });

    it('should ask for a justificativa when an item has not met its deadline, or has not begun to count', async () => {
      const cedo = await acervo.corrente('Cedo', { dataDocumento: '2099-01-01' });
      const aberto = await acervo.dossie('Aberto', [{ fase: 'CORRENTE', temporalidadeId: acervo.projetos.temporalidade.id }], { classeId: acervo.projetos.classe.id });

      for (const item of [doDocumento(cedo), doDossie(aberto)]) {
        await expect(transferir([item], { justificativa: '  ' })).rejects.toMatchObject({
          status: 400, response: { details: { itens: [expect.objectContaining(item)] } },
        });
      }
      expect(await acervo.gravado(cedo.id)).toMatchObject({ fase: 'CORRENTE' });

      await transferir([doDocumento(cedo), doDossie(aberto)], { justificativa: 'Mudança de prédio' });
      expect(await acervo.gravado(cedo.id)).toMatchObject({ fase: 'INTERMEDIARIA' });
    });

    it.each([
      ['sem Classe', { classeId: null, temporalidadeId: null }, 409, /sem Classe/],
      ['sem Temporalidade', { temporalidadeId: null }, 409, /sem Temporalidade/],
      ['fora da Fase Corrente', { fase: 'INTERMEDIARIA' as const }, 409, /Fase Corrente/],
      ['na Lixeira', { excluidoEm: new Date(), motivoExclusao: 'x' }, 404, /não foi encontrado/],
      ['que a pessoa não vê', { nivelAcesso: 'SIGILOSO' as const }, 404, /não foi encontrado/],
    ])('should write nothing when one of the items is %s, even with a justificativa', async (_caso, dados, status, message) => {
      const boa = await acervo.corrente('Boa');
      const ruim = await acervo.corrente('Ruim', dados);

      await expect(transferir([doDocumento(boa), doDocumento(ruim)], { justificativa: 'x' })).rejects.toMatchObject({
        status, message: expect.stringMatching(message),
      });

      expect(await acervo.gravado(boa.id)).toMatchObject({ fase: 'CORRENTE' });
      expect(await atos()).toBe(0);
      expect(log).not.toHaveBeenCalled();
    });

    it('should refuse an item of another departamento, one from inside a Dossiê and who has no permission', async () => {
      const doRh = await acervo.corrente('Do RH', { departamentoId: acervo.rh, nivelAcesso: 'PUBLICO' });
      const pasta = await acervo.dossie('Pasta', [{ fase: 'CORRENTE' }]);
      const [peca] = pasta.documentos;
      const nota = await acervo.corrente('Nota');

      await expect(transferir([doDocumento(doRh)])).rejects.toMatchObject({ status: 409 });
      await expect(transferir([{ tipo: 'DOCUMENTO', id: peca?.id ?? '' }])).rejects.toMatchObject({ status: 409, message: expect.stringContaining('inteiro') });
      await expect(transferir([doDocumento(nota)], {}, 'leitora')).rejects.toMatchObject({ status: 403 });
    });

    it('should give a different number to each of many atos registered at the same time, without gaps', async () => {
      const documentos = await Promise.all(Array.from({ length: 6 }, (_, i) => acervo.corrente(`Nota ${i}`)));

      const registrados = await Promise.all(documentos.map((documento) => transferir([doDocumento(documento)])));

      expect(registrados.map(({ numero }) => numero).sort()).toEqual([1, 2, 3, 4, 5, 6].map((n) => `0${n}/${ANO}`));
    });

    it('should register the same item once when two people transfer it at the same time', async () => {
      const nota = await acervo.corrente('Nota');

      const respostas = await Promise.allSettled([transferir([doDocumento(nota)]), transferir([doDocumento(nota)], {}, 'aprovador')]);

      expect(respostas.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(await atos()).toBe(1);
      const outra = await acervo.corrente('Outra');
      expect((await transferir([doDocumento(outra)])).numero).toBe(`02/${ANO}`);
    });
  });

  describe('recolher', () => {
    it('should list and collect only what was avaliado for guarda permanente, with its own numbering', async () => {
      const contrato = await acervo.documento('Contrato');
      const pasta = await acervo.dossie('Pasta', [{}, {}]);
      const semDecisao = await acervo.documento('Sem decisão');
      await transferir([doDocumento(await acervo.corrente('Outra'))]);
      await paraGuarda([doDocumento(contrato), doDossie(pasta)]);

      expect((await itens('RECOLHIMENTO')).map(({ nome }) => nome)).toEqual(['Contrato', 'Pasta']);
      await expect(registrar('RECOLHIMENTO', [doDocumento(contrato), doDocumento(semDecisao)])).rejects.toMatchObject({
        status: 409, message: expect.stringContaining('não foi avaliado'),
      });

      const termo = await registrar('RECOLHIMENTO', [doDocumento(contrato), doDossie(pasta)]);

      expect(termo).toMatchObject({ tipo: 'RECOLHIMENTO', numero: `01/${ANO}`, documentos: 3 });
      expect(await acervo.gravado(contrato.id)).toMatchObject({ fase: 'PERMANENTE', faseDesde: HOJE });
      expect(await itens('RECOLHIMENTO')).toEqual([]);
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ acao: 'RECOLHER_DOCUMENTO', entidadeId: contrato.id }));
    });

    it('should refuse a decision that is no longer in force', async () => {
      const contrato = await acervo.documento('Contrato');
      await paraGuarda([doDocumento(contrato)]);
      await acervo.dataSource.manager.update(Avaliacao, { itemId: contrato.id }, { substituidaEm: new Date() });

      await expect(registrar('RECOLHIMENTO', [doDocumento(contrato)])).rejects.toMatchObject({ status: 409 });
    });
  });

  describe('a rota de um Documento só', () => {
    const user = () => acervo.token('gestora');

    it('should ask for the justificativa before the deadline of the Fase Corrente only', async () => {
      const apto = await acervo.corrente('Apto');
      const cedo = await acervo.corrente('Cedo', { dataDocumento: '2099-01-01' });

      await acervo.documents.transferir(apto.id, user());
      await expect(acervo.documents.transferir(cedo.id, user())).rejects.toMatchObject({ status: 400 });
      const { document } = await acervo.documents.transferir(cedo.id, user(), 'Mudança de prédio');
      expect(document.fase).toBe('INTERMEDIARIA');
    });

    it('should collect only an avulso avaliado for guarda permanente, whatever its Temporalidade says', async () => {
      const permanente = { classeId: acervo.contratos.classe.id, temporalidadeId: acervo.contratos.temporalidade.id };
      const contrato = await acervo.documento('Contrato', permanente);
      const pasta = await acervo.dossie('Pasta', [{ temporalidadeId: permanente.temporalidadeId }]);
      await paraGuarda([doDossie(pasta)]);

      await expect(acervo.documents.recolher(contrato.id, user())).rejects.toMatchObject({ status: 409 });
      await expect(acervo.documents.recolher(pasta.documentos[0]?.id ?? '', user())).rejects.toMatchObject({
        status: 409, message: expect.stringContaining('Dossiê inteiro'),
      });

      await avaliacao.avaliar({ itens: [doDocumento(contrato)], decisao: 'ELIMINAR' }, user(), ORIGEM).catch(() => undefined);
      await expect(acervo.documents.recolher(contrato.id, user())).rejects.toMatchObject({ status: 409 });
      await paraGuarda([doDocumento(contrato)]);
      expect((await acervo.documents.recolher(contrato.id, user())).document.fase).toBe('PERMANENTE');
    });
  });

  describe('a Guia e o Termo', () => {
    it('should come out of the copy kept in the ato, even if the Acervo changes later', async () => {
      const { manager } = acervo.dataSource;
      await manager.save(Company, { cnpj: '11222333000181', razaoSocial: 'Fundação São João' });
      const nota = await acervo.corrente('Notificação de cobrança', { dataDocumento: '2099-05-20' });
      const pasta = await acervo.dossie('Ações de 2010', [{ fase: 'CORRENTE', nome: 'Petição inicial' }]);
      const ato = await transferir([doDocumento(nota), doDossie(pasta)], { justificativa: 'Mudança de prédio', novaLocalizacao: 'Depósito 2' });

      await manager.query('DELETE FROM documents');
      await manager.query('DELETE FROM dossies');
      await manager.query(`UPDATE company SET razao_social = 'Outra'`);

      const { nome, texto } = await pdf(ato.id);
      expect(nome).toBe(`guia-de-transferencia-01-${ANO}.pdf`);
      for (const trecho of [
        `Guia de Transferência nº 01/${ANO}`, 'Fundação São João · CNPJ 11.222.333/0001-81', 'Financeiro', 'Pessoa gestora',
        'Mudança de prédio', 'Depósito 2', 'Notificação de cobrança', '010 Notas fiscais (Temporalidade v3)', '20/05/2099',
        '20/05/2100 (antes do prazo)', 'Dossiê: Ações de 2010', 'Petição inicial', '© 2026 Systa Marketing e Tecnologia',
      ]) {
        expect(texto).toContain(trecho);
      }
    });

    it('should name and count only what each person can see', async () => {
      const segredo = await acervo.corrente('Segredo avulso', { nivelAcesso: 'SIGILOSO' });
      const pasta = await acervo.dossie('Pasta', [{ fase: 'CORRENTE' }, { fase: 'CORRENTE', nome: 'Segredo na pasta', nivelAcesso: 'SIGILOSO' }]);
      const ato = await transferir([doDocumento(segredo), doDossie(pasta)], {}, 'comSigilosos');
      const contagem = async (quem: PessoaDaGestao) =>
        (await service.listar({ tipo: 'TRANSFERENCIA', departamentoId: acervo.fin }, acervo.token(quem))).data.map(({ itens, documentos }) => ({ itens, documentos }));

      expect(await contagem('comSigilosos')).toEqual([{ itens: 2, documentos: 3 }]);
      expect((await pdf(ato.id, 'comSigilosos')).texto).toContain('Segredo na pasta');

      for (const apagados of [false, true]) {
        if (apagados) await acervo.dataSource.query('DELETE FROM documents');
        expect(await contagem('gestora')).toEqual([{ itens: 2, documentos: 1 }]);
        const { texto } = await pdf(ato.id, 'gestora');
        expect(texto).not.toContain('Segredo');
        expect(texto).toContain('Documento de acesso restrito');
      }
      // Quem vê tudo lê a mesma ressalva: a falta dela não diz nada a quem não vê.
      for (const quem of ['gestora', 'comSigilosos'] as const) {
        expect((await pdf(ato.id, quem)).texto).toContain('só identifica e conta os itens que quem o emitiu pode acessar');
      }
    });

    it('should not name, after it is gone, a Documento that became Sigiloso after the ato', async () => {
      const nota = await acervo.corrente('Virou segredo');
      const ato = await transferir([doDocumento(nota)]);
      expect((await pdf(ato.id, 'gestora')).texto).toContain('Virou segredo');

      await acervo.dataSource.query(`UPDATE documents SET nivel_acesso = 'SIGILOSO' WHERE id = $1`, [nota.id]);
      for (const apagado of [false, true]) {
        if (apagado) await acervo.dataSource.query('DELETE FROM documents WHERE id = $1', [nota.id]);
        expect((await pdf(ato.id, 'gestora')).texto).not.toContain('Virou segredo');
        expect((await pdf(ato.id, 'comSigilosos')).texto).toContain('Virou segredo');
      }
    });

    it('should page the atos of the departamento, the newest first, by tipo', async () => {
      for (const nome of ['1', '2', '3']) await transferir([doDocumento(await acervo.corrente(nome))]);
      const pagina = { tipo: 'TRANSFERENCIA', departamentoId: acervo.fin, limit: 2 } as const;

      const primeira = await service.listar(pagina, acervo.token('gestora'));
      expect(primeira).toMatchObject({ total: 3, page: 1, limit: 2 });
      expect(primeira.data.map(({ numero }) => numero)).toEqual([`03/${ANO}`, `02/${ANO}`]);
      expect((await service.listar({ ...pagina, page: 2 }, acervo.token('gestora'))).data.map(({ numero }) => numero)).toEqual([`01/${ANO}`]);
      expect((await service.listar({ ...pagina, tipo: 'RECOLHIMENTO' }, acervo.token('gestora'))).total).toBe(0);
    });

    it('should refuse the PDF to who cannot see the departamento with 404, and without the permission with 403', async () => {
      const { id } = await transferir([doDocumento(await acervo.corrente('Nota'))]);

      await expect(pdf(id, 'deFora')).rejects.toMatchObject({ status: 404 });
      await expect(pdf(id, 'leitora')).rejects.toMatchObject({ status: 403 });
      await expect(pdf('00000000-0000-4000-8000-000000000404')).rejects.toMatchObject({ status: 404 });
    });

    it('should say where an item is: the Endereçamento of its Arquivo or, after a ato, the new place', async () => {
      const { manager } = acervo.dataSource;
      const no = async (nivel: 'PREDIO' | 'SALA' | 'CAIXA', nome: string, paiId: string | null) =>
        (await manager.save(Enderecamento, { nivel, nome, nomeNormalizado: nome.toLowerCase(), paiId })).id;
      const caixa = await no('CAIXA', 'Caixa 7', await no('SALA', 'Sala 2', await no('PREDIO', 'Sede', null)));
      const arquivo = await manager.save(Arquivo, {
        codigo: 'FIN-2010-1', ano: 2010, sequencia: 1, nome: 'Arquivo', dataAbertura: '2010-01-01', departamentoId: acervo.fin, enderecamentoId: caixa,
      });
      const pasta = await acervo.dossie('Pasta', [{ fase: 'CORRENTE' }], { arquivoId: arquivo.id });
      const local = async () => (await itens('TRANSFERENCIA')).map(({ localizacao }) => localizacao);

      expect(await local()).toEqual(['Sede / Sala 2 / Caixa 7']);
      const ato = await transferir([doDossie(pasta)], { novaLocalizacao: 'Depósito 2' });
      expect((await pdf(ato.id)).texto).toContain('Sede / Sala 2 / Caixa 7');
      await manager.query(`UPDATE documents SET fase = 'CORRENTE'`);
      expect(await local()).toEqual(['Depósito 2']);
      await manager.query('DELETE FROM documents');
      await manager.query('DELETE FROM dossies');
      await manager.query('DELETE FROM arquivos');
      await manager.query('DELETE FROM enderecamentos');
    });
  });
});
