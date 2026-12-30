import { Raw, type FindOperator } from 'typeorm';

/** Compara e-mails sem distinguir maiúsculas de minúsculas. */
export const mesmoEmail = (email: string): FindOperator<string> =>
  Raw((coluna) => `LOWER(${coluna}) = LOWER(:email)`, { email });
