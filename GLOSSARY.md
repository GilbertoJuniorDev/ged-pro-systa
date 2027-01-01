# GED Pro

Sistema de gestão de documentos: guarda, classifica e controla o acesso aos documentos de uma organização ao longo do seu ciclo de vida.

## Language

### Acervo

**Acervo**:
O conjunto de tudo que o GED guarda: Arquivos, Dossiês, Documentos e Avulsos.
_Avoid_: Documentos (como nome da área), repositório

**Arquivo**:
Unidade arquivística de um departamento, identificada por código e ano, com localização física (prédio, sala, estante, prateleira, caixa) e que pode ser encerrada. Nunca o binário de um Documento.
_Avoid_: Pasta, caixa, "arquivo" no sentido de ficheiro/upload

**Documento**:
Registro de um documento no Acervo: seus metadados, Classe e Nível de acesso, mais exatamente um Conteúdo.
_Avoid_: Arquivo, file

**Protocolar**:
Ato de dar entrada de um novo Documento no Acervo.
_Avoid_: Upload, enviar, subir

**Número de protocolo**:
Identificador sequencial que um Documento recebe ao ser Protocolado, no formato ano/sequência, reiniciado a cada ano.
_Avoid_: ID, código do documento

**Tipo documental**:
Item de um cadastro controlado que diz que espécie de documento é (Contrato, Certidão, Alvará...).
_Avoid_: Tipo de arquivo, extensão, categoria

**Interessado**:
A pessoa ou organização externa a quem um Dossiê ou Documento se refere.
_Avoid_: Cliente, requerente, dono

**Nível de acesso**:
Grau de restrição de um Documento, Dossiê ou Arquivo: Público, Restrito ou Sigiloso.
_Avoid_: Confidencialidade, Confidencial (exceto no rótulo do indicador "Confidenciais", que soma Restritos e Sigilosos)

**Fundamento**:
O motivo por que um Documento é Restrito ou Sigiloso, como conter dados pessoais ou segredo comercial.
_Avoid_: Justificativa (que é a de um ato), base legal (que é a da Temporalidade)

**Endereçamento**:
Cadastro hierárquico dos locais físicos (prédio, sala, estante, prateleira, caixa) onde um Arquivo pode estar guardado.
_Avoid_: Localização em texto livre

**Lixeira**:
Onde um Documento excluído fica por 30 dias, com motivo, antes de ser apagado de vez junto com seu Conteúdo.
_Avoid_: Arquivado, inativo

**Exclusão pendente**:
No GED, estado de um Documento protocolado por erro cuja exclusão foi pedida e aguarda aprovação de outro usuário.
_Avoid_: Eliminação (que é a Destinação formal)

### Modo de uso

**Modo de uso**:
Escolha da instância entre RED e GED, que decide quais regras de ciclo de vida valem para todo o Acervo.
_Avoid_: Plano, tipo de conta

**RED**:
Modo de uso Repositório Eletrônico de Documentos: guardar, organizar, encontrar e compartilhar, sem ciclo de vida arquivístico.
_Avoid_: Modo simples

**GED**:
Modo de uso Gerenciador Eletrônico de Documentos: o RED mais Classe obrigatória, Temporalidade, Fases e Destinação controlada.
_Avoid_: GED como nome do produto (o produto é o GED Pro)

**Situação**:
No RED, o estado de um Documento: Ativo, ou Arquivado quando seu Dossiê ou Arquivo foi encerrado.
_Avoid_: Fase (no RED), status

### Contexto de trabalho

**Departamento ativo**:
O departamento em que o usuário escolheu trabalhar; listas, indicadores e cadastros das telas de trabalho se referem só a ele.
_Avoid_: Departamento atual, filtro de departamento

**Tarja**:
A faixa no topo das telas internas que mostra o Departamento ativo e o Modo de uso, e permite trocar de departamento.
_Avoid_: Banner, cabeçalho, barra superior

### Pessoas e acesso

**Perfil**:
Conjunto nomeado de permissões que um usuário recebe; é da empresa ou do departamento.
_Avoid_: Função, papel, cargo, "Meu perfil" (a tela com os dados da pessoa é Minha conta)

**Perfil da empresa**:
Perfil que vale para a instância inteira, como Administrador e Auditor.
_Avoid_: Perfil global, administrador do departamento

**Perfil do departamento**:
Perfil que um usuário tem em um departamento e que só vale nele, como Gestor documental, Protocolista e Consulta.
_Avoid_: Vínculo, acesso ao departamento

**Super Admin**:
A conta da Systa em uma instância: tem acesso a tudo, menos aos Sigilosos sem liberação, e não recebe perfis.
_Avoid_: Administrador (é um Perfil da empresa), admin do sistema

**Departamento adicional**:
Departamento que não é dono de um Arquivo ou Documento, mas tem acesso a ele, de Leitura ou de Edição.
_Avoid_: Setor adicional, departamento vinculado

**Departamento inativo**:
Departamento retirado de uso: não pode ser escolhido nem recebe itens, e o que ele guarda fica só para leitura.
_Avoid_: Departamento removido; "departamento ativo" como o oposto dele (Departamento ativo é o escolhido na Tarja)

**Convite**:
Mensagem com que um usuário novo recebe o acesso e cria a própria senha.
_Avoid_: Senha provisória, cadastro inicial

### Classificação e ciclo de vida

**Plano de Classificação**:
A hierarquia única de Classes da instância, identificadas por código hierárquico.
_Avoid_: Séries, categorias (no GED)

**Classe**:
Um nó do Plano de Classificação; só Classes folha recebem Dossiês e Documentos avulsos e têm Temporalidade. No RED é opcional, no GED obrigatória.
_Avoid_: Série, série documental, categoria (exceto como rótulo de tela no RED)

**Temporalidade**:
Os prazos de guarda e a Destinação de uma Classe, com base legal, mantidos em versões.
_Avoid_: Prazos da série

**Fase**:
No GED, a etapa do ciclo de vida de um Documento: Corrente, Intermediária ou Permanente.
_Avoid_: Situação (no GED), status

**Destinação**:
O que acontece com um Documento ao fim dos prazos: Guarda permanente ou Eliminação.
_Avoid_: Descarte, exclusão

**Avaliação**:
O ato de decidir o que acontece com um Dossiê ou Documento avulso que cumpriu os prazos: confirmar a Destinação, prorrogar a guarda ou passar à Guarda permanente. Um Dossiê é sempre avaliado inteiro.
_Avoid_: Análise, revisão, Temporalidade (que é a regra, não a decisão)

**Transferência**:
A passagem de um Dossiê ou Documento avulso da Fase Corrente para a Intermediária, registrada em uma Guia de Transferência.
_Avoid_: Mover, mudança de departamento

**Recolhimento**:
A passagem de um Dossiê ou Documento avulso avaliado para a Fase Permanente, registrada em um Termo de Recolhimento; o que foi recolhido nunca é eliminado.
_Avoid_: Arquivamento, coleta

**Eliminação**:
A destruição definitiva de Dossiês e Documentos avaliados para isso, feita por uma Listagem de eliminação aprovada.
_Avoid_: Exclusão, Lixeira, descarte (que é só o destino do papel)

**Listagem de eliminação**:
A relação numerada do que se propõe eliminar em um departamento; passa por aprovação e, quando a empresa o exige, por Edital, antes da execução.
_Avoid_: Lote de exclusão

**Edital de ciência**:
O aviso de que uma Listagem de eliminação será executada, com prazo para manifestação dos interessados.
_Avoid_: Publicação, comunicado

**Comissão de avaliação**:
As pessoas que a empresa designa como responsáveis pela Avaliação e pela Eliminação, com o nome nos termos; não dá acesso nem permissão no sistema.
_Avoid_: Aprovadores (quem aprova é quem tem a permissão)

**Classificar documentos**:
A fila de Dossiês e Documentos avulsos sem Classe que, no GED, ainda não contam prazo nem podem ter Destinação.
_Avoid_: Classificação (como nome da fila)

### Armazenamento

**Conteúdo**:
O binário de um Documento (PDF, imagem etc.) guardado no Storage, identificado por uma Chave.
_Avoid_: Arquivo, anexo, upload, file

**Storage**:
O repositório externo onde os Conteúdos ficam guardados, fora do banco de dados.
_Avoid_: Drive, bucket (como termo de domínio), nuvem

**Chave**:
Identificador opaco de um Conteúdo dentro do Storage; não carrega nome nem significado de negócio.
_Avoid_: ID do arquivo, path, URL

### Aparência

**Aparência do Sistema**:
A identidade visual da área autenticada e da tela de login, definida pelo admin: uma Paleta e um Logo.
_Avoid_: tema, layout, skin

**Aparência do Portal**:
A identidade visual do portal público, independente da Aparência do Sistema: sua própria Paleta, Logo e textos.
_Avoid_: tema do portal

**Paleta**:
As cores escolhidas pelo admin (primária, secundária, fundo) das quais toda a interface deriva suas cores, nos dois Temas.
_Avoid_: tema, padrão de cor, cores do sistema

**Tema**:
A escolha de cada usuário entre claro e escuro; muda a luminosidade da interface, nunca a Paleta.
_Avoid_: aparência, paleta, modo

**Logo**:
A imagem de marca enviada pelo admin para uma Aparência, com uma versão para fundo claro e outra para fundo escuro; na ausência dela, vale a marca padrão do GED.
_Avoid_: ícone, avatar, imagem
