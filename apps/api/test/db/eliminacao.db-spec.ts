import {
  Arquivo, ComissaoMembro, Company, type Dossie, ListagemDocumento, ListagemEliminacao, ListagemItem, User, type Document,
} from '@ged/database';
import type { ItemRef, ListagemDto } from '@ged/types';
import type { AuditLogsService } from '@/modules/audit-logs/audit-logs.service';
import { comoExcecaoHttp } from '@/common/filters/erro-do-pedido';
import { ConfiguracaoDaAvaliacaoService } from '@/modules/company/avaliacao/configuracao-da-avaliacao.service';
import { AvaliacaoService } from '@/modules/gestao-documental/avaliacao/avaliacao.service';
import { EliminacaoService } from '@/modules/gestao-documental/eliminacao/eliminacao.service';
import type { PecaDaListagem } from '@/modules/gestao-documental/eliminacao/pdf-da-listagem';
import { NumeracaoRepository } from '@/modules/gestao-documental/numeracao.repository';
import { lerPdf } from '../fakes/texto-do-pdf';
import { AcervoDaGestao, type PessoaDaGestao } from './acervo-da-gestao';

const ORIGEM = { ipCliente: '10.0.0.1', userAgent: 'teste' };
const diaEm = (dias: number) =>
  new Date(Date.now() + dias * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const ANO = diaEm(0).slice(0, 4);

describe('Eliminação: montar, decidir e publicar o Edital (Postgres)', () => {
  let acervo: AcervoDaGestao;
  let service: EliminacaoService;
  let avaliacao: AvaliacaoService;
  const log = jest.fn();

  beforeAll(async () => {
    acervo = await AcervoDaGestao.criar('eliminacao');
    const auditoria = { log } as unknown as AuditLogsService;
    service = new EliminacaoService(
      acervo.itens, new NumeracaoRepository(), new ConfiguracaoDaAvaliacaoService(acervo.dataSource, auditoria),
      acervo.contaAtual, auditoria, acervo.dataSource,
    );
    avaliacao = new AvaliacaoService(acervo.itens, acervo.documents, auditoria, acervo.dataSource);
  });
  afterAll(() => acervo?.destruir());
  beforeEach(async () => {
    log.mockClear();
    await acervo.limpar();
  });

  const doDossie = ({ id }: Dossie): ItemRef => ({ tipo: 'DOSSIE', id });
  const doDocumento = ({ id }: Document): ItemRef => ({ tipo: 'DOCUMENTO', id });
  const avaliar = (itens: readonly ItemRef[], quem: PessoaDaGestao = 'comSigilosos') =>
    avaliacao.avaliar({ itens, decisao: 'ELIMINAR' }, acervo.token(quem), ORIGEM);
  const montar = (itens: readonly ItemRef[], quem: PessoaDaGestao = 'gestora') =>
    service.montar({ departamentoId: acervo.fin, itens }, acervo.token(quem), ORIGEM);
  const nota = async (nome = 'Nota', dados = {}): Promise<Document> => {
    const documento = await acervo.documento(nome, dados);
    await avaliar([doDocumento(documento)]);
    return documento;
  };
  const montada = async (quem: PessoaDaGestao = 'gestora'): Promise<ListagemDto> => montar([doDocumento(await nota())], quem);
  const aprovar = (id: string, quem: PessoaDaGestao = 'aprovador') => service.aprovar(id, acervo.token(quem), ORIGEM);
  const recusar = (id: string, quem: PessoaDaGestao = 'aprovador') => service.recusar(id, { motivo: 'Falta conferir' }, acervo.token(quem), ORIGEM);
  const publicar = (id: string, quem: PessoaDaGestao = 'gestora') => service.publicarEdital(id, acervo.token(quem), ORIGEM);
  const cancelar = (id: string, quem: PessoaDaGestao = 'gestora') => service.cancelar(id, acervo.token(quem), ORIGEM);
  const ver = (id: string, quem: PessoaDaGestao) => service.detalhe(id, acervo.token(quem));
  const empresa = (dados: Partial<Company> = {}) =>
    acervo.dataSource.manager.save(Company, { cnpj: '11222333000181', razaoSocial: 'Fundação São João', ...dados });
  const podemEntrar = async (quem: PessoaDaGestao = 'gestora') =>
    (await service.listarItens({ departamentoId: acervo.fin }, acervo.token(quem))).data.map(({ nome, impedimento }) => [nome, impedimento]);
  const texto = async (id: string, peca: PecaDaListagem, quem: PessoaDaGestao = 'gestora') => {
    const { nome, conteudo } = await service.pdf(id, peca, acervo.token(quem));
    return { nome, texto: lerPdf(conteudo).texto.replace(/\s+/g, ' ') };
  };
  const listagens = () => acervo.dataSource.manager.count(ListagemEliminacao);

  describe('o que pode entrar', () => {
    it('should list only what was avaliado to eliminate and is in no other Listagem, saying what the person cannot include', async () => {
      await acervo.documento('Sem decisão');
      const listada = await nota('Já listada');
      await montar([doDocumento(listada)]);
      await nota('Livre');
      const pasta = await acervo.dossie('Pasta', [{}, { nivelAcesso: 'SIGILOSO' }]);
      await avaliar([doDossie(pasta)]);

      expect(await podemEntrar()).toEqual([['Livre', null], ['Pasta', 'GUARDA_ITENS_SEM_ACESSO']]);
      expect(await podemEntrar('comSigilosos')).toEqual([['Livre', null], ['Pasta', null]]);
      await expect(podemEntrar('soAprova')).rejects.toMatchObject({ status: 403 });
    });
  });

  describe('montar', () => {
    it('should number the Listagem and keep a copy of the items and of their Documentos', async () => {
      const { manager } = acervo.dataSource;
      const arquivo = await manager.save(Arquivo, {
        codigo: 'FIN-2010-1', ano: 2010, sequencia: 1, nome: 'A', dataAbertura: '2010-01-01', departamentoId: acervo.fin, suporte: 'FISICO',
      });
      const ata = await nota('Ata');
      const digitalizada = await nota('Digitalizada', { origem: 'DIGITALIZADO' });
      const pasta = await acervo.dossie('Pasta', [{ dataDocumento: '2009-05-01' }, { dataDocumento: '2010-06-30' }], { arquivoId: arquivo.id });
      await avaliar([doDossie(pasta)]);
      log.mockClear();

      const listagem = await montar([doDossie(pasta), doDocumento(ata), doDocumento(digitalizada)]);

      const classe = '010 Notas fiscais';
      expect(listagem).toMatchObject({
        numero: `01/${ANO}`, status: 'MONTADA', documentos: 4, montadaPorNome: 'Pessoa gestora', montadaPorVoce: true,
        decididaPorNome: null, editalAte: null, executadaEm: null, acoes: ['CANCELAR'],
        itens: [
          { ...doDossie(pasta), nome: 'Pasta', classe, dataInicial: '2009-05-01', dataFinal: '2010-06-30', documentos: 2, temSuporteFisico: true, metodoDescarte: null },
          { ...doDocumento(ata), nome: 'Ata', classe, dataInicial: '2010-01-15', dataFinal: '2010-01-15', documentos: 1, temSuporteFisico: false, metodoDescarte: null },
          { ...doDocumento(digitalizada), nome: 'Digitalizada', temSuporteFisico: true },
        ],
      });
      expect(await manager.findOneBy(ListagemDocumento, { documentId: ata.id })).toMatchObject({
        nome: 'Ata', numeroProtocolo: ata.numeroProtocolo, nivelAcesso: 'RESTRITO', temporalidadeId: acervo.notas.temporalidade.id,
        arquivoChave: ata.arquivoChave, eliminadoEm: null,
      });
      expect(await manager.findOneBy(ListagemItem, { itemId: ata.id })).toMatchObject({
        temporalidadeVersao: 3, inicioContagem: '2012-03-10', cumpridoEm: '2013-03-10',
      });
      expect(log.mock.calls).toEqual([[expect.objectContaining({
        acao: 'MONTAR_LISTAGEM', entidade: 'ListagemEliminacao', entidadeId: listagem.id,
        dadosNovos: { numero: `01/${ANO}`, departamentoId: acervo.fin, itens: 3 }, ...ORIGEM,
      })]]);
    });

    it('should copy more Documentos than a single insert would take', async () => {
      const pasta = await acervo.dossie('Grande', [{}]);
      await acervo.dataSource.query(
        `INSERT INTO documents (nome, dossie_id, departamento_id, fase, fase_desde, data_documento, temporalidade_id, numero_protocolo,
           arquivo_nome, arquivo_chave, arquivo_mime_type, arquivo_tamanho)
         SELECT 'Peça', dossie_id, departamento_id, fase, fase_desde, data_documento, temporalidade_id, '2094/' || lpad(n::text, 6, '0'),
           'a.pdf', 'grande-' || n, 'application/pdf', 1 FROM documents, generate_series(1, 7500) n WHERE dossie_id = $1`,
        [pasta.id],
      );
      await avaliar([doDossie(pasta)]);

      expect((await montar([doDossie(pasta)])).documentos).toBe(7501);
    }, 60_000);

    it.each([
      ['not avaliado', async () => acervo.documento('Ruim'), /não foi avaliado para eliminação/],
      ['prorrogado', async () => {
        const d = await acervo.documento('Ruim');
        await avaliacao.avaliar({ itens: [doDocumento(d)], decisao: 'PRORROGAR', justificativa: 'x', prorrogadoAte: '2999-01-01' }, acervo.token('gestora'), ORIGEM);
        return d;
      }, /não foi avaliado para eliminação/],
      ['avaliado, but now for guarda permanente', async () => {
        const d = await nota('Ruim');
        await acervo.dataSource.manager.update('documents', d.id, { temporalidadeId: acervo.contratos.temporalidade.id });
        return d;
      }, /guarda permanente/],
      ['avaliado, but already recolhido', async () => {
        const d = await nota('Ruim');
        await acervo.dataSource.manager.update('documents', d.id, { fase: 'PERMANENTE' });
        return d;
      }, /guarda permanente/],
      ['avaliado, but no longer due', async () => {
        const d = await nota('Ruim');
        await acervo.dataSource.manager.update('documents', d.id, { faseDesde: diaEm(0) });
        return d;
      }, /não cumpriu os prazos/],
      ['in another Listagem', async () => {
        const d = await nota('Ruim');
        await montar([doDocumento(d)], 'aprovador');
        return d;
      }, /já está em uma Listagem/],
    ] as const)('should assemble nothing when one of the items is %s', async (_caso, criar, message) => {
      const ruim = await criar();
      const antes = await listagens();
      const boa = await nota('Boa');

      await expect(montar([doDocumento(boa), doDocumento(ruim)])).rejects.toMatchObject({
        status: 409, message: expect.stringMatching(message), response: { details: { itens: [expect.objectContaining(doDocumento(ruim))] } },
      });
      expect(await listagens()).toBe(antes);
    });

    it('should refuse who cannot see everything in it, without saying what or how many, and who has no permission', async () => {
      const pasta = await acervo.dossie('Pasta', [{}, { nivelAcesso: 'SIGILOSO', nome: 'Segredo' }]);
      await avaliar([doDossie(pasta)]);

      const recusa = await montar([doDossie(pasta)]).catch((e: Error) => e);
      expect(recusa).toMatchObject({ status: 403, message: 'O Dossiê “Pasta” guarda itens a que você não tem acesso, e você não pode incluí-lo na Listagem' });
      await expect(montar([doDocumento(await nota())], 'soAprova')).rejects.toMatchObject({ status: 403 });
    });

    it('should put an item in one Listagem when two people assemble at the same time', async () => {
      const documento = await nota();

      const respostas = await Promise.allSettled([montar([doDocumento(documento)]), montar([doDocumento(documento)], 'aprovador')]);

      expect(respostas.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(await listagens()).toBe(1);
    });
  });

  describe('aprovar ou recusar', () => {
    it('should never let who assembled it decide, whatever their permissions, Super Admin included', async () => {
      for (const quem of ['gestora', 'systa'] as const) {
        const { id, acoes } = await montada(quem);
        expect(acoes).toEqual(['CANCELAR']);
        await expect(aprovar(id, quem)).rejects.toMatchObject({ status: 403, message: expect.stringContaining('Quem montou') });
        await expect(recusar(id, quem)).rejects.toMatchObject({ status: 403 });
        expect((await ver(id, quem)).status).toBe('MONTADA');
        await aprovar(id);
      }
    });

    it('should say by the account, and not by the name, whether it was assembled by who asks', async () => {
      const { manager } = acervo.dataSource;
      const { id } = await montada('gestora');
      await manager.query('UPDATE users SET name = $1 WHERE id = $2', ['Pessoa gestora', acervo.id('aprovador')]);

      expect(await ver(id, 'gestora')).toMatchObject({ montadaPorVoce: true, acoes: ['CANCELAR'] });
      expect(await ver(id, 'aprovador')).toMatchObject({ montadaPorVoce: false, acoes: ['APROVAR', 'RECUSAR', 'CANCELAR'] });
      expect((await aprovar(id)).montadaPorVoce).toBe(false);
      await manager.query('UPDATE users SET name = $1 WHERE id = $2', ['Pessoa aprovador', acervo.id('aprovador')]);
    });

    it('should copy the Comissão and what the empresa demands when approved', async () => {
      const { manager } = acervo.dataSource;
      const { id: companyId } = await empresa({ editalObrigatorio: false });
      await manager.save(ComissaoMembro, { companyId, ordem: 0, nome: 'João Araújo', cargo: 'Arquivista' });
      const { id } = await montada();

      const aprovada = await aprovar(id);

      expect(aprovada).toMatchObject({ status: 'APROVADA', decididaPorNome: 'Pessoa aprovador', acoes: ['EXECUTAR', 'CANCELAR'] });
      await manager.delete(ComissaoMembro, { companyId });
      expect(await manager.findOneBy(ListagemEliminacao, { id })).toMatchObject({
        comissao: [{ nome: 'João Araújo', cargo: 'Arquivista' }], editalObrigatorio: false,
      });
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ acao: 'APROVAR_LISTAGEM', entidadeId: id }));
    });

    it('should refuse with the reason and give the items back', async () => {
      const documento = await nota();
      const { id } = await montar([doDocumento(documento)]);

      expect(await recusar(id)).toMatchObject({
        status: 'RECUSADA', motivoRecusa: 'Falta conferir', decididaPorNome: 'Pessoa aprovador', acoes: [],
      });

      expect(await podemEntrar()).toEqual([['Nota', null]]);
      expect(log).toHaveBeenCalledWith(expect.objectContaining({
        acao: 'RECUSAR_LISTAGEM', dadosNovos: expect.objectContaining({ motivoRecusa: 'Falta conferir' }),
      }));
      await expect(aprovar(id)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('foi recusada') });
      expect((await montar([doDocumento(documento)])).numero).toBe(`02/${ANO}`);
    });

    it('should ask for who can see everything, and hide from the others what they cannot', async () => {
      const segredo = await nota('Segredo', { nivelAcesso: 'SIGILOSO' });
      const { id } = await montar([doDocumento(segredo), doDocumento(await nota('Aberta'))], 'comSigilosos');

      await expect(aprovar(id)).rejects.toMatchObject({ status: 403, message: expect.stringContaining('não tem acesso') });
      await expect(aprovar(id, 'systa')).rejects.toMatchObject({ status: 403 });
      const vista = await ver(id, 'aprovador');
      expect(JSON.stringify(vista)).not.toContain('Segredo');
      expect(vista).toMatchObject({
        documentos: 1,
        itens: [{ nome: 'Documento de acesso restrito', classe: '—', dataInicial: '', documentos: 0 }, { nome: 'Aberta' }],
      });
      const { data } = await service.listar({ departamentoId: acervo.fin }, acervo.token('aprovador'));
      expect(data).toMatchObject([{ itens: 2, documentos: 1 }]);
      expect((await texto(id, 'listagem', 'aprovador')).texto).not.toContain('Segredo');
      expect((await texto(id, 'listagem', 'comSigilosos')).texto).toContain('Segredo');
    });

    it('should accept one decision when two arrive at the same time', async () => {
      const { id } = await montada();

      const respostas = await Promise.allSettled([aprovar(id), recusar(id, 'systa')]);

      expect(respostas.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    });
  });

  describe('o Edital', () => {
    it('should count the deadline of the empresa from the day it is published', async () => {
      await empresa({ editalPrazoDias: 45 });
      const { id } = await montada();
      await expect(publicar(id)).rejects.toMatchObject({ status: 409 });
      expect((await aprovar(id)).acoes).toEqual(['PUBLICAR_EDITAL', 'CANCELAR']);

      const emEdital = await publicar(id);

      expect(emEdital).toMatchObject({ status: 'EM_EDITAL', editalAte: diaEm(45), editalPublicadoEm: expect.any(String), acoes: ['CANCELAR'] });
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ acao: 'PUBLICAR_EDITAL', dadosNovos: expect.objectContaining({ editalAte: diaEm(45) }) }));
      await expect(publicar(id)).rejects.toMatchObject({ status: 409 });
    });

    it('should demand the Edital, with 30 days, while the empresa is not registered', async () => {
      const { id } = await montada();
      expect((await aprovar(id)).acoes).toEqual(['PUBLICAR_EDITAL', 'CANCELAR']);
      expect(await acervo.dataSource.manager.findOneBy(ListagemEliminacao, { id })).toMatchObject({ comissao: [], editalObrigatorio: true });

      expect(await publicar(id)).toMatchObject({ editalAte: diaEm(30), acoes: ['CANCELAR'] });
    });

    it('should let the empresa tighten what was in force at the approval, and never loosen it', async () => {
      const { manager } = acervo.dataSource;
      const { id: companyId } = await empresa({ editalObrigatorio: true });
      const exigia = await montada();
      await aprovar(exigia.id);
      await manager.update(Company, companyId, { editalObrigatorio: false });
      expect((await ver(exigia.id, 'aprovador')).acoes).toEqual(['PUBLICAR_EDITAL', 'CANCELAR']);

      const naoExigia = await montar([doDocumento(await nota('Outra'))]);
      await aprovar(naoExigia.id);
      await expect(publicar(naoExigia.id)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('não exige edital') });
      await manager.update(Company, companyId, { editalObrigatorio: true });
      expect((await ver(naoExigia.id, 'aprovador')).acoes).toEqual(['PUBLICAR_EDITAL', 'CANCELAR']);
    });
  });

  describe('cancelar', () => {
    it('should give the items back from any situation before the execution', async () => {
      const documento = await nota();
      const passos = [[], [aprovar], [aprovar, publicar]];
      for (const ate of passos) {
        const { id } = await montar([doDocumento(documento)]);
        for (const passo of ate) await passo(id);
        await expect(cancelar(id, 'leitora')).rejects.toMatchObject({ status: 403 });
        expect(await cancelar(id)).toMatchObject({ status: 'CANCELADA', acoes: [] });
        await expect(cancelar(id)).rejects.toMatchObject({ status: 409 });
      }
      expect(log).toHaveBeenCalledWith(expect.objectContaining({ acao: 'CANCELAR_LISTAGEM' }));
    });
  });

  describe('quem consulta', () => {
    it('should page the Listagens of the departamento, the newest first, and hide them from who is out', async () => {
      const ids = [await montada(), await montada(), await montada()].map(({ id }) => id);
      const pagina = { departamentoId: acervo.fin, limit: 2 };

      const primeira = await service.listar(pagina, acervo.token('soAprova'));
      expect(primeira).toMatchObject({ total: 3, page: 1, limit: 2, data: [{ numero: `03/${ANO}`, itens: 1, documentos: 1 }, { numero: `02/${ANO}` }] });
      expect((await service.listar({ ...pagina, page: 2 }, acervo.token('soMonta'))).data).toMatchObject([{ id: ids[0], status: 'MONTADA' }]);
      await expect(service.listar(pagina, acervo.token('leitora'))).rejects.toMatchObject({ status: 403 });
      await expect(ver(ids[0] ?? '', 'leitora')).rejects.toMatchObject({ status: 403 });
      await expect(ver(ids[0] ?? '', 'deFora')).rejects.toMatchObject({ status: 404 });
      await expect(service.pdf(ids[0] ?? '', 'listagem', acervo.token('deFora'))).rejects.toMatchObject({ status: 404 });
    });

    it('should only read when the departamento is inactive', async () => {
      const { manager } = acervo.dataSource;
      const { id } = await montada();
      await manager.query('UPDATE departments SET is_active = false WHERE id = $1', [acervo.fin]);
      try {
        expect((await ver(id, 'aprovador')).acoes).toEqual([]);
        await expect(aprovar(id)).rejects.toMatchObject({ status: 403, message: expect.stringContaining('inativo') });
        await expect(cancelar(id)).rejects.toMatchObject({ status: 403 });
      } finally {
        await manager.query('UPDATE departments SET is_active = true WHERE id = $1', [acervo.fin]);
      }
    });
  });

  describe('os PDFs', () => {
    it('should come out of the copy, with the Edital only after it is published', async () => {
      const { manager } = acervo.dataSource;
      const { id: companyId } = await empresa();
      await manager.save(ComissaoMembro, { companyId, ordem: 0, nome: 'João Araújo', cargo: 'Arquivista' });
      const pasta = await acervo.dossie('Ações de 2010', [{ nome: 'Petição inicial' }]);
      await avaliar([doDossie(pasta)]);
      const { id } = await montar([doDossie(pasta), doDocumento(await nota('Notificação'))]);
      await aprovar(id);
      for (const peca of ['edital', 'termo'] as const) await expect(texto(id, peca)).rejects.toMatchObject({ status: 409 });
      await publicar(id);

      const listagem = await texto(id, 'listagem');
      expect(listagem.nome).toBe(`listagem-de-eliminacao-01-${ANO}.pdf`);
      for (const trecho of [
        `Listagem de Eliminação nº 01/${ANO}`, 'Fundação São João · CNPJ 11.222.333/0001-81', 'Pessoa gestora', 'Pessoa aprovador',
        'Dossiê: Ações de 2010', 'Petição inicial', 'Notificação', '010 Notas fiscais (Temporalidade v3)', '15/01/2010', '10/03/2013',
        'João Araújo', 'Arquivista', '© 2026 Systa Marketing e Tecnologia',
      ]) {
        expect(listagem.texto).toContain(trecho);
      }
      const edital = await texto(id, 'edital');
      expect(edital.nome).toBe(`edital-de-ciencia-01-${ANO}.pdf`);
      expect(edital.texto).toContain(`até ${diaEm(30).split('-').reverse().join('/')}, inclusive`);
      expect(edital.texto).toContain('Fundação São João eliminará os documentos relacionados abaixo, do departamento Financeiro');
    });
  });

  describe('a trava dos itens em andamento', () => {
    let pasta: Dossie & { readonly documentos: Document[] };
    let avulso: Document;
    let listagem: ListagemDto;

    beforeEach(async () => {
      pasta = await acervo.dossie('Pasta', [{}]);
      await avaliar([doDossie(pasta)]);
      avulso = await nota('Avulso');
      listagem = await montar([doDossie(pasta), doDocumento(avulso)]);
    });

    // A recusa como a pessoa a recebe.
    const recusado = async (ato: Promise<unknown>) => {
      const erro: unknown = await ato.then(() => 'aceito', comoExcecaoHttp);
      expect(erro).toMatchObject({ status: 409, message: expect.stringContaining('Listagem de eliminação em andamento') });
    };
    const sql = (comando: string, ...parametros: unknown[]) => acervo.dataSource.query(comando, parametros);

    it('should refuse to change, move or remove the items and their Documentos, until the Listagem is cancelled', async () => {
      const outra = await acervo.dossie('Outra', [{}]);
      const peca = pasta.documentos[0]?.id ?? '';
      const mudancas = () => [
        () => sql(`UPDATE documents SET nome = 'X' WHERE id = $1`, avulso.id),
        () => sql(`UPDATE documents SET nivel_acesso = 'SIGILOSO' WHERE id = $1`, peca),
        () => sql(`UPDATE documents SET fase = 'PERMANENTE' WHERE id = $1`, avulso.id),
        () => sql(`UPDATE documents SET dossie_id = $1, classe_id = NULL WHERE id = $2`, outra.id, avulso.id),
        () => sql(`UPDATE documents SET dossie_id = NULL WHERE id = $1`, peca),
        () => sql(`UPDATE documents SET excluido_em = now(), motivo_exclusao = 'x' WHERE id = $1`, peca),
        () => sql(`DELETE FROM documents WHERE id = $1`, peca),
        () => sql(`UPDATE dossies SET nome = 'X' WHERE id = $1`, pasta.id),
        () => sql(`DELETE FROM dossies WHERE id = $1`, pasta.id),
      ];
      for (const mudar of mudancas()) await recusado(mudar());

      await cancelar(listagem.id);
      await sql(`UPDATE documents SET nome = 'X' WHERE id = $1`, avulso.id);
      await sql(`UPDATE dossies SET nome = 'X' WHERE id = $1`, pasta.id);
    });

    it('should refuse what would enter a Dossiê: a new Documento, one moved in and one back from the Lixeira', async () => {
      await cancelar(listagem.id);
      const naLixeira = await acervo.documento('Na Lixeira', { dossieId: pasta.id, excluidoEm: new Date(), motivoExclusao: 'x' });
      const solto = await acervo.documento('Solto');
      await montar([doDossie(pasta)]);

      await recusado(acervo.documento('Novo', { dossieId: pasta.id }));
      await recusado(sql('UPDATE documents SET dossie_id = $1, classe_id = NULL WHERE id = $2', pasta.id, solto.id));
      await recusado(sql('UPDATE documents SET excluido_em = NULL, motivo_exclusao = NULL WHERE id = $1', naLixeira.id));
      // Na Lixeira, não é do Dossiê: a purga segue.
      await sql('DELETE FROM documents WHERE id = $1', naLixeira.id);
    });

    it('should not hold what is outside it, the hash routine nor the removal of an account', async () => {
      const { manager } = acervo.dataSource;
      const fora = await acervo.dossie('Fora', [{}]);
      await sql(`UPDATE documents SET nome = 'X' WHERE dossie_id = $1`, fora.id);
      await sql(`UPDATE dossies SET nome = 'X' WHERE id = $1`, fora.id);
      await sql(`UPDATE documents SET hash_sha256 = repeat('a', 64) WHERE id = $1`, avulso.id);
      await cancelar(listagem.id);
      const { id: conta } = await manager.save(User, { name: 'Sai', email: 'sai@teste.local', passwordHash: 'x' });
      await sql('UPDATE documents SET criado_por = $1 WHERE id = $2', conta, avulso.id);
      await montar([doDocumento(avulso)]);

      await sql('DELETE FROM users WHERE id = $1', conta);

      expect(await acervo.gravado(avulso.id)).toMatchObject({ nome: 'Avulso' });
    });

    it('should make a Documento that enters the Dossiê wait for who is assembling, and refuse it', async () => {
      await cancelar(listagem.id);
      const runner = acervo.dataSource.createQueryRunner();
      await runner.startTransaction();
      let novo: Promise<unknown>;
      try {
        await runner.query('SELECT 1 FROM dossies WHERE id = $1 FOR UPDATE', [pasta.id]);
        novo = acervo.documento('Novo', { dossieId: pasta.id }).then(() => 'aceito', (erro: unknown) => erro);
        await new Promise((r) => setTimeout(r, 200));
        await runner.query('UPDATE listagem_itens SET em_andamento = true WHERE item_id = $1', [pasta.id]);
        await runner.commitTransaction();
      } finally {
        await runner.release();
      }
      expect(comoExcecaoHttp(await novo)).toMatchObject({ status: 409 });
    });

    it('should let who edits a Documento and who assembles its Dossiê wait for each other, without a deadlock', async () => {
      await cancelar(listagem.id);
      const peca = pasta.documentos[0]?.id ?? '';
      const runner = acervo.dataSource.createQueryRunner();
      await runner.startTransaction();
      let edicao: Promise<unknown>;
      try {
        await runner.query('SELECT 1 FROM dossies WHERE id = $1 FOR UPDATE', [pasta.id]);
        edicao = sql(`UPDATE documents SET nome = 'X' WHERE id = $1`, peca).then(() => 'aceito', (erro: unknown) => erro);
        await new Promise((r) => setTimeout(r, 200));
        await runner.query('SELECT 1 FROM documents WHERE id = $1 FOR UPDATE', [peca]);
        await runner.commitTransaction();
      } finally {
        await runner.release();
      }
      expect(await edicao).toBe('aceito');
    });

    it('should not take to a Listagem a Dossiê that got a Documento after the decision', async () => {
      await cancelar(listagem.id);
      await acervo.documento('Nova', { dossieId: pasta.id });

      await expect(montar([doDossie(pasta)])).rejects.toMatchObject({ status: 409 });
    });

    it('should not let the decision change', async () => {
      await expect(
        avaliacao.avaliar({ itens: [doDocumento(avulso)], decisao: 'PERMANENTE', justificativa: 'x' }, acervo.token('gestora'), ORIGEM),
      ).rejects.toMatchObject({ status: 409 });
    });
  });
});
