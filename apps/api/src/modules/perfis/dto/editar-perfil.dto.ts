import { Transform } from 'class-transformer';
import { IsArray, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import {
  ESCOPO,
  PERMISSOES,
  type AlterarPerfilInput,
  type CodigoPermissao,
  type CriarPerfilInput,
  type Escopo,
} from '@ged/types';

const CODIGOS = PERMISSOES.map(({ codigo }) => codigo);

const semEspacos = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Apagar o texto é ficar sem descrição. */
const semEspacosOuNulo = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);
/** Pode faltar, mas não ser nulo. */
const veio = (_dto: unknown, valor: unknown) => valor !== undefined;

export class CriarPerfilDto implements CriarPerfilInput {
  @Transform(semEspacos)
  @IsString({ message: 'Informe o nome do perfil' })
  @MinLength(2, { message: 'O nome do perfil deve ter ao menos 2 caracteres' })
  @MaxLength(100, { message: 'O nome do perfil deve ter no máximo 100 caracteres' })
  readonly nome!: string;

  @IsIn(Object.values(ESCOPO), { message: 'O perfil é da empresa ou do departamento' })
  readonly escopo!: Escopo;

  @IsOptional()
  @Transform(semEspacosOuNulo)
  @IsString()
  @MaxLength(255, { message: 'A descrição deve ter no máximo 255 caracteres' })
  readonly descricao?: string | null;

  @IsArray({ message: 'Informe as permissões do perfil' })
  @IsIn(CODIGOS, { each: true, message: 'Permissão desconhecida' })
  readonly permissoes!: CodigoPermissao[];
}

export class AlterarPerfilDto implements AlterarPerfilInput {
  @ValidateIf(veio)
  @Transform(semEspacos)
  @IsString({ message: 'Informe o nome do perfil' })
  @MinLength(2, { message: 'O nome do perfil deve ter ao menos 2 caracteres' })
  @MaxLength(100, { message: 'O nome do perfil deve ter no máximo 100 caracteres' })
  readonly nome?: string;

  @IsOptional()
  @Transform(semEspacosOuNulo)
  @IsString()
  @MaxLength(255, { message: 'A descrição deve ter no máximo 255 caracteres' })
  readonly descricao?: string | null;

  @ValidateIf(veio)
  @IsArray({ message: 'Informe as permissões do perfil' })
  @IsIn(CODIGOS, { each: true, message: 'Permissão desconhecida' })
  readonly permissoes?: CodigoPermissao[];
}
