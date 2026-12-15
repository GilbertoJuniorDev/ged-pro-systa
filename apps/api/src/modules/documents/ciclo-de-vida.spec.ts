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
    dataDocumento: '2026-01-01',
    dataEncerramento: null,
    faseIntermediarioDesde: null,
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

  it('should count the prazo intermediário in ANOS from the transferência', () => {
    const result = calcularCicloDeVida(
      input({
        fase: DOCUMENT_FASE.INTERMEDIARIO,
        faseIntermediarioDesde: '2026-07-01',
        temporalidade: { ...SEIS_E_DOZE_MESES, prazoIntermediario: 5, unidade: UNIDADE_PRAZO.ANOS },
      }),
      new Date('2031-07-01T00:00:00.000Z'),
    );

    expect(result.vencimentoIntermediario).toEqual(new Date('2031-07-01T00:00:00.000Z'));
    expect(result.estado).toBe(ESTADO_CICLO_DE_VIDA.AGUARDANDO_DESTINACAO);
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
      caso: 'intermediário em curso — antes do vencimento intermediário',
      faseIntermediarioDesde: '2026-07-01',
      agora: '2027-06-30T23:59:59.999Z',
      estado: ESTADO_CICLO_DE_VIDA.INTERMEDIARIO_EM_CURSO,
      vencimentoIntermediario: new Date('2027-07-01T00:00:00.000Z'),
    },
    {
      caso: 'aguardando destinação — no vencimento intermediário',
      faseIntermediarioDesde: '2026-07-01',
      agora: '2027-07-01T00:00:00.000Z',
      estado: ESTADO_CICLO_DE_VIDA.AGUARDANDO_DESTINACAO,
      vencimentoIntermediario: new Date('2027-07-01T00:00:00.000Z'),
    },
    {
      caso: 'transferido tarde — prazo intermediário conta da transferência, não do corrente',
      faseIntermediarioDesde: new Date('2028-02-10T00:00:00.000Z'),
      agora: '2028-06-01T00:00:00.000Z',
      estado: ESTADO_CICLO_DE_VIDA.INTERMEDIARIO_EM_CURSO,
      vencimentoIntermediario: new Date('2029-02-10T00:00:00.000Z'),
    },
    {
      caso: 'sem faseIntermediarioDesde — sem vencimento intermediário',
      faseIntermediarioDesde: null,
      agora: '2030-01-01T00:00:00.000Z',
      estado: ESTADO_CICLO_DE_VIDA.INTERMEDIARIO_EM_CURSO,
      vencimentoIntermediario: null,
    },
  ])('fase INTERMEDIARIO: $caso', ({ faseIntermediarioDesde, agora, estado, vencimentoIntermediario }) => {
    it('should never be apto para transferência and derive vencimentoIntermediario from faseIntermediarioDesde', () => {
      const result = calcularCicloDeVida(
        input({ fase: DOCUMENT_FASE.INTERMEDIARIO, faseIntermediarioDesde }),
        new Date(agora),
      );

      expect(result).toEqual({
        estado,
        vencimentoCorrente: new Date('2026-07-01T00:00:00.000Z'),
        vencimentoIntermediario,
        aptoTransferencia: false,
      });
    });
  });

  it('should still report vencimentoIntermediario for a CORRENTE document that carries faseIntermediarioDesde', () => {
    const result = calcularCicloDeVida(
      input({ faseIntermediarioDesde: '2026-07-01' }),
      new Date('2026-03-01T00:00:00.000Z'),
    );

    expect(result).toEqual({
      estado: ESTADO_CICLO_DE_VIDA.CORRENTE_EM_CURSO,
      vencimentoCorrente: new Date('2026-07-01T00:00:00.000Z'),
      vencimentoIntermediario: new Date('2027-07-01T00:00:00.000Z'),
      aptoTransferencia: false,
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
