import type { DataSource } from 'typeorm';
import { Logger } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { User } from '@ged/database';
import { CUSTO_DO_BCRYPT } from '../../common/seguranca/custo-do-bcrypt';
import { mesmoEmail } from '../../modules/users/mesmo-email';

const DEFAULT_ADMIN_EMAIL = 'admin@ged.local';

export async function seedAdmin(dataSource: DataSource): Promise<void> {
  const logger = new Logger('SeedAdmin');
  const userRepo = dataSource.getRepository(User);

  const informado = process.env.SEED_ADMIN_EMAIL?.trim() ?? '';
  const email = informado.length > 0 ? informado : DEFAULT_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD ?? '';

  if (await userRepo.existsBy({ email: mesmoEmail(email) })) return;

  if (password.length === 0) {
    logger.warn(
      `SEED_ADMIN_PASSWORD não definido — nenhum usuário super-admin foi criado. ` +
        `Defina SEED_ADMIN_PASSWORD (e opcionalmente SEED_ADMIN_EMAIL) para criar o admin inicial.`,
    );
    return;
  }

  const passwordHash = await bcrypt.hash(password, CUSTO_DO_BCRYPT);

  await dataSource.transaction(async (manager) => {
    const { id } = await manager.save(User, { name: 'Administrador', email, passwordHash });
    // Por SQL porque a entidade não grava esta coluna. É o único lugar do sistema que faz um Super Admin.
    await manager.query('UPDATE "users" SET "super_admin" = true WHERE "id" = $1', [id]);
  });
  logger.log(`Usuário super-admin criado: ${email}`);
}
