import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { MailerService } from '@nestjs-modules/mailer';
import Handlebars from 'handlebars';
import { MailService, type CriticalErrorAlertData } from './mail.service';

describe('MailService', () => {
  let service: MailService;
  let mockMailerService: jest.Mocked<Pick<MailerService, 'sendMail'>>;

  beforeEach(async () => {
    mockMailerService = {
      sendMail: jest.fn().mockResolvedValue({}),
    };

    const module = await Test.createTestingModule({
      providers: [
        MailService,
        { provide: MailerService, useValue: mockMailerService },
      ],
    }).compile();

    service = module.get<MailService>(MailService);
  });

  describe('sendPasswordReset', () => {
    it('should call mailerService.sendMail with correct parameters', async () => {
      const to = 'user@ged.local';
      const resetUrl = 'http://localhost:3000/reset-password?token=abc123';
      const name = 'Test User';

      await service.sendPasswordReset(to, resetUrl, name);

      expect(mockMailerService.sendMail).toHaveBeenCalledWith({
        to,
        subject: 'Redefinição de senha — Systa GED Pro',
        template: 'reset-password',
        context: expect.objectContaining({ name, resetUrl }),
      });
    });

    it('should propagate errors from mailerService', async () => {
      mockMailerService.sendMail.mockRejectedValue(new Error('SMTP error'));

      await expect(
        service.sendPasswordReset('fail@ged.local', 'http://example.com', 'User'),
      ).rejects.toThrow('SMTP error');
    });
  });

  describe('sendCriticalErrorAlert', () => {
    const baseData: CriticalErrorAlertData = {
      level: 'fatal',
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      source: 'api',
      message: 'Unhandled exception',
      method: 'GET',
      url: '/api/documents',
      userId: 'user-1',
      requestId: 'req-abc',
      stack: 'Error: crash\n    at Object.<anonymous> (/app/src/main.ts:10:5)',
      timestamp: '2026-05-22T10:00:00.000Z',
    };

    it('should call mailerService.sendMail with critical-error template', async () => {
      await service.sendCriticalErrorAlert('admin@ged.local', baseData);

      expect(mockMailerService.sendMail).toHaveBeenCalledTimes(1);
      const call = mockMailerService.sendMail.mock.calls[0]?.[0] as {
        to: string;
        subject: string;
        template: string;
        context: Record<string, unknown>;
      };
      expect(call.to).toBe('admin@ged.local');
      expect(call.template).toBe('critical-error');
      expect(call.subject).toContain('FATAL');
      expect(call.subject).toContain('500');
      expect(call.context['level']).toBe('fatal');
      expect(call.context['message']).toBe('Unhandled exception');
    });

    it('should truncate stack to 3000 characters', async () => {
      const longStack = 'x'.repeat(5_000);

      await service.sendCriticalErrorAlert('admin@ged.local', {
        ...baseData,
        stack: longStack,
      });

      const call = mockMailerService.sendMail.mock.calls[0]?.[0] as {
        context: Record<string, unknown>;
      };
      expect((call.context['stack'] as string).length).toBeLessThanOrEqual(3_000);
    });

    it('should set N/A defaults for absent optional fields', async () => {
      await service.sendCriticalErrorAlert('admin@ged.local', {
        level: 'error',
        source: 'web-client',
        message: 'crash',
        timestamp: '2026-05-22T10:00:00.000Z',
      });

      const call = mockMailerService.sendMail.mock.calls[0]?.[0] as {
        context: Record<string, unknown>;
      };
      expect(call.context['statusCode']).toBe('N/A');
      expect(call.context['code']).toBe('N/A');
      expect(call.context['method']).toBe('N/A');
      expect(call.context['url']).toBe('N/A');
      expect(call.context['stack']).toBeUndefined();
    });

    it('should propagate errors from mailerService', async () => {
      mockMailerService.sendMail.mockRejectedValue(new Error('SMTP down'));

      await expect(
        service.sendCriticalErrorAlert('admin@ged.local', baseData),
      ).rejects.toThrow('SMTP down');
    });
  });
});

describe('MailService', () => {
  let service: MailService;
  let mockMailerService: jest.Mocked<Pick<MailerService, 'sendMail'>>;

  beforeEach(async () => {
    mockMailerService = {
      sendMail: jest.fn().mockResolvedValue({}),
    };

    const module = await Test.createTestingModule({
      providers: [
        MailService,
        { provide: MailerService, useValue: mockMailerService },
      ],
    }).compile();

    service = module.get<MailService>(MailService);
  });

  describe('sendPasswordReset', () => {
    it('should call mailerService.sendMail with correct parameters', async () => {
      const to = 'user@ged.local';
      const resetUrl = 'http://localhost:3000/reset-password?token=abc123';
      const name = 'Test User';

      await service.sendPasswordReset(to, resetUrl, name);

      expect(mockMailerService.sendMail).toHaveBeenCalledWith({
        to,
        subject: 'Redefinição de senha — Systa GED Pro',
        template: 'reset-password',
        context: expect.objectContaining({ name, resetUrl }),
      });
    });

    it('should propagate errors from mailerService', async () => {
      mockMailerService.sendMail.mockRejectedValue(new Error('SMTP error'));

      await expect(
        service.sendPasswordReset('fail@ged.local', 'http://example.com', 'User'),
      ).rejects.toThrow('SMTP error');
    });
  });
});

describe('E-mails com a marca', () => {
  /** HTML do último e-mail: o template real com o contexto que o serviço enviou. */
  async function renderLastEmail(send: (service: MailService) => Promise<void>) {
    const sendMail = jest.fn().mockResolvedValue({});
    const module = await Test.createTestingModule({
      providers: [MailService, { provide: MailerService, useValue: { sendMail } }],
    }).compile();
    await send(module.get(MailService));

    const { subject, template, context } = sendMail.mock.calls[0][0] as {
      subject: string;
      template: string;
      context: Record<string, unknown>;
    };
    const source = readFileSync(join(__dirname, 'templates', `${template}.hbs`), 'utf-8');
    // `strict`, como no MailModule: variável que o serviço não enviou é erro.
    const html = Handlebars.compile(source, { strict: true })(context);
    return { subject, html };
  }

  const emails: ReadonlyArray<readonly [string, (service: MailService) => Promise<void>]> = [
    [
      'redefinição de senha',
      (service) => service.sendPasswordReset('a@b.c', 'http://localhost/reset?token=1', 'Ana'),
    ],
    [
      'Convite',
      (service) => service.sendConvite('a@b.c', 'http://localhost/convite#codigo=1', 'Ana'),
    ],
    [
      'alerta de erro crítico',
      (service) =>
        service.sendCriticalErrorAlert('a@b.c', {
          level: 'fatal',
          source: 'api',
          message: 'falhou',
          userId: 'user-1',
          requestId: 'req-1',
          stack: 'Error: falhou',
          timestamp: '2026-05-22T10:00:00.000Z',
        }),
    ],
  ];

  it.each(emails)('should show the product name and the Systa footer when sending %s', async (_, send) => {
    const { subject, html } = await renderLastEmail(send);

    expect(subject).toContain('Systa GED Pro');
    expect(html).toMatch(/<title>[^<]*Systa GED Pro[^<]*<\/title>/);
    expect(html).toMatch(/<h1>Systa GED Pro/);
    expect(html).toContain('© 2026 Systa Marketing e Tecnologia');
    expect(html.replaceAll('Systa GED Pro', '')).not.toContain('GED Pro');
  });

  it('should bring the link of the Convite whole, and how long it lasts', async () => {
    const link = `https://ged.exemplo.com/convite#codigo=${'a1'.repeat(32)}`;

    const { subject, html } = await renderLastEmail((service) => service.sendConvite('a@b.c', link, 'Ana & Bia'));

    expect(subject).toBe('Seu acesso ao Systa GED Pro');
    const [, href = ''] = /class="btn" href="([^"]+)"/.exec(html) ?? [];
    // O navegador e o leitor de e-mail desfazem o escape do HTML.
    expect(href.replaceAll('&#x3D;', '=')).toBe(link);
    expect(html).toContain('Ana &amp; Bia');
    expect(html).toContain('7 dias');
  });
});
