import { downloadFile } from './download';
import { mensagemDaFalhaNoDownload } from './falha-no-download';
import { downloadPublicFile } from './public-download';

const respondeu = (status: number, body: unknown) => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status,
    json: () => (body === undefined ? Promise.reject(new SyntaxError('sem JSON')) : Promise.resolve(body)),
  });
};

const erroDaApi = (statusCode: number, message: string) => ({
  success: false,
  error: { code: 'X', message, statusCode },
});

describe.each([
  ['interno', () => downloadFile('/documents/1/download', 'token', 'a.pdf')],
  ['do portal', () => downloadPublicFile('1', 'a.pdf')],
])('falha no download %s', (_caminho, baixar) => {
  const fetchOriginal = global.fetch;
  afterEach(() => {
    global.fetch = fetchOriginal;
  });

  const mensagem = () => baixar().then(() => 'baixou', mensagemDaFalhaNoDownload);

  it('should say that the Storage is unavailable, as the API explained', async () => {
    respondeu(503, erroDaApi(503, 'Storage indisponível, tente novamente'));

    expect(await mensagem()).toBe('Storage indisponível, tente novamente');
  });

  it.each([
    ['another error', 429, erroDaApi(429, 'ThrottlerException: Too Many Requests')],
    ['a 503 that did not come from the API', 503, undefined],
  ])('should show the usual message for %s', async (_caso, status, body) => {
    respondeu(status, body);

    expect(await mensagem()).toBe('Erro ao baixar o arquivo.');
  });

  it('should show the usual message when the connection drops', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    expect(await mensagem()).toBe('Erro ao baixar o arquivo.');
  });
});
