import { ApiError } from './api-client';
import { retryUnlessRefused } from './query-retry';

it.each([400, 403, 404])('should not retry what the API refused (%i)', (status) => {
  expect(retryUnlessRefused(0, new ApiError('Recusado', status, 'X'))).toBe(false);
});

it.each([new ApiError('Erro', 500, 'X'), new ApiError('Sessão', 401, 'X'), new ApiError('Muitos', 429, 'X'), new TypeError('Failed to fetch')])('should retry three times: %s', (error) => {
  expect([0, 1, 2, 3].map((vez) => retryUnlessRefused(vez, error))).toEqual([true, true, true, false]);
});
