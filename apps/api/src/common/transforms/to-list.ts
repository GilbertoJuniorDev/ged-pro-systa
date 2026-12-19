// Query string com vários valores: `a,b` ou a chave repetida viram uma lista. O que não for
// texto segue como veio, para a validação recusar.
export const toList = ({ value }: { value: unknown }): unknown => {
  const valores: unknown[] = Array.isArray(value) ? value : [value];
  if (value === undefined || value === null) return undefined;
  return valores.flatMap((item) => (typeof item === 'string' ? item.split(',') : [item]));
};
