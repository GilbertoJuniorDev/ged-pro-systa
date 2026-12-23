/** `details` da resposta de uma exceção HTTP, se quem a lançou informou; vai junto no erro. */
export function errorDetails(exceptionResponse: unknown): { readonly details?: unknown } {
  return typeof exceptionResponse === 'object' &&
    exceptionResponse !== null &&
    'details' in exceptionResponse
    ? { details: exceptionResponse.details }
    : {};
}
