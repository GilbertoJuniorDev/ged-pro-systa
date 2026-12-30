import { Injectable } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';
import { CONVITE_VALIDADE_DIAS, COPYRIGHT_NOTICE, PRODUCT_NAME } from '@ged/types';

/** Marca usada por todos os templates (`templates/*.hbs`). */
const BRAND_CONTEXT = { productName: PRODUCT_NAME, copyright: COPYRIGHT_NOTICE } as const;

export interface CriticalErrorAlertData {
  readonly level: string;
  readonly statusCode?: number;
  readonly code?: string;
  readonly source: string;
  readonly message: string;
  readonly method?: string;
  readonly url?: string;
  readonly userId?: string;
  readonly requestId?: string;
  readonly stack?: string;
  readonly timestamp: string;
}

@Injectable()
export class MailService {
  constructor(private readonly mailerService: MailerService) {}

  async sendPasswordReset(
    to: string,
    resetUrl: string,
    name: string,
  ): Promise<void> {
    await this.mailerService.sendMail({
      to,
      subject: `Redefinição de senha — ${PRODUCT_NAME}`,
      template: 'reset-password',
      context: { ...BRAND_CONTEXT, name, resetUrl },
    });
  }

  async sendConvite(to: string, conviteUrl: string, name: string): Promise<void> {
    await this.mailerService.sendMail({
      to,
      subject: `Seu acesso ao ${PRODUCT_NAME}`,
      template: 'convite',
      context: { ...BRAND_CONTEXT, name, conviteUrl, validadeDias: CONVITE_VALIDADE_DIAS },
    });
  }

  async sendCriticalErrorAlert(
    to: string,
    data: CriticalErrorAlertData,
  ): Promise<void> {
    await this.mailerService.sendMail({
      to,
      subject: `[${PRODUCT_NAME}] Erro crítico detectado — ${data.level.toUpperCase()} ${data.statusCode ?? ''} ${data.code ?? ''}`.trimEnd(),
      template: 'critical-error',
      context: {
        ...BRAND_CONTEXT,
        ...data,
        statusCode: data.statusCode ?? 'N/A',
        code: data.code ?? 'N/A',
        method: data.method ?? 'N/A',
        url: data.url ?? 'N/A',
        stack: data.stack ? data.stack.slice(0, 3_000) : undefined,
      },
    });
  }
}
