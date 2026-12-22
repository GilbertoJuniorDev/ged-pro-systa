// Massa de dados dos slots (spec #50). Uso: slot.sh <a|b> run node <este arquivo>
// Só usa a API HTTP e pode ser repetido: cada item é procurado pelo nome/código antes de criar.
const API = process.env.NEXT_PUBLIC_API_URL ?? '';
const DB = process.env.DATABASE_URL ?? '';
const SLOTS = { ged_slot_a: 'http://localhost:3433', ged_slot_b: 'http://localhost:3533' };

function assertSlot() {
  let db = null;
  try { const u = new URL(DB); if (['localhost', '127.0.0.1'].includes(u.hostname)) db = u.pathname.slice(1); } catch { /* inválida */ }
  const esperado = db === null || !Object.hasOwn(SLOTS, db) ? null : SLOTS[db];
  if (!esperado || API.replace(/\/$/, '') !== esperado || process.env.SEED_ADMIN_EMAIL !== 'visual@ged.local') {
    console.error(`RECUSADO: isto não é um slot (banco "${db}", API "${API}"). Rode por slot.sh <a|b> run.`);
    process.exit(2);
  }
}
assertSlot();

let token = '';
async function api(method, path, body) {
  const form = body instanceof FormData;
  const res = await fetch(API + path, {
    method,
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && !form && { 'content-type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json?.error ?? json)}`), { status: res.status });
  return json?.data;
}
const get = (p) => api('GET', p);
async function todos(path) {
  const out = [];
  for (let page = 1; ; page += 1) {
    const r = await get(`${path}?limit=100&page=${page}`);
    out.push(...r.data);
    if (r.data.length === 0 || out.length >= r.total) return out;
  }
}
let criados = 0;
async function garantir(lista, chave, valor, criar) {
  const achado = lista.find((x) => x[chave] === valor);
  if (achado) return achado;
  const novo = await criar();
  criados += 1;
  lista.push(novo);
  return novo;
}

const login = await api('POST', '/auth/login', { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD });
token = login.accessToken;

await get('/company').catch(async (e) => {
  if (e.status !== 404) throw e;
  criados += 1;
  return api('PUT', '/company', { cnpj: '11222333000181', razaoSocial: 'Prefeitura Municipal de Vale Verde', nomeFantasia: 'Prefeitura de Vale Verde' });
});
await get('/subscription').catch(async (e) => {
  if (e.status !== 404) throw e;
  criados += 1;
  return api('PUT', '/subscription', { planName: 'Profissional', valor: '499.90', startDate: '2026-01-01', armazenamentoContratado: 50 });
});

const deptos = await get('/departments');
const depto = {};
for (const [sigla, nome, descricao] of [
  ['FIN', 'Financeiro', 'Contas, empenhos e prestação de contas'],
  ['RH', 'Recursos Humanos', 'Pessoal, folha e benefícios'],
  ['JUR', 'Assessoria Jurídica e Procuradoria Geral do Município', 'Pareceres, contratos e processos judiciais'],
]) depto[sigla] = await garantir(deptos, 'sigla', sigla, () => api('POST', '/departments', { sigla, nome, descricao }));

const permissoes = await get('/permissions');
const permissaoIds = permissoes.filter((p) => ['DOCUMENTS_CREATE', 'DOCUMENTS_EDIT', 'DOCUMENTS_DELETE', 'DOSSIES_MANAGE', 'ARQUIVOS_MANAGE'].includes(p.nome)).map((p) => p.id);
const usuarios = await get('/users');
const usuario = await garantir(usuarios, 'email', 'maria.slot@ged.local', () => api('POST', '/users', {
  name: 'Maria Aparecida Souza', email: 'maria.slot@ged.local', password: 'Usuario-Slot-2026!', role: 'VIEWER',
  pessoaFisica: { nome: 'Maria Aparecida', sobrenome: 'Souza', cpf: '52998224725', dataNascimento: '1988-04-12', sexo: 'F' },
  permissaoIds, departamentoIds: [depto.FIN.id, depto.RH.id],
}));

const tipos = await get('/tipos-documentais');
const tipo = {};
for (const nome of ['Contrato', 'Nota fiscal', 'Certidão', 'Parecer', 'Ofício']) {
  tipo[nome] = await garantir(tipos, 'nome', nome, () => api('POST', '/tipos-documentais', { nome }));
}

const locais = await get('/enderecamentos');
let pai = null;
let local = null;
for (const [nivel, nome] of [['PREDIO', 'Prédio Sede'], ['SALA', 'Sala 12'], ['ESTANTE', 'Estante B'], ['PRATELEIRA', 'Prateleira 3'], ['CAIXA', 'Caixa 041']]) {
  const paiId = pai;
  local = locais.find((l) => l.nome === nome && (l.paiId ?? null) === paiId);
  if (!local) { local = await api('POST', '/enderecamentos', { nivel, nome, paiId }); locais.push(local); criados += 1; }
  pai = local.id;
}

// Plano: duas Classes mãe e quatro folhas; "Processos judiciais" fica sem Temporalidade.
const classes = await get('/classes');
const classe = {};
async function garantirClasse(codigo, nome, mae, departamentoIds, prazo) {
  const c = await garantir(classes, 'codigo', codigo, () => api('POST', '/classes', { codigo, nome, classeMaeId: mae?.id ?? null, departamentoIds }));
  classe[codigo] = c;
  if (prazo && (await get(`/classes/${c.id}/temporalidades`)).length === 0) {
    await api('POST', `/classes/${c.id}/temporalidades`, prazo);
    criados += 1;
  }
  return c;
}
const t = (prazoCorrente, prazoIntermediario, eventoInicio, destinacao, baseLegal) => ({ prazoCorrente, prazoIntermediario, unidade: 'ANOS', eventoInicio, destinacao, baseLegal, vigenteDesde: '2020-01-01' });
const adm = await garantirClasse('010', 'Administração geral', null, []);
const fin = await garantirClasse('020', 'Gestão financeira e patrimonial', null, []);
await garantirClasse('010.1', 'Correspondência oficial', adm, [], t(2, 3, 'DATA_DOCUMENTO', 'ELIMINACAO', 'Resolução CONARQ 40/2014'));
await garantirClasse('010.2', 'Assentamentos funcionais', adm, [depto.RH.id], t(5, 47, 'ENCERRAMENTO_DOSSIE', 'GUARDA_PERMANENTE', 'Lei 8.112/1990'));
await garantirClasse('020.1', 'Notas fiscais e empenhos', fin, [], t(1, 5, 'DATA_DOCUMENTO', 'ELIMINACAO', 'CTN, art. 173'));
await garantirClasse('020.2', 'Processos judiciais', fin, [depto.JUR.id]);

const modoInicial = (await get('/modo-uso')).modoUso;
async function trocarModo(modoUso) {
  if ((await get('/modo-uso')).modoUso !== modoUso) await api('PATCH', '/modo-uso', { modoUso });
}

const arquivos = await todos('/arquivos');
const arquivo = {};
for (const [k, nome, sigla, suporte, nivelAcesso, enderecamentoId] of [
  ['fin', 'Notas e empenhos 2026', 'FIN', 'FISICO', 'PUBLICO', local.id],
  ['rh', 'Prontuários de servidores', 'RH', 'HIBRIDO', 'RESTRITO', local.id],
  ['jur', 'Contratos e convênios celebrados com a União e o Estado', 'JUR', 'DIGITAL', 'PUBLICO', null],
  ['vazio', 'Arquivo sem dossiês', 'FIN', 'DIGITAL', 'PUBLICO', null],
]) arquivo[k] = await garantir(arquivos, 'nome', nome, () => api('POST', '/arquivos', { nome, departamentoId: depto[sigla].id, suporte, nivelAcesso, enderecamentoId, responsavelId: null, dataAbertura: '2026-01-05' }));

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const documentos = await todos('/documents');
// Os que já foram para a Lixeira não voltam a ser criados.
const naLixeira = new Set((await todos('/documents/lixeira')).map((d) => d.nome));
async function documento(nome, campos) {
  if (naLixeira.has(nome)) return null;
  return garantir(documentos, 'nome', nome, () => {
    const f = new FormData();
    f.set('arquivo', new Blob([PDF], { type: 'application/pdf' }), 'documento.pdf');
    for (const [k, v] of Object.entries({ nome, origem: 'NATO_DIGITAL', tipoDocumentalId: tipo['Ofício'].id, ...campos })) {
      if (Array.isArray(v)) v.forEach((item) => f.append(`${k}[]`, item)); else if (v != null) f.set(k, String(v));
    }
    return api('POST', '/documents', f);
  });
}
const dossies = await todos('/dossies');
async function dossie(nome, campos) {
  return garantir(dossies, 'nome', nome, () => api('POST', '/dossies', { nome, ...campos }));
}

// Classe ausente e documento sem departamento só podem ser protocolados no RED.
const dossieSemClasse = { departamentoId: depto.JUR.id, arquivoId: arquivo.jur.id, nivelAcesso: 'PUBLICO' };
try {
  await trocarModo('RED');
  await dossie('Convênio estadual sem classificação', dossieSemClasse);
  for (let i = 1; i <= 4; i += 1) await documento(`Avulso sem Classe ${i}`, { departamentoId: depto.FIN.id, nivelAcesso: i % 2 ? 'RESTRITO' : 'PUBLICO' });
  for (let i = 1; i <= 3; i += 1) await documento(`Documento sem departamento ${i}`, { nivelAcesso: 'PUBLICO', validade: i === 1 ? '2025-06-30' : null });
  const descartado = await documento('Documento enviado por engano', { nivelAcesso: 'PUBLICO' });
  if (descartado) await api('DELETE', `/documents/${descartado.id}`, { motivo: 'Protocolado em duplicidade' });
} finally {
  await trocarModo(modoInicial);
}

const dFin = await dossie('Empenhos do primeiro semestre', { departamentoId: depto.FIN.id, arquivoId: arquivo.fin.id, classeId: classe['020.1'].id, nivelAcesso: 'PUBLICO', interessadoNome: 'Construtora Horizonte Ltda.', interessadoDocumento: '11222333000181' });
const dRh = await dossie('Prontuário de João Batista', { departamentoId: depto.RH.id, arquivoId: arquivo.rh.id, classeId: classe['010.2'].id, nivelAcesso: 'RESTRITO', interessadoNome: 'João Batista Lima' });
await dossie('Dossiê avulso de correspondências', { departamentoId: depto.FIN.id, classeId: classe['010.1'].id, nivelAcesso: 'PUBLICO' });
for (let i = 1; i <= 12; i += 1) await dossie(`Processo administrativo ${String(i).padStart(3, '0')}/2026`, { departamentoId: depto.FIN.id, arquivoId: arquivo.fin.id, classeId: classe['010.1'].id, nivelAcesso: 'PUBLICO' });

for (let i = 1; i <= 24; i += 1) {
  await documento(`Nota fiscal ${String(i).padStart(4, '0')}`, {
    departamentoId: depto.FIN.id, dossieId: dFin.id, tipoDocumentalId: tipo['Nota fiscal'].id,
    nivelAcesso: i % 5 === 0 ? 'RESTRITO' : 'PUBLICO', destaque: i <= 3, exigeCadastro: i === 2,
    // 1-4 vencidos, 5-8 a vencer, os demais sem Validade.
    validade: i <= 4 ? `2026-0${i}-15` : i <= 8 ? '2029-12-31' : null,
    // Data antiga: já passaram da Fase Corrente e aparecem em Transferências.
    dataDocumento: i % 3 === 0 ? '2023-03-10' : '2026-10-01',
  });
}
for (let i = 1; i <= 6; i += 1) await documento(`Assentamento funcional ${i}`, { departamentoId: depto.RH.id, dossieId: dRh.id, tipoDocumentalId: tipo['Certidão'].id, nivelAcesso: 'RESTRITO', validade: i === 1 ? '2026-02-01' : null });
for (let i = 1; i <= 5; i += 1) await documento(`Ofício avulso ${i}`, { departamentoId: depto.FIN.id, classeId: classe['010.1'].id, nivelAcesso: 'PUBLICO', dataDocumento: i <= 2 ? '2022-05-20' : '2026-11-03' });
await documento('Parecer sigiloso sobre sindicância', { departamentoId: depto.JUR.id, classeId: classe['020.2'].id, tipoDocumentalId: tipo.Parecer.id, nivelAcesso: 'SIGILOSO', accessUserIds: [usuario.id] });
await documento('Contrato de prestação de serviços continuados de limpeza, conservação e manutenção predial das unidades da Secretaria de Educação', { departamentoId: depto.JUR.id, classeId: classe['020.2'].id, tipoDocumentalId: tipo.Contrato.id, nivelAcesso: 'PUBLICO', validade: '2027-03-31', descricao: 'Nome longo de propósito, para exercitar quebra de linha e truncamento.' });

// Um pedido de exclusão aguardando outro aprovador (só existe no GED).
if (modoInicial === 'GED') {
  const alvo = documentos.find((d) => d.nome === 'Ofício avulso 5');
  await api('POST', `/documents/${alvo.id}/pedido-exclusao`, { motivo: 'Protocolado no departamento errado' })
    .then(() => { criados += 1; }, (e) => { if (e.status !== 409) throw e; });
}

const total = async (p) => (await get(p)).total;
console.log(JSON.stringify({ criados, modo: (await get('/modo-uso')).modoUso, departamentos: (await get('/departments')).length, usuarios: (await get('/users')).length, classes: (await get('/classes')).length, arquivos: await total('/arquivos'), dossies: await total('/dossies'), documentos: await total('/documents'), lixeira: await total('/documents/lixeira') }));
