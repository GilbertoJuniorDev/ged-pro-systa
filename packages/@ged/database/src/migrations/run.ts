import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { runMigrationsWithLock } from '../run-migrations-with-lock';
import { CreateUsersTable1745798400000 } from './1745798400000-CreateUsersTable';
import { CreateRefreshTokensTable1745798401000 } from './1745798401000-CreateRefreshTokensTable';
import { CreatePasswordResetTokensTable1746057600000 } from './1746057600000-CreatePasswordResetTokensTable';
import { CreatePessoaFisicasTable1746403200000 } from './1746403200000-CreatePessoaFisicasTable';
import { CreateEnderecosTable1746403200001 } from './1746403200001-CreateEnderecosTable';
import { CreateTelefonesTable1746403200002 } from './1746403200002-CreateTelefonesTable';
import { CreatePermissoesTable1746403200003 } from './1746403200003-CreatePermissoesTable';
import { CreateUsuarioPermissoesTable1746403200004 } from './1746403200004-CreateUsuarioPermissoesTable';
import { CreateAuditLogsTable1746403200005 } from './1746403200005-CreateAuditLogsTable';
import { CreateModulosTable1746403200006 } from './1746403200006-CreateModulosTable';
import { AddModuloIdToPermissoes1746403200007 } from './1746403200007-AddModuloIdToPermissoes';
import { RenameTableNamesToEnglish1746500000000 } from './1746500000000-RenameTableNamesToEnglish';
import { CreateCompanyAndSubscription1746600000000 } from './1746600000000-CreateCompanyAndSubscription';
import { AddCompanyRelationsAndCnae1746700000000 } from './1746700000000-AddCompanyRelationsAndCnae';
import { CreateSubscriptionPaymentsTable1747000000000 } from './1747000000000-CreateSubscriptionPaymentsTable';
import { CreateSystemSettingsTable1747200000000 } from './1747200000000-CreateSystemSettingsTable';
import { AddDiffColumnsToAuditLogs1748200000000 } from './1748200000000-AddDiffColumnsToAuditLogs';
import { CreateDepartmentsTable1782950400000 } from './1782950400000-CreateDepartmentsTable';
import { CreateUserDepartmentsTable1782950400001 } from './1782950400001-CreateUserDepartmentsTable';
import { AddSuperAdminToUsersRoleEnum1782950400002 } from './1782950400002-AddSuperAdminToUsersRoleEnum';
import { UpgradeSeedAdminToSuperAdmin1782950400003 } from './1782950400003-UpgradeSeedAdminToSuperAdmin';
import { CreateDocumentSeriesTable1782950400004 } from './1782950400004-CreateDocumentSeriesTable';
import { CreateDossiesTable1782950400005 } from './1782950400005-CreateDossiesTable';
import { CreateDocumentsTable1782950400006 } from './1782950400006-CreateDocumentsTable';
import { AddPortalFieldsToDocuments1782950400007 } from './1782950400007-AddPortalFieldsToDocuments';
import { CreateDocumentLeadsTable1782950400008 } from './1782950400008-CreateDocumentLeadsTable';
import { RemoveInternoConfidencialidade1782950400009 } from './1782950400009-RemoveInternoConfidencialidade';
import { CreateDocumentAccessGrantsTable1782950400010 } from './1782950400010-CreateDocumentAccessGrantsTable';
import { RemoveManagerFromUsersRoleEnum1782950400011 } from './1782950400011-RemoveManagerFromUsersRoleEnum';
import { CreateArquivosTables1782950400012 } from './1782950400012-CreateArquivosTables';
import { AddArquivoIdToDossies1782950400013 } from './1782950400013-AddArquivoIdToDossies';
import { MakeDocumentClassificationOptional1782950400014 } from './1782950400014-MakeDocumentClassificationOptional';
import { CreateAppearanceSettings1782950400015 } from './1782950400015-CreateAppearanceSettings';
import { AddUseDefaultThemeToAppearance1782950400016 } from './1782950400016-AddUseDefaultThemeToAppearance';
import { AddModoUsoToCompany1782950432000 } from './1782950432000-AddModoUsoToCompany';
import { RenameConfidencialidadeToNivelAcesso1782950433000 } from './1782950433000-RenameConfidencialidadeToNivelAcesso';
import { AddNivelAcessoToArquivoDossie1782950434000 } from './1782950434000-AddNivelAcessoToArquivoDossie';
import { CreateClassesAndTemporalidades1782950435000 } from './1782950435000-CreateClassesAndTemporalidades';
import { DropDocumentSeries1782950438000 } from './1782950438000-DropDocumentSeries';
import { FasePermanenteEFaseDesde1782950441000 } from './1782950441000-FasePermanenteEFaseDesde';
import { EncerramentoDossieArquivo1782950442000 } from './1782950442000-EncerramentoDossieArquivo';
import { AddLixeiraToDocuments1782950443000 } from './1782950443000-AddLixeiraToDocuments';
import { AddExclusaoPendenteToDocuments1782950444000 } from './1782950444000-AddExclusaoPendenteToDocuments';
import { AddProtocoloToDocuments1782950445000 } from './1782950445000-AddProtocoloToDocuments';
import { CreateTiposDocumentais1782950446000 } from './1782950446000-CreateTiposDocumentais';
import { AddSiglaToDepartments1782950447000 } from './1782950447000-AddSiglaToDepartments';
import { CreateEnderecamento1782950448000 } from './1782950448000-CreateEnderecamento';
import { PaletaPadraoSysta1782950502000 } from './1782950502000-PaletaPadraoSysta';
import { AddIconeCorToDepartments1782950507000 } from './1782950507000-AddIconeCorToDepartments';
import { AddSemClasseDesdeToDocuments1782950520000 } from './1782950520000-AddSemClasseDesdeToDocuments';
import { AddLogoEscuroToAppearance1782950524000 } from './1782950524000-AddLogoEscuroToAppearance';
import { CorrigirNomesComAcento1782950525000 } from './1782950525000-CorrigirNomesComAcento';
import { CreatePerfis1782951080000 } from './1782951080000-CreatePerfis';
import { CpfOpcional1782951081000 } from './1782951081000-CpfOpcional';
import { LeituraOuEdicao1782951090000 } from './1782951090000-LeituraOuEdicao';
import { RegrasDoDepartamento1782951092000 } from './1782951092000-RegrasDoDepartamento';
import { SessaoDoRefreshToken1782951093000 } from './1782951093000-SessaoDoRefreshToken';
import { ConviteEUltimoAcesso1782951094000 } from './1782951094000-ConviteEUltimoAcesso';
import { NivelAcessoNaAuditoria1782951095000 } from './1782951095000-NivelAcessoNaAuditoria';
import { RemoverModeloAntigo1782951096000 } from './1782951096000-RemoverModeloAntigo';
import { GestaoDocumental1782951100000 } from './1782951100000-GestaoDocumental';
import { TravaDoItemEmListagem1782951101000 } from './1782951101000-TravaDoItemEmListagem';
import { SigilosoApagado1782951102000 } from './1782951102000-SigilosoApagado';
import { FundamentoDoNivelDeAcesso1782951110000 } from './1782951110000-FundamentoDoNivelDeAcesso';
const DATABASE_URL = process.env['DATABASE_URL'];

if (!DATABASE_URL) {
  console.error('ERROR: DATABASE_URL environment variable is required.');
  process.exit(1);
}

const dataSource = new DataSource({
  type: 'postgres',
  url: DATABASE_URL,
  ssl: process.env['NODE_ENV'] === 'production' ? { rejectUnauthorized: false } : false,
  migrations: [
    CreateUsersTable1745798400000,
    CreateRefreshTokensTable1745798401000,
    CreatePasswordResetTokensTable1746057600000,
    CreatePessoaFisicasTable1746403200000,
    CreateEnderecosTable1746403200001,
    CreateTelefonesTable1746403200002,
    CreatePermissoesTable1746403200003,
    CreateUsuarioPermissoesTable1746403200004,
    CreateAuditLogsTable1746403200005,
    CreateModulosTable1746403200006,
    AddModuloIdToPermissoes1746403200007,
    RenameTableNamesToEnglish1746500000000,
    CreateCompanyAndSubscription1746600000000,
    AddCompanyRelationsAndCnae1746700000000,
    CreateSubscriptionPaymentsTable1747000000000,
    CreateSystemSettingsTable1747200000000,
    AddDiffColumnsToAuditLogs1748200000000,
    CreateDepartmentsTable1782950400000,
    CreateUserDepartmentsTable1782950400001,
    AddSuperAdminToUsersRoleEnum1782950400002,
    UpgradeSeedAdminToSuperAdmin1782950400003,
    CreateDocumentSeriesTable1782950400004,
    CreateDossiesTable1782950400005,
    CreateDocumentsTable1782950400006,
    AddPortalFieldsToDocuments1782950400007,
    CreateDocumentLeadsTable1782950400008,
    RemoveInternoConfidencialidade1782950400009,
    CreateDocumentAccessGrantsTable1782950400010,
    RemoveManagerFromUsersRoleEnum1782950400011,
    CreateArquivosTables1782950400012,
    AddArquivoIdToDossies1782950400013,
    MakeDocumentClassificationOptional1782950400014,
    CreateAppearanceSettings1782950400015,
    AddUseDefaultThemeToAppearance1782950400016,
    AddModoUsoToCompany1782950432000,
    RenameConfidencialidadeToNivelAcesso1782950433000,
    AddNivelAcessoToArquivoDossie1782950434000,
    CreateClassesAndTemporalidades1782950435000,
    DropDocumentSeries1782950438000,
    FasePermanenteEFaseDesde1782950441000,
    EncerramentoDossieArquivo1782950442000,
    AddLixeiraToDocuments1782950443000,
    AddExclusaoPendenteToDocuments1782950444000,
    AddProtocoloToDocuments1782950445000,
    CreateTiposDocumentais1782950446000,
    AddSiglaToDepartments1782950447000,
    CreateEnderecamento1782950448000,
    PaletaPadraoSysta1782950502000,
    AddIconeCorToDepartments1782950507000,
    AddSemClasseDesdeToDocuments1782950520000,
    AddLogoEscuroToAppearance1782950524000,
    CorrigirNomesComAcento1782950525000,
    CreatePerfis1782951080000,
    CpfOpcional1782951081000,
    LeituraOuEdicao1782951090000,
    RegrasDoDepartamento1782951092000,
    SessaoDoRefreshToken1782951093000,
    ConviteEUltimoAcesso1782951094000,
    NivelAcessoNaAuditoria1782951095000,
    RemoverModeloAntigo1782951096000,
    GestaoDocumental1782951100000,
    TravaDoItemEmListagem1782951101000,
    SigilosoApagado1782951102000,
    FundamentoDoNivelDeAcesso1782951110000,
  ],
  migrationsTableName: 'migrations',
});

async function runMigrations(): Promise<void> {
  console.log('Connecting to database...');
  await dataSource.initialize();

  // `db:migrate:revert`: desfaz só a última, na própria transação.
  if (process.argv[2] === 'revert') {
    console.log('Reverting the last migration...');
    await dataSource.undoLastMigration({ transaction: 'each' });
    await dataSource.destroy();
    console.log('Done.');
    return;
  }

  console.log('Running pending migrations...');
  const ran = await runMigrationsWithLock(dataSource);

  if (ran.length === 0) {
    console.log('No pending migrations.');
  } else {
    for (const migration of ran) {
      console.log(`  ✓ ${migration.name}`);
    }
  }

  await dataSource.destroy();
  console.log('Done.');
}

runMigrations().catch((err: unknown) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
