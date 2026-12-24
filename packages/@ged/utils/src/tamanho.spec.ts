import { formatBytes } from './tamanho';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [1023, '1.023 B'],
    [1536, '1,5 KB'],
    [2 * 1024 ** 2, '2 MB'],
    [560 * 1024 ** 3, '560 GB'],
    [1024 ** 4, '1 TB'],
    [2048 * 1024 ** 4, '2.048 TB'],
  ])('should write %d bytes as %s', (bytes, esperado) => {
    expect(formatBytes(bytes)).toBe(esperado);
  });
});
