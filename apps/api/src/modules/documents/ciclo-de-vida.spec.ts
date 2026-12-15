import { DOCUMENT_FASE } from '@ged/database';
import { calcularCicloDeVida, ESTADO_CICLO_DE_VIDA } from './ciclo-de-vida';

const PRAZOS = { correnteMeses: 6, intermediarioMeses: 12 } as const;

describe('calcularCicloDeVida', () => {
  it('should put the document in the fila without vencimentos when it has no prazos (sem série)', () => {
    const result = calcularCicloDeVida(
      {
        fase: DOCUMENT_FASE.CORRENTE,
        faseCorrenteDesde: '2026-01-01',
        faseIntermediarioDesde: null,
        prazos: null,
      },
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
  ])('fase CORRENTE: $caso', ({ agora, estado, aptoTransferencia }) => {
    it('should derive the estado and vencimentoCorrente from faseCorrenteDesde + prazo corrente', () => {
      const result = calcularCicloDeVida(
        {
          fase: DOCUMENT_FASE.CORRENTE,
          faseCorrenteDesde: '2026-01-01',
          faseIntermediarioDesde: null,
          prazos: PRAZOS,
        },
        new Date(agora),
      );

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
        {
          fase: DOCUMENT_FASE.INTERMEDIARIO,
          faseCorrenteDesde: '2026-01-01',
          faseIntermediarioDesde,
          prazos: PRAZOS,
        },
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
      {
        fase: DOCUMENT_FASE.CORRENTE,
        faseCorrenteDesde: '2026-01-01',
        faseIntermediarioDesde: '2026-07-01',
        prazos: PRAZOS,
      },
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
      {
        fase: DOCUMENT_FASE.CORRENTE,
        faseCorrenteDesde: '2026-01-31',
        faseIntermediarioDesde: null,
        prazos: { correnteMeses: 24, intermediarioMeses: 0 },
      },
      new Date('2026-02-01T00:00:00.000Z'),
    );

    expect(result.vencimentoCorrente).toEqual(new Date('2028-01-31T00:00:00.000Z'));
  });
});
