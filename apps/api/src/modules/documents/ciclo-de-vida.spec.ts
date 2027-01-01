import { DOCUMENT_FASE, EVENTO_INICIO, UNIDADE_PRAZO } from '@ged/database';
import { calcularCicloDeVida, ESTADO_CICLO_DE_VIDA } from './ciclo-de-vida';
import type { CicloDeVidaInput, TemporalidadeAplicada } from './ciclo-de-vida';

const SEIS_E_DOZE_MESES: TemporalidadeAplicada = {
  prazoCorrente: 6,
  prazoIntermediario: 12,
  unidade: UNIDADE_PRAZO.MESES,
  eventoInicio: EVENTO_INICIO.DATA_DOCUMENTO,
};

function input(overrides: Partial<CicloDeVidaInput> = {}): CicloDeVidaInput {
  return {
    fase: DOCUMENT_FASE.CORRENTE,
    faseDesde: '2026-01-01',
    dataDocumento: '2026-01-01',
    dataEncerramento: null,
    temporalidade: SEIS_E_DOZE_MESES,
    ...overrides,
  };
}

describe('calcularCicloDeVida', () => {
  it('should put the document in the fila without vencimentos when no Temporalidade is applied (sem Classe)', () => {
    const result = calcularCicloDeVida(
      input({ temporalidade: null }),
      new Date('2030-01-01T00:00:00.000Z'),
    );

    expect(result).toEqual({
      estado: ESTADO_CICLO_DE_VIDA.NA_FILA,
      vencimentoCorrente: null,
      vencimentoIntermediario: null,
      aptoTransferencia: false,
      aguardandoDestinacao: false,
    });
  });

  describe.each([
    {
      caso: 'corrente em curso — um dia antes do vencimento',
      agora: '2026-06-30T23:59:59.999Z',
      estado: ESTADO_CICLO_DE_VIDA.CORRENTE_EM_CURSO,
      aptoTransferencia: false,
    },
    {
      caso: 'apto para transferência — exatamente no vencimento',
      agora: '2026-07-01T00:00:00.000Z',
      estado: ESTADO_CICLO_DE_VIDA.APTO_TRANSFERENCIA,
      aptoTransferencia: true,
    },
    {
      caso: 'apto para transferência — após o vencimento',
      agora: '2027-03-15T12:00:00.000Z',
      estado: ESTADO_CICLO_DE_VIDA.APTO_TRANSFERENCIA,
      aptoTransferencia: true,
    },
  ])('fase CORRENTE, evento DATA_DOCUMENTO: $caso', ({ agora, estado, aptoTransferencia }) => {
    it('should count the prazo corrente from the data do documento', () => {
      const result = calcularCicloDeVida(input(), new Date(agora));

      expect(result).toEqual({
        estado,
        vencimentoCorrente: new Date('2026-07-01T00:00:00.000Z'),
        vencimentoIntermediario: null,
        aptoTransferencia,
        aguardandoDestinacao: false,
      });
    });
  });

  describe.each([
    {
      caso: 'prazo em ANOS',
      temporalidade: { ...SEIS_E_DOZE_MESES, prazoCorrente: 2, unidade: UNIDADE_PRAZO.ANOS },
      vencimentoCorrente: '2028-01-01T00:00:00.000Z',
    },
    {
      caso: 'prazo em MESES maior que um ano',
      temporalidade: { ...SEIS_E_DOZE_MESES, prazoCorrente: 18 },
      vencimentoCorrente: '2027-07-01T00:00:00.000Z',
    },
    {
      caso: 'prazo zero — vence no próprio evento de início',
      temporalidade: { ...SEIS_E_DOZE_MESES, prazoCorrente: 0, unidade: UNIDADE_PRAZO.ANOS },
      vencimentoCorrente: '2026-01-01T00:00:00.000Z',
    },
  ])('unidade do prazo: $caso', ({ temporalidade, vencimentoCorrente }) => {
    it('should convert the prazo with the unidade of the Temporalidade', () => {
      const result = calcularCicloDeVida(
        input({ temporalidade }),
        new Date('2026-02-01T00:00:00.000Z'),
      );

      expect(result.vencimentoCorrente).toEqual(new Date(vencimentoCorrente));
    });
  });

  it('should count the prazo intermediário in ANOS from the transferência (fase_desde da Intermediária)', () => {
    const result = calcularCicloDeVida(
      input({
        fase: DOCUMENT_FASE.INTERMEDIARIA,
        faseDesde: '2026-07-01',
        temporalidade: { ...SEIS_E_DOZE_MESES, prazoCorrente: 0, prazoIntermediario: 5, unidade: UNIDADE_PRAZO.ANOS },
      }),
      new Date('2031-07-01T00:00:00.000Z'),
    );

    expect(result.vencimentoIntermediario).toEqual(new Date('2031-07-01T00:00:00.000Z'));
    expect(result.estado).toBe(ESTADO_CICLO_DE_VIDA.AGUARDANDO_DESTINACAO);
    expect(result.aguardandoDestinacao).toBe(true);
  });

  describe('evento de início ENCERRAMENTO_DOSSIE', () => {
    const porEncerramento: TemporalidadeAplicada = {
      ...SEIS_E_DOZE_MESES,
      prazoCorrente: 1,
      unidade: UNIDADE_PRAZO.ANOS,
      eventoInicio: EVENTO_INICIO.ENCERRAMENTO_DOSSIE,
    };

    it('should count the prazo corrente from the encerramento do Dossiê, not from the data do documento', () => {
      const result = calcularCicloDeVida(
        input({
          dataDocumento: '2020-01-01',
          dataEncerramento: '2026-03-10',
          temporalidade: porEncerramento,
        }),
        new Date('2027-03-10T00:00:00.000Z'),
      );

      expect(result).toEqual({
        estado: ESTADO_CICLO_DE_VIDA.APTO_TRANSFERENCIA,
        vencimentoCorrente: new Date('2027-03-10T00:00:00.000Z'),
        vencimentoIntermediario: null,
        aptoTransferencia: true,
        aguardandoDestinacao: false,
      });
    });

    it('should not start counting while the Dossiê is open (or was reaberto)', () => {
      const result = calcularCicloDeVida(
        input({ dataDocumento: '2000-01-01', dataEncerramento: null, temporalidade: porEncerramento }),
        new Date('2030-01-01T00:00:00.000Z'),
      );

      expect(result).toEqual({
        estado: ESTADO_CICLO_DE_VIDA.CORRENTE_EM_CURSO,
        vencimentoCorrente: null,
        vencimentoIntermediario: null,
        aptoTransferencia: false,
        aguardandoDestinacao: false,
      });
    });

    it('should not count the prazo intermediário either while the Dossiê is open', () => {
      const transferido = { fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde: '2027-01-01', temporalidade: { ...porEncerramento, prazoIntermediario: 1 } };
      const agora = new Date('2040-01-01T00:00:00.000Z');

      expect(calcularCicloDeVida(input({ ...transferido, dataEncerramento: null }), agora)).toMatchObject({
        vencimentoIntermediario: null, aguardandoDestinacao: false,
      });
      expect(calcularCicloDeVida(input({ ...transferido, dataEncerramento: '2030-03-10' }), agora)).toMatchObject({
        vencimentoIntermediario: new Date('2032-03-10T00:00:00.000Z'), aguardandoDestinacao: true,
      });
    });

    it('should ignore the encerramento when the evento de início is DATA_DOCUMENTO', () => {
      const result = calcularCicloDeVida(
        input({ dataEncerramento: '2029-01-01' }),
        new Date('2026-07-01T00:00:00.000Z'),
      );

      expect(result.vencimentoCorrente).toEqual(new Date('2026-07-01T00:00:00.000Z'));
      expect(result.aptoTransferencia).toBe(true);
    });
  });

  it('should compute vencimentos from the versão of the Temporalidade it receives (a versão fixada no Documento)', () => {
    const versao1: TemporalidadeAplicada = { ...SEIS_E_DOZE_MESES, prazoCorrente: 6 };
    const versao2: TemporalidadeAplicada = {
      ...SEIS_E_DOZE_MESES,
      prazoCorrente: 10,
      unidade: UNIDADE_PRAZO.ANOS,
    };
    const agora = new Date('2027-01-01T00:00:00.000Z');

    const fixadaNaV1 = calcularCicloDeVida(input({ temporalidade: versao1 }), agora);
    const adotouV2 = calcularCicloDeVida(input({ temporalidade: versao2 }), agora);

    expect(fixadaNaV1.vencimentoCorrente).toEqual(new Date('2026-07-01T00:00:00.000Z'));
    expect(fixadaNaV1.aptoTransferencia).toBe(true);
    expect(adotouV2.vencimentoCorrente).toEqual(new Date('2036-01-01T00:00:00.000Z'));
    expect(adotouV2.aptoTransferencia).toBe(false);
  });

  describe.each([
    {
      caso: 'intermediária em curso — antes do vencimento intermediário',
      faseDesde: '2026-07-01',
      agora: '2027-06-30T23:59:59.999Z',
      estado: ESTADO_CICLO_DE_VIDA.INTERMEDIARIA_EM_CURSO,
      aguardandoDestinacao: false,
      vencimentoIntermediario: new Date('2027-07-01T00:00:00.000Z'),
    },
    {
      caso: 'aguardando destinação — no vencimento intermediário',
      faseDesde: '2026-07-01',
      agora: '2027-07-01T00:00:00.000Z',
      estado: ESTADO_CICLO_DE_VIDA.AGUARDANDO_DESTINACAO,
      aguardandoDestinacao: true,
      vencimentoIntermediario: new Date('2027-07-01T00:00:00.000Z'),
    },
    {
      caso: 'transferido tarde — prazo intermediário conta da transferência, não do corrente',
      faseDesde: new Date('2028-02-10T00:00:00.000Z'),
      agora: '2028-06-01T00:00:00.000Z',
      estado: ESTADO_CICLO_DE_VIDA.INTERMEDIARIA_EM_CURSO,
      aguardandoDestinacao: false,
      vencimentoIntermediario: new Date('2029-02-10T00:00:00.000Z'),
    },
    {
      caso: 'transferido cedo — conta do fim do prazo corrente: antecipar não encurta a guarda',
      faseDesde: '2026-02-10',
      agora: '2027-02-10T00:00:00.000Z',
      estado: ESTADO_CICLO_DE_VIDA.INTERMEDIARIA_EM_CURSO,
      aguardandoDestinacao: false,
      vencimentoIntermediario: new Date('2027-07-01T00:00:00.000Z'),
    },
  ])(
    'fase INTERMEDIARIA: $caso',
    ({ faseDesde, agora, estado, aguardandoDestinacao, vencimentoIntermediario }) => {
      it('should never be apto para transferência and count the prazo intermediário from its start', () => {
        const result = calcularCicloDeVida(
          input({ fase: DOCUMENT_FASE.INTERMEDIARIA, faseDesde }),
          new Date(agora),
        );

        expect(result).toEqual({
          estado,
          vencimentoCorrente: new Date('2026-07-01T00:00:00.000Z'),
          vencimentoIntermediario,
          aptoTransferencia: false,
          aguardandoDestinacao,
        });
      });
    },
  );

  it('should not count the prazo intermediário while the document is still CORRENTE', () => {
    const result = calcularCicloDeVida(
      input({ faseDesde: '2026-01-01' }),
      new Date('2030-03-01T00:00:00.000Z'),
    );

    expect(result.vencimentoIntermediario).toBeNull();
    expect(result.aguardandoDestinacao).toBe(false);
  });

  it('should end the ciclo once the document is PERMANENTE: nem apto nem aguardando destinação', () => {
    const result = calcularCicloDeVida(
      input({ fase: DOCUMENT_FASE.PERMANENTE, faseDesde: '2028-01-01' }),
      new Date('2040-01-01T00:00:00.000Z'),
    );

    expect(result).toEqual({
      estado: ESTADO_CICLO_DE_VIDA.PERMANENTE,
      vencimentoCorrente: new Date('2026-07-01T00:00:00.000Z'),
      vencimentoIntermediario: null,
      aptoTransferencia: false,
      aguardandoDestinacao: false,
    });
  });

  it('should add months in UTC so month-end dates do not drift a day', () => {
    const result = calcularCicloDeVida(
      input({
        dataDocumento: '2026-01-31',
        temporalidade: { ...SEIS_E_DOZE_MESES, prazoCorrente: 24, prazoIntermediario: 0 },
      }),
      new Date('2026-02-01T00:00:00.000Z'),
    );

    expect(result.vencimentoCorrente).toEqual(new Date('2028-01-31T00:00:00.000Z'));
  });
});
