import type { ConfigService } from '@nestjs/config';

/** O endereço da web para os links dos e-mails: o primeiro de `APP_URL`, que pode trazer vários. */
export function enderecoDaWeb(config: ConfigService): string {
  const [primeiro = ''] = (config.get<string>('APP_URL') ?? '').split(',');
  return primeiro.trim().replace(/\/+$/, '') || 'http://localhost:3000';
}
