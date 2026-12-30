# Variáveis de Ambiente — GED Pro

Copie `.env.example` para `.env` e preencha os valores. **Nunca** commite o `.env` com valores reais.

## Template `.env.example`

```dotenv
# ─── Banco de Dados ───────────────────────────────────────────────────────────
DB_USER=ged_user
DB_PASSWORD=ged_password
DB_NAME=ged_systa
DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@localhost:5432/${DB_NAME}

# ─── Redis ────────────────────────────────────────────────────────────────────
REDIS_URL=redis://localhost:6379

# ─── MongoDB (logs de erro) ───────────────────────────────────────────────────
MONGO_URL=mongodb://localhost:27017/ged_logs

# ─── Autenticação JWT ─────────────────────────────────────────────────────────
JWT_SECRET=troque-por-um-segredo-forte-de-pelo-menos-32-chars
JWT_EXPIRES_IN=15m
JWT_REFRESH_SECRET=outro-segredo-forte-diferente-do-jwt-secret
JWT_REFRESH_EXPIRES_IN=7d

# ─── Next.js / Auth.js ────────────────────────────────────────────────────────
NEXTAUTH_SECRET=troque-por-um-segredo-forte
NEXTAUTH_URL=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:3333

# ─── Storage ─────────────────────────────────────────────────────────────────
STORAGE_MAX_FILE_SIZE=26214400
S3_BUCKET=ged-conteudos              # obrigatória
S3_REGION=us-east-1                  # obrigatória
S3_ENDPOINT=http://localhost:9000    # só para provedores compatíveis (MinIO, R2, Wasabi); vazio na AWS
S3_FORCE_PATH_STYLE=true             # 'true' ou 'false' (padrão false); true para MinIO/R2
S3_ACCESS_KEY_ID=minioadmin          # opcional, mas junto com o secret; sem o par o SDK usa a cadeia padrão
S3_SECRET_ACCESS_KEY=minioadmin

# ─── E-mail (SMTP) ───────────────────────────────────────────────────────────
# Obrigatório: ver "Envio de e-mail"
MAIL_HOST=localhost        # MailHog em dev; ex: smtp.sendgrid.net em prod
MAIL_PORT=1025             # 1025 MailHog | 587 STARTTLS | 465 SSL
MAIL_SECURE=false          # true apenas para porta 465 (SSL direto)
MAIL_USER=                 # vazio para MailHog
MAIL_PASS=                 # vazio para MailHog
MAIL_FROM=noreply@ged.local

# ─── Aplicação ────────────────────────────────────────────────────────────────
APP_URL=http://localhost:3000
NODE_ENV=development
PORT=3333
TRUST_PROXY=0              # nº de proxies confiáveis na frente da API; ver "IP do visitante"
```

## Validação no Startup da API

`apps/api/src/config/env.validation.ts` usa Zod para validar **todas** as variáveis críticas ao iniciar.
A aplicação **não sobe** se qualquer variável obrigatória estiver ausente ou inválida — esse arquivo é a
fonte de verdade do schema; não duplicar aqui, para não divergir dele com o tempo.

Em Docker, essas variáveis precisam estar listadas no bloco `environment:` do serviço `api` em
`infra/docker-compose*.yml` — estar só no `.env` da raiz não basta, o compose só repassa ao container
o que está explicitamente mapeado lá.

## Variáveis por Serviço

| Variável | Serviço | Obrigatória | Padrão |
|---|---|---|---|
| `DATABASE_URL` | API | ✅ | — |
| `REDIS_URL` | API | — | `redis://localhost:6379` |
| `MONGO_URL` | API | — | `mongodb://localhost:27017/ged_logs` |
| `JWT_SECRET` | API | ✅ (≥32 chars) | — |
| `JWT_REFRESH_SECRET` | API | ✅ (≥32 chars) | — |
| `JWT_EXPIRES_IN` | API | — | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | API | — | `7d` |
| `MAIL_HOST` | API | ✅ | — |
| `MAIL_PORT` | API | — | `1025` |
| `MAIL_SECURE` | API | — (`true`/`false`) | `false`; `true` só para a porta 465 |
| `MAIL_USER`, `MAIL_PASS` | API | — (o que o provedor exigir) | vazio: sem autenticação |
| `MAIL_FROM` | API | — (use um endereço do seu domínio) | `noreply@ged.local` |
| `APP_URL` | API | — (em produção, sempre) | `http://localhost:3000` |
| `STORAGE_MAX_FILE_SIZE` | API | — (bytes, inteiro > 0) | `26214400` (25 MiB); limite do Conteúdo, dentro e fora do Docker |
| `BRANDING_LOGO_MAX_SIZE` | API | — (bytes, inteiro > 0) | `2097152` (2 MiB); limite do arquivo do Logo |
| `S3_BUCKET` | API | ✅ | — |
| `S3_REGION` | API | ✅ | — |
| `S3_ENDPOINT` | API | — | vazio (AWS) |
| `S3_FORCE_PATH_STYLE` | API | — (`true`/`false`) | `false` |
| `S3_ACCESS_KEY_ID` | API | — (junto com o secret) | cadeia padrão de credenciais do SDK |
| `S3_SECRET_ACCESS_KEY` | API | — (junto com o key id) | cadeia padrão de credenciais do SDK |
| `TRUST_PROXY` | API | — (inteiro ≥ 0) | `0` |
| `NEXTAUTH_SECRET` | Web | ✅ | — |
| `NEXTAUTH_URL` | Web | ✅ | — |
| `NEXT_PUBLIC_API_URL` | Web | ✅ | — |

## Envio de e-mail (`MAIL_*` e `APP_URL`)

**O envio de e-mail é obrigatório.** O cadastro de um usuário não pede senha: a pessoa recebe por
e-mail um Convite, com o link em que cria a dela. Sem um servidor SMTP que entregue, quem for
cadastrado fica com "Convite pendente" e não entra. A recuperação de senha também depende dele.

- Só o primeiro Super Admin entra sem Convite, com `SEED_ADMIN_EMAIL` e `SEED_ADMIN_PASSWORD`. Ele é tudo
  o que a carga inicial cria (em produção, só com `SEED_ADMIN=true`). Para começar: entre com ele, cadastre
  os departamentos e convide o primeiro usuário com o perfil Administrador, que cuida dos demais.
- `APP_URL` tem de ser o endereço em que as pessoas abrem o sistema: é ele que vai nos links dos
  e-mails. Com várias origens separadas por vírgula, vale a primeira.
- Um e-mail recusado pelo servidor não desfaz o cadastro: a tela avisa, e "Reenviar Convite", na
  lista de usuários, tenta de novo. O motivo fica no log da API (`ConvitesService`), só com o código
  do erro.
- O sistema sabe se o servidor aceitou a mensagem, e não se ela chegou. Em produção, configure no
  domínio de `MAIL_FROM` o SPF e o DKIM que o provedor pedir, ou o Convite pode cair no spam.
- Depois de instalar, cadastre um usuário com um e-mail seu e aceite o Convite, para conferir.
- Em desenvolvimento, o MailHog recebe tudo e não entrega a ninguém: veja em `http://localhost:8025`.

## IP do visitante (`TRUST_PROXY`)

Os limites de requisições, os cadastros do portal, a Auditoria e o log de erros usam o IP do
visitante. `TRUST_PROXY` diz quantos proxies confiáveis há na frente da API:

| Instalação | Valor |
|---|---|
| API publicada direto na rede (`docker-compose.yml`, `docker-compose.dev.yml`) ou fora do Docker | `0`: vale o endereço da conexão, e o cabeçalho `X-Forwarded-For` é ignorado |
| Produção, atrás do Caddy (`docker-compose.prod.yml`) | `1`: vale o IP que o Caddy anota em `X-Forwarded-For` |

- Os arquivos do compose fixam o valor; o do `.env` só vale para a API rodando fora do Docker.
- O número tem de ser igual ao de proxies que toda requisição pública atravessa, e a porta da API
  só pode ser alcançada por eles. O compose de produção a publica só em `127.0.0.1`.
- Com outro proxy ou CDN antes do Caddy, use `2` **e** declare os endereços dele em
  `trusted_proxies` no Caddy, que por padrão descarta o `X-Forwarded-For` recebido.
- O servidor web repassa à API, no login, o IP do visitante. As outras chamadas que ele faz em nome
  do usuário, pela rede do Docker, aparecem com o endereço desse servidor.
- O login aceita 5 tentativas por minuto de cada pessoa (e-mail e IP) e 30 de cada IP. Com
  `TRUST_PROXY=0`, os logins pela tela vêm todos do endereço do servidor web e dividem as 30.

## Ambientes

| Arquivo | Uso |
|---|---|
| `.env` | Desenvolvimento local (não commitado) |
| `.env.example` | Template commitado — manter atualizado com toda nova variável |
| `.env.test` | Testes de integração — banco e Redis de teste isolados |
| Variáveis de CI/CD | Injetadas pelo pipeline (GitHub Actions Secrets) |

## Storage — provisionamento do S3 em produção

O Conteúdo dos Documentos fica no AWS S3 (ver [ADR 0001](adr/0001-s3-como-storage.md) e o vocabulário
em `GLOSSARY.md`: Conteúdo, Storage, Chave). O bucket **não** é criado pela aplicação: ele é
provisionado uma vez, por uma pessoa com credenciais administrativas na AWS, seguindo os passos
abaixo. A API (rodando na VPS) acessa o bucket com um usuário IAM dedicado e permissão mínima.

Os comandos usam a [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
autenticada com um perfil **administrativo** (não com a credencial da aplicação). Defina antes:

```bash
export BUCKET=ged-conteudos-prod   # nome globalmente único
export REGION=sa-east-1            # região do bucket
```

### 1. Criar o bucket privado

```bash
# Em us-east-1, omita a linha --create-bucket-configuration
aws s3api create-bucket \
  --bucket "$BUCKET" \
  --region "$REGION" \
  --create-bucket-configuration LocationConstraint="$REGION"
```

### 2. Block Public Access (as 4 opções ligadas)

```bash
aws s3api put-public-access-block \
  --bucket "$BUCKET" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

O download sempre passa pela API (sem presigned URL), então o bucket nunca precisa ser público.

### 3. Criptografia padrão SSE-S3

```bash
aws s3api put-bucket-encryption \
  --bucket "$BUCKET" \
  --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
```

### 4. Versioning

```bash
aws s3api put-bucket-versioning \
  --bucket "$BUCKET" \
  --versioning-configuration Status=Enabled
```

### 5. Lifecycle: versões não-correntes expiram em 90 dias

Salve como `lifecycle.json`:

```json
{
  "Rules": [
    {
      "ID": "expirar-versoes-nao-correntes-90d",
      "Status": "Enabled",
      "Filter": {},
      "NoncurrentVersionExpiration": { "NoncurrentDays": 90 },
      "Expiration": { "ExpiredObjectDeleteMarker": true }
    }
  ]
}
```

```bash
aws s3api put-bucket-lifecycle-configuration \
  --bucket "$BUCKET" \
  --lifecycle-configuration file://lifecycle.json
```

- `NoncurrentVersionExpiration` apaga definitivamente as versões antigas 90 dias depois de deixarem
  de ser correntes (ex.: depois que um Documento é excluído).
- `ExpiredObjectDeleteMarker` remove os delete markers que ficaram sozinhos (sem nenhuma versão por
  trás), para não acumular lixo no bucket.
- A expiração por lifecycle é **assíncrona**: a AWS processa as regras em lote e a remoção efetiva
  pode atrasar **~1 dia** além dos 90 dias. Não conte com o prazo exato.

### 6. Usuário IAM dedicado à aplicação

Política mínima — só `s3:PutObject`, `s3:GetObject` e `s3:DeleteObject` nos objetos do bucket;
**sem** `ListBucket`, `CreateBucket` nem acesso a outros buckets. Salve como
`ged-storage-policy.json`, trocando `<bucket>` pelo nome do bucket:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "GedConteudos",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::<bucket>/*"
    }
  ]
}
```

```bash
sed -i "s/<bucket>/$BUCKET/" ged-storage-policy.json

aws iam create-user --user-name ged-api-storage
aws iam put-user-policy \
  --user-name ged-api-storage \
  --policy-name ged-storage \
  --policy-document file://ged-storage-policy.json

# Gera AccessKeyId / SecretAccessKey — o secret só aparece nesta saída; guarde num cofre
aws iam create-access-key --user-name ged-api-storage
```

O usuário não precisa de acesso ao console. Para rotacionar a chave: crie uma nova, atualize a VPS,
reinicie a API e só então rode `aws iam delete-access-key` na antiga.

### 7. Conferência

```bash
aws s3api get-public-access-block --bucket "$BUCKET"
aws s3api get-bucket-encryption --bucket "$BUCKET"
aws s3api get-bucket-versioning --bucket "$BUCKET"   # "Status": "Enabled"
aws s3api get-bucket-lifecycle-configuration --bucket "$BUCKET"
aws iam get-user-policy --user-name ged-api-storage --policy-name ged-storage
```

### 8. Variáveis `S3_*` na VPS

Nomes conforme o schema em `apps/api/src/config/env.validation.ts` (a API não sobe se faltar uma
obrigatória):

| Variável | Obrigatória | Valor em produção (AWS) |
|---|---|---|
| `S3_BUCKET` | ✅ | Nome do bucket (`$BUCKET`) |
| `S3_REGION` | ✅ | Região do bucket (`$REGION`) |
| `S3_ACCESS_KEY_ID` | ❌\* | `AccessKeyId` do usuário `ged-api-storage` |
| `S3_SECRET_ACCESS_KEY` | ❌\* | `SecretAccessKey` do usuário `ged-api-storage` |
| `S3_ENDPOINT` | ❌ | Vazio na AWS |
| `S3_FORCE_PATH_STYLE` | ❌ (default `false`) | `false` na AWS |

\* `S3_ACCESS_KEY_ID` e `S3_SECRET_ACCESS_KEY` devem ser definidas **juntas** (o schema rejeita só
uma delas). Se ambas ficarem vazias, o SDK usa a cadeia padrão de credenciais da AWS (variáveis
`AWS_*`, `~/.aws`, role de instância) — numa VPS fora da AWS, na prática, **defina as duas**.

```bash
S3_BUCKET=ged-conteudos-prod
S3_REGION=sa-east-1
S3_ACCESS_KEY_ID=AKIA...
S3_SECRET_ACCESS_KEY=...
```

**Provedores compatíveis com S3 (Cloudflare R2, Wasabi etc.):** defina `S3_ENDPOINT` com a URL da
API S3 do provedor e, se ele não suportar virtual-hosted style (bucket no hostname), use
`S3_FORCE_PATH_STYLE=true`. Exemplos:

| Provedor | `S3_ENDPOINT` | `S3_REGION` | `S3_FORCE_PATH_STYLE` |
|---|---|---|---|
| Cloudflare R2 | `https://<account-id>.r2.cloudflarestorage.com` | `auto` | `true` |
| Wasabi | `https://s3.<região>.wasabisys.com` | a região Wasabi (ex.: `us-east-1`) | `false` |
| MinIO | `http://<host>:9000` | `us-east-1` | `true` |

Nesses provedores, os equivalentes de Block Public Access, criptografia, versioning e lifecycle
precisam ser configurados pelas ferramentas de cada um — os comandos acima são da AWS.

### 9. Recuperar um Conteúdo excluído (janela de 90 dias)

Excluir um Documento apaga **a linha no banco** e faz um `DeleteObject` no S3. Com versioning, o S3
não apaga o binário: cria um **delete marker** e a versão anterior vira não-corrente, que o
lifecycle expira após 90 dias. Dentro dessa janela o Conteúdo pode ser recuperado manualmente, com
credencial administrativa (o usuário da aplicação não tem `ListBucket`/`ListBucketVersions`):

```bash
# 1. Localize a Chave. Ela é opaca (documentos/{yyyy}/{mm}/{uuid}) e a linha do banco foi
#    apagada — use um backup do banco ou filtre pelo prefixo do mês de upload e pela data do
#    delete marker:
aws s3api list-object-versions \
  --bucket "$BUCKET" \
  --prefix "documentos/2026/11/" \
  --query 'DeleteMarkers[?IsLatest==`true`].[Key,VersionId,LastModified]' \
  --output table

# 2. Remova o delete marker (VersionId do marker, não do objeto); a versão anterior volta a ser
#    a corrente:
aws s3api delete-object \
  --bucket "$BUCKET" \
  --key "documentos/2026/11/<uuid>" \
  --version-id "<VersionId-do-delete-marker>"
```

> ⚠️ **Isso restaura só o binário.** O Documento (metadados, classificação, confidencialidade, nome
> original) **não volta**: ele precisa ser recriado no banco apontando para a mesma Chave, a partir
> de um backup do banco ou manualmente. Versioning é **rede de segurança operacional**, não lixeira
> — não existe "desfazer exclusão" para o usuário. Passados os 90 dias (+ atraso do lifecycle) o
> Conteúdo é apagado definitivamente.

### Desenvolvimento local (MinIO)

Em desenvolvimento, o Storage é um MinIO subido pelo `infra/docker-compose.dev.yml`: o serviço
`minio` (API S3 em `http://localhost:9000`) e o `minio-init`, que cria o bucket (`S3_BUCKET`,
default `ged-conteudos`) e liga o versioning. A API no compose já recebe
`S3_ENDPOINT=http://minio:9000`, `S3_FORCE_PATH_STYLE=true` e as credenciais root do MinIO
(`MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD`, default `minioadmin`). Nenhum dos passos acima é
necessário localmente.
