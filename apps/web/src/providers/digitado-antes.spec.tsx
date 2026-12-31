import { TextEncoder } from 'node:util';
import { act, screen } from '@testing-library/react';
import { Suspense, useEffect, useState } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import type * as Servidor from 'react-dom/server';
import { useForm } from 'react-hook-form';
import { DigitadoAntes } from './digitado-antes';

// O servidor de verdade: o HTML chega antes de a tela estar viva, e a pessoa já escreve nele.
class MessageChannel {
  readonly port1 = {};
  readonly port2 = { postMessage: () => undefined };
}
Object.assign(globalThis, { TextEncoder, MessageChannel }); // o jsdom não os tem
const { renderToString } = jest.requireActual<typeof Servidor>('react-dom/server');

const anexados = jest.fn();

function Tela() {
  const [busca, setBusca] = useState('');
  // Como a busca do Acervo, que segue o endereço.
  useEffect(() => setBusca(''), []);
  const { register, watch } = useForm({ defaultValues: { nome: '' } });
  const [descricao, setDescricao] = useState('Atual');
  return (
    <>
      <input aria-label="Busca" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <input aria-label="Nome" {...register('nome')} />
      <input aria-label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <input aria-label="Anexo" type="file" onChange={(e) => anexados(e.target.files?.length)} />
      <output>{`${busca}|${watch('nome')}|${descricao}`}</output>
    </>
  );
}

const direta = (
  <>
    <DigitadoAntes />
    <Tela />
  </>
);
const emEspera = (
  <>
    <DigitadoAntes />
    <Suspense fallback="Carregando">
      <Tela />
    </Suspense>
  </>
);

describe.each([['na página', direta], ['num trecho que fica vivo depois', emEspera]])('DigitadoAntes, %s', (_onde, tela) => {
  let raiz: Root | undefined;
  const campo = (nome: string): HTMLInputElement => screen.getByLabelText(nome);
  const ficarViva = async (): Promise<void> => {
    const pagina = document.body.firstElementChild;
    if (!pagina) throw new Error('Sem a página do servidor.');
    await act(async () => {
      raiz = hydrateRoot(pagina, tela);
    });
  };

  beforeEach(() => {
    anexados.mockClear();
    document.body.innerHTML = `<div>${renderToString(tela)}</div>`;
  });
  afterEach(() => act(() => raiz?.unmount()));

  it('should keep what was typed before the page was ready, and tell the page', async () => {
    campo('Busca').value = 'contrato';
    campo('Nome').value = 'Contrato 42';
    campo('Nome').focus();

    await ficarViva();

    expect(campo('Busca')).toHaveValue('contrato');
    expect(campo('Nome')).toHaveValue('Contrato 42');
    expect(campo('Nome')).toHaveFocus();
    expect(document.querySelector('output')).toHaveTextContent('contrato|Contrato 42|Atual');
  });

  it('should keep a changed value, even an emptied one', async () => {
    campo('Descrição').value = '';

    await ficarViva();

    expect(campo('Descrição')).toHaveValue('');
    expect(document.querySelector('output')).toHaveTextContent('||');
  });

  it('should tell of a file already chosen', async () => {
    Object.defineProperty(campo('Anexo'), 'files', { value: [new File(['x'], 'a.pdf')] });

    await ficarViva();

    expect(anexados).toHaveBeenCalledTimes(1);
    expect(anexados).toHaveBeenCalledWith(1);
  });

  it('should tell nothing of what nobody touched', async () => {
    const avisos = jest.fn();
    document.body.addEventListener('input', avisos);
    await ficarViva();
    document.body.removeEventListener('input', avisos);

    expect(avisos).not.toHaveBeenCalled();
    expect(anexados).not.toHaveBeenCalled();
  });
});
