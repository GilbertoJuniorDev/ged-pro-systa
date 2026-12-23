import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { ReadStream } from 'node:fs';

export type LogoScope = 'system' | 'portal';

export interface SavedLogo {
  /** Caminho relativo ao diretório de branding — o que fica salvo no banco. */
  readonly path: string;
  readonly mimeType: string;
}

interface LogoFormat {
  readonly mimeType: string;
  readonly extension: string;
}

/**
 * Formato pelos primeiros bytes: o nome e o tipo declarados no envio não provam nada. Só PNG e
 * WebP. SVG fica de fora porque pode trazer script e o arquivo é servido sem login; JPEG, porque
 * não tem fundo transparente (os já guardados continuam sendo servidos).
 */
function detectLogoFormat(buffer: Buffer): LogoFormat | null {
  if (
    buffer.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n' &&
    buffer.toString('latin1', 12, 16) === 'IHDR'
  ) {
    return { mimeType: 'image/png', extension: '.png' };
  }
  if (
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    /^WEBPVP8[ LX]$/.test(buffer.toString('latin1', 8, 16))
  ) {
    return { mimeType: 'image/webp', extension: '.webp' };
  }
  return null;
}

function isEnoent(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'ENOENT'
  );
}

/**
 * Storage local dedicado para logos (sistema/portal) — deliberadamente separado do
 * STORAGE_SERVICE (S3) usado por documentos: logo é carregado em toda página
 * anônima (login, portal público), então precisa de leitura rápida e local. Grava sob `<UPLOADS_DIR>/branding/<scope>/`.
 */
@Injectable()
export class LogoStorageService {
  private readonly logger = new Logger(LogoStorageService.name);

  constructor(private readonly configService: ConfigService) {}

  private get baseDir(): string {
    const uploadsDir = this.configService.get<string>('UPLOADS_DIR') ?? 'uploads';
    return resolve(process.cwd(), uploadsDir, 'branding');
  }

  private absolutePathFor(relativePath: string): string {
    return join(this.baseDir, relativePath);
  }

  async save(scope: LogoScope, file: Express.Multer.File): Promise<SavedLogo> {
    const format = detectLogoFormat(file.buffer);
    if (!format) {
      throw new BadRequestException(
        'Formato não aceito: envie o Logo em PNG ou WebP. SVG e JPEG não são aceitos.',
      );
    }
    const relativePath = `${scope}/logo-${randomUUID()}${format.extension}`;
    const absolutePath = this.absolutePathFor(relativePath);

    await fs.mkdir(dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, file.buffer);

    return { path: relativePath, mimeType: format.mimeType };
  }

  getReadStream(relativePath: string): ReadStream {
    return createReadStream(this.absolutePathFor(relativePath));
  }

  async exists(relativePath: string): Promise<boolean> {
    try {
      await fs.access(this.absolutePathFor(relativePath));
      return true;
    } catch {
      return false;
    }
  }

  /** Idempotente: um arquivo já removido não é tratado como falha. */
  async delete(relativePath: string): Promise<void> {
    try {
      await fs.unlink(this.absolutePathFor(relativePath));
    } catch (error) {
      if (isEnoent(error)) return;
      throw error;
    }
  }

  /**
   * Remove o arquivo sem bloquear a resposta e sem derrubar o processo se falhar.
   *
   * O logo antigo é apagado depois que o novo já foi gravado no banco, então a remoção
   * não pode falhar a requisição -- mas um `void this.delete(...)` cru deixaria a promise
   * rejeitada sem tratamento: `delete` só engole ENOENT, e um EACCES/EBUSY (comum no
   * Windows quando o arquivo está aberto) viraria um unhandledRejection, que no Node
   * moderno encerra o processo. O pior caso aceitável aqui é um arquivo órfão em disco.
   */
  deleteInBackground(relativePath: string): void {
    void this.delete(relativePath).catch((error: unknown) => {
      this.logger.warn(
        `Falha ao remover o logo antigo "${relativePath}": ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  }
}
