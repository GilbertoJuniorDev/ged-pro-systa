import { render, screen, fireEvent, within } from '@testing-library/react';
import type { DepartamentoAdicionalDto, OpcoesDeAcessoDto } from '@ged/types';
import { NIVEL_ACESSO } from '@/types';
import { useOpcoesDeAcesso } from '../../hooks/use-documents';
import { ConfidentialitySection, type ConfidentialitySectionValue } from './confidentiality-section';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn().mockReturnValue({
    data: { user: { id: 'user-1', name: 'Ana Souza', accessToken: 'test-token' } },
    status: 'authenticated',
  }),
}));

jest.mock('../../hooks/use-documents', () => ({ useOpcoesDeAcesso: jest.fn() }));

const JURIDICO: DepartamentoAdicionalDto = { departamentoId: 'dep-2', nome: 'Jurídico', tipo: 'LEITURA' };
const ANA = { id: 'user-1', nome: 'Ana Souza', email: 'ana@test.com' };
const BRUNO = { id: 'user-2', nome: 'Bruno Lima', email: 'bruno@test.com' };
const CARLA = { id: 'user-3', nome: 'Carla Reis', email: 'carla@test.com' };
const OPCOES: OpcoesDeAcessoDto = {
  departamentos: [{ id: 'dep-1', nome: 'Financeiro' }, { id: 'dep-2', nome: 'Jurídico' }],
  pessoas: [ANA, BRUNO, CARLA],
  abremSigilosos: [],
};
const opcoes = (dados: Partial<OpcoesDeAcessoDto> = {}) =>
  (useOpcoesDeAcesso as jest.Mock).mockReturnValue({ data: { ...OPCOES, ...dados } });

beforeEach(() => {
  opcoes();
});

function baseValue(overrides?: Partial<ConfidentialitySectionValue>): ConfidentialitySectionValue {
  return {
    nivelAcesso: NIVEL_ACESSO.RESTRITO,
    fundamento: '',
    fundamentoTexto: '',
    departamentosAdicionais: [],
    accessUserIds: [],
    exigeCadastro: false,
    destaque: false,
    ...overrides,
  };
}

describe('ConfidentialitySection', () => {
  it('renders the level selector disabled and locked to Restrito, with no department/user picker, when canManage is false', () => {
    render(
      <ConfidentialitySection value={baseValue()} onChange={jest.fn()} canManage={false} departamentoId="dep-1" />,
    );

    const levelTrigger = screen.getByRole('button', { name: 'Restrito' });
    expect(levelTrigger).toBeDisabled();
    expect(
      screen.getByText('Só quem pode gerenciar o nível de acesso escolhe outro.'),
    ).toBeInTheDocument();

    // Nenhum outro controle (picker de departamentos/usuários, toggle público) aparece.
    // Só o Fundamento, que é de quem protocola.
    expect(screen.getAllByRole('button')).toEqual([levelTrigger, screen.getByLabelText(/^Fundamento/)]);
    expect(screen.queryByText('Departamentos adicionais com acesso')).not.toBeInTheDocument();
    expect(screen.queryByText('Usuários com acesso')).not.toBeInTheDocument();
  });

  it('renders the department MultiCombobox (not the user picker) when canManage is true and level is Restrito', () => {
    render(
      <ConfidentialitySection
        value={baseValue({ nivelAcesso: NIVEL_ACESSO.RESTRITO })}
        onChange={jest.fn()}
        canManage
        departamentoId="dep-1"
      />,
    );

    expect(screen.getByText('Departamentos adicionais com acesso')).toBeInTheDocument();
    expect(screen.getByText(/^Leitura: ver e baixar\. Edição: também/)).toBeInTheDocument();
    expect(screen.queryByText('Usuários com acesso')).not.toBeInTheDocument();
  });

  it('renders the user MultiCombobox (not the department picker) and the accessUserIds error when canManage is true and level is Sigiloso', () => {
    render(
      <ConfidentialitySection
        value={baseValue({ nivelAcesso: NIVEL_ACESSO.SIGILOSO, accessUserIds: ['user-1'] })}
        onChange={jest.fn()}
        canManage
        departamentoId="dep-1"
        errors={{ accessUserIds: 'Selecione ao menos um usuário' }}
      />,
    );

    expect(screen.getByText('Usuários com acesso')).toBeInTheDocument();
    expect(screen.queryByText('Departamentos adicionais com acesso')).not.toBeInTheDocument();
    expect(screen.getByText('Selecione ao menos um usuário')).toBeInTheDocument();
    // Chip travado do usuário atual — sempre visível, não vem da MultiCombobox.
    expect(screen.getByText('Você (Ana Souza)')).toBeInTheDocument();
  });

  it('renders the livre/identificado toggle and an enabled destaque checkbox when canManage is true and level is Publico', () => {
    render(
      <ConfidentialitySection
        value={baseValue({ nivelAcesso: NIVEL_ACESSO.PUBLICO })}
        onChange={jest.fn()}
        canManage
        departamentoId="dep-1"
      />,
    );

    const livre = screen.getByRole('radio', { name: /Livre acesso/i });
    const identificado = screen.getByRole('radio', { name: /Acesso identificado/i });
    expect(livre).toBeInTheDocument();
    expect(identificado).toBeInTheDocument();
    expect(livre).not.toBeDisabled();
    expect(identificado).not.toBeDisabled();

    const destaque = screen.getByLabelText('Exibir no portal público como destaque');
    expect(destaque).toBeInTheDocument();
    expect(destaque).not.toBeDisabled();
  });

  it('clears departamentosAdicionais/accessUserIds when the level changes', () => {
    const onChange = jest.fn();
    render(
      <ConfidentialitySection
        value={baseValue({
          nivelAcesso: NIVEL_ACESSO.PUBLICO,
          destaque: true,
          exigeCadastro: true,
        })}
        onChange={onChange}
        canManage
        departamentoId="dep-1"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Público' }));
    fireEvent.click(screen.getByRole('option', { name: 'Restrito' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      nivelAcesso: NIVEL_ACESSO.RESTRITO,
      fundamento: '',
      fundamentoTexto: '',
      departamentosAdicionais: [],
      accessUserIds: [],
      exigeCadastro: false,
      destaque: false,
    });
  });

  it('pre-fills accessUserIds with the current user when switching into Sigiloso', () => {
    const onChange = jest.fn();
    render(
      <ConfidentialitySection
        value={baseValue({ nivelAcesso: NIVEL_ACESSO.RESTRITO, departamentosAdicionais: [JURIDICO] })}
        onChange={onChange}
        canManage
        departamentoId="dep-1"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Restrito' }));
    fireEvent.click(screen.getByRole('option', { name: 'Sigiloso' }));

    expect(onChange).toHaveBeenCalledWith({
      nivelAcesso: NIVEL_ACESSO.SIGILOSO,
      fundamento: '',
      fundamentoTexto: '',
      departamentosAdicionais: [],
      accessUserIds: ['user-1'],
      exigeCadastro: false,
      destaque: false,
    });
  });

  describe('Fundamento', () => {
    const abrir = (value: Partial<ConfidentialitySectionValue> = {}, canManage = true) => {
      const onChange = jest.fn();
      render(
        <ConfidentialitySection
          value={baseValue(value)}
          onChange={onChange}
          canManage={canManage}
          departamentoId="dep-1"
          errors={{ fundamento: 'Selecione o Fundamento', fundamentoTexto: 'Descreva o Fundamento' }}
        />,
      );
      return onChange;
    };

    it.each([
      ['who can manage the level', true],
      ['who cannot, since the document is born Restrito', false],
    ])('should offer the five of the list to %s', (_caso, canManage) => {
      const onChange = abrir({}, canManage);

      fireEvent.click(screen.getByLabelText(/^Fundamento/));
      expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual([
        'Contém dados pessoais',
        'Segredo comercial',
        'Sigilo profissional ou legal',
        'Informação estratégica da empresa',
        'Outro',
      ]);
      fireEvent.click(screen.getByRole('option', { name: 'Segredo comercial' }));

      expect(onChange).toHaveBeenCalledWith(baseValue({ fundamento: 'SEGREDO_COMERCIAL' }));
    });

    it('should not exist in a Público', () => {
      abrir({ nivelAcesso: NIVEL_ACESSO.PUBLICO, fundamento: 'OUTRO' });

      expect(screen.queryByLabelText(/^Fundamento/)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/^Qual Fundamento/)).not.toBeInTheDocument();
    });

    it('should ask for a text of up to 200 characters only with Outro', () => {
      const onChange = abrir({ fundamento: 'OUTRO' });

      const texto = screen.getByLabelText(/^Qual Fundamento/);
      expect(texto).toHaveAttribute('maxlength', '200');
      expect(texto).toHaveAccessibleDescription('Descreva o Fundamento');
      fireEvent.change(texto, { target: { value: 'Acordo com o cliente' } });
      expect(onChange).toHaveBeenCalledWith(baseValue({ fundamento: 'OUTRO', fundamentoTexto: 'Acordo com o cliente' }));
    });

    it('should not ask for a text with the others, and say what is missing', () => {
      abrir({ fundamento: 'DADOS_PESSOAIS' });

      expect(screen.queryByLabelText(/^Qual Fundamento/)).not.toBeInTheDocument();
      expect(screen.getByText('Selecione o Fundamento', { selector: 'p' })).toBeInTheDocument();
    });

    it('should stay when the level goes from Restrito to Sigiloso', () => {
      const onChange = abrir({ fundamento: 'DADOS_PESSOAIS' });

      fireEvent.click(screen.getByRole('button', { name: 'Restrito' }));
      fireEvent.click(screen.getByRole('option', { name: 'Sigiloso' }));

      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ nivelAcesso: 'SIGILOSO', fundamento: 'DADOS_PESSOAIS' }),
      );
    });
  });

  describe('Sigiloso: quem vai poder abrir', () => {
    const autor = { id: BRUNO.id, nome: BRUNO.nome };
    const abrir = (accessUserIds: string[], quemProtocolou?: typeof autor) => {
      const onChange = jest.fn();
      render(
        <ConfidentialitySection
          value={baseValue({ nivelAcesso: NIVEL_ACESSO.SIGILOSO, accessUserIds })}
          onChange={onChange}
          canManage
          departamentoId="dep-1"
          autor={quemProtocolou}
        />,
      );
      return onChange;
    };

    it('should say it before saving, with who opens it through the perfil', () => {
      opcoes({ abremSigilosos: [CARLA] });
      abrir([ANA.id, BRUNO.id]);

      expect(screen.getByText('Vão poder abrir este documento: você e Bruno Lima.')).toBeInTheDocument();
      expect(screen.getByText(/^Também abre, porque o perfil .*: Carla Reis\.$/)).toBeInTheDocument();
    });

    it('should say when nobody else will', () => {
      abrir([ANA.id]);

      expect(screen.getByText('Só você vai poder abrir este documento.')).toBeInTheDocument();
    });

    it('should say that being released includes downloading', () => {
      abrir([ANA.id]);

      expect(
        screen.getByText('A liberação inclui baixar o documento, mesmo sem a permissão “Baixar”.'),
      ).toBeInTheDocument();
    });

    it.each([
      ['with nobody released', [], [ANA], 'Só abre este documento, porque o perfil no departamento acessa os sigilosos: você.'],
      ['with nobody released, and more people by perfil', [], [ANA, CARLA], 'Só abrem este documento, porque o perfil no departamento acessa os sigilosos: você e Carla Reis.'],
      ['with someone released', [BRUNO.id], [ANA], 'Também abre, porque o perfil no departamento acessa os sigilosos: você.'],
    ])('should not put on the list who already opens it through the perfil, %s', (_caso, liberadas, abremSigilosos, frase) => {
      opcoes({ abremSigilosos });
      const onChange = abrir(liberadas);

      expect(screen.queryByText('Você (Ana Souza)')).not.toBeInTheDocument();
      expect(screen.getByText(frase)).toBeInTheDocument();
      if (liberadas.length > 0) expect(screen.getByText('Vai poder abrir este documento: Bruno Lima.')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Usuários com acesso' }));
      fireEvent.click(screen.getByRole('option', { name: 'Carla Reis (carla@test.com)' }));
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ accessUserIds: [...liberadas, CARLA.id] }));
    });

    it('should keep on the list who was already released, even opening it through the perfil', () => {
      opcoes({ abremSigilosos: [ANA] });
      const onChange = abrir([ANA.id]);

      expect(screen.getByText('Você (Ana Souza)')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Usuários com acesso' }));
      fireEvent.click(screen.getByRole('option', { name: 'Carla Reis (carla@test.com)' }));
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ accessUserIds: [ANA.id, CARLA.id] }));
    });

    it.each([
      ['with nobody else', undefined, []],
      ['with who protocolou', autor, [BRUNO.id]],
      ['being also who protocolou', { id: ANA.id, nome: ANA.nome }, []],
    ])('should start without who opens it through the perfil when the level becomes Sigiloso, %s', (_caso, quem, esperado) => {
      opcoes({ abremSigilosos: [ANA] });
      const onChange = jest.fn();
      render(
        <ConfidentialitySection value={baseValue()} onChange={onChange} canManage departamentoId="dep-1" autor={quem} />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Restrito' }));
      fireEvent.click(screen.getByRole('option', { name: 'Sigiloso' }));

      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ nivelAcesso: 'SIGILOSO', accessUserIds: esperado }));
    });

    it('should wait for who opens the Sigilosos before letting the level change', () => {
      (useOpcoesDeAcesso as jest.Mock).mockReturnValue({ data: undefined, isPending: true });
      render(<ConfidentialitySection value={baseValue()} onChange={jest.fn()} canManage departamentoId="dep-1" />);

      expect(screen.getByRole('button', { name: 'Restrito' })).toBeDisabled();
    });

    it('should already include who protocolou when the level becomes Sigiloso', () => {
      const onChange = jest.fn();
      render(
        <ConfidentialitySection value={baseValue()} onChange={onChange} canManage departamentoId="dep-1" autor={autor} />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Restrito' }));
      fireEvent.click(screen.getByRole('option', { name: 'Sigiloso' }));

      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ accessUserIds: [ANA.id, BRUNO.id] }));
    });

    it.each([
      ['taken out of the list', {}, true],
      ['still opening it through the perfil', { abremSigilosos: [BRUNO] }, false],
      ['with the account deactivated', { pessoas: [ANA, CARLA] }, false],
    ])('should warn about who protocolou, %s', (_caso, dados, avisa) => {
      opcoes(dados);
      abrir([ANA.id], autor);

      const aviso = screen.queryByText('Bruno Lima, que protocolou este documento, não vai mais poder abri-lo.');
      expect(aviso !== null).toBe(avisa);
    });

    it('should keep the ones already released that are not offered any more', () => {
      const onChange = abrir([ANA.id, 'user-9']);

      expect(screen.getByText('Mais 1 usuário, que não aparece nesta lista, continua liberado.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Usuários com acesso' }));
      fireEvent.click(screen.getByRole('option', { name: 'Carla Reis (carla@test.com)' }));

      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ accessUserIds: [ANA.id, CARLA.id, 'user-9'] }));
    });

    it.each([
      ['released', [ANA.id, 'user-9'], [], 'Você vai poder abrir este documento.'],
      ['by perfil', ['user-9'], [ANA], 'Também abre, porque o perfil no departamento acessa os sigilosos: você.'],
    ])('should not say that only I open it when someone not offered is released too (%s)', (_caso, liberados, abremSigilosos, frase) => {
      opcoes({ abremSigilosos });
      abrir(liberados);

      expect(screen.getByText(frase)).toBeInTheDocument();
    });
  });

  describe('Departamentos adicionais', () => {
    const abrir = (departamentosAdicionais: DepartamentoAdicionalDto[]) => {
      const onChange = jest.fn();
      render(
        <ConfidentialitySection
          value={baseValue({ departamentosAdicionais })}
          onChange={onChange}
          canManage
          departamentoId="dep-1"
        />,
      );
      return onChange;
    };
    const tipo = (departamento: string, nome: string) =>
      within(screen.getByRole('group', { name: `Tipo de acesso de ${departamento}` })).getByRole('radio', { name: nome });

    it('should offer every one but that of the document, and add it in Leitura', () => {
      const onChange = abrir([]);

      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Departamentos adicionais com acesso' }));
      expect(screen.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual(['Jurídico']);
      fireEvent.click(screen.getByRole('option', { name: 'Jurídico' }));

      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ departamentosAdicionais: [JURIDICO] }));
    });

    it('should change the type of one and leave the others', () => {
      const RH: DepartamentoAdicionalDto = { departamentoId: 'dep-3', nome: 'RH', tipo: 'EDICAO' };
      const onChange = abrir([JURIDICO, RH]);

      expect(tipo('Jurídico', 'Leitura')).toBeChecked();
      expect(tipo('RH', 'Edição')).toBeChecked();
      fireEvent.click(tipo('Jurídico', 'Edição'));

      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ departamentosAdicionais: [{ ...JURIDICO, tipo: 'EDICAO' }, RH] }),
      );
    });

    it('should keep, by name, those that are not offered any more, and the type of those already chosen', () => {
      const ANTIGO: DepartamentoAdicionalDto = { departamentoId: 'dep-9', nome: 'Almoxarifado', tipo: 'EDICAO' };
      opcoes({ departamentos: [...OPCOES.departamentos, { id: 'dep-3', nome: 'RH' }] });
      const onChange = abrir([ANTIGO, { ...JURIDICO, tipo: 'EDICAO' }]);

      expect(screen.getByText('Almoxarifado').closest('li')).toHaveTextContent('Desativado');
      expect(tipo('Almoxarifado', 'Edição')).toBeChecked();
      fireEvent.click(screen.getByRole('button', { name: 'Departamentos adicionais com acesso' }));
      fireEvent.click(screen.getByRole('option', { name: 'RH' }));

      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({
          departamentosAdicionais: [
            ANTIGO,
            { ...JURIDICO, tipo: 'EDICAO' },
            { departamentoId: 'dep-3', nome: 'RH', tipo: 'LEITURA' },
          ],
        }),
      );
    });

    it('should take out only the one that is unchosen', () => {
      const ANTIGO: DepartamentoAdicionalDto = { departamentoId: 'dep-9', nome: 'Almoxarifado', tipo: 'LEITURA' };
      const onChange = abrir([ANTIGO, JURIDICO]);

      fireEvent.click(screen.getByRole('button', { name: 'Departamentos adicionais com acesso' }));
      fireEvent.click(screen.getByRole('option', { name: 'Jurídico' }));

      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ departamentosAdicionais: [ANTIGO] }));
    });
  });
});
