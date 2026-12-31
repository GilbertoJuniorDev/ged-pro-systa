import type { ConfigService } from '@nestjs/config';
import { enderecoDaWeb } from './endereco-da-web';

describe('enderecoDaWeb', () => {
  it.each([
    ['https://ged.exemplo.com', 'https://ged.exemplo.com'],
    ['https://ged.exemplo.com/, https://www.ged.exemplo.com', 'https://ged.exemplo.com'],
    ['', 'http://localhost:3000'],
    [undefined, 'http://localhost:3000'],
  ])('should make of APP_URL %p the address %s', (appUrl, endereco) => {
    expect(enderecoDaWeb({ get: () => appUrl } as unknown as ConfigService)).toBe(endereco);
  });
});
