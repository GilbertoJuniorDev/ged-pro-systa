# RED/GED: backlog funcional

**Situação:** em andamento. A parte visual foi entregue em 24/12/2026 e os blocos 1 e 3 também estão entregues, este com as sobras que ele lista; os demais aguardam a vez.

**Origem:** *Systa GED Pro: Especificação de ajustes RED e GED v1.0*. Os IDs (AV-01, EL-02...) são os do PDF. O vocabulário é o do [GLOSSARY.md](../../GLOSSARY.md).

**O que entra aqui:** tudo o que pede regra de negócio, dado ou integração que o sistema ainda não tem. Mudança de aparência, menu, textos, layout e contagens simples está na spec visual.

**Enquanto isto não existe:** a interface não mostra item de menu, botão nem tela vazia para estas funções. Cada bloco, quando for feito, acrescenta a própria entrada no menu.

A coluna "Hoje" foi conferida por leitura do código na branch `integration/spec-30-modos-red-ged`, sem executar o sistema. Confira de novo antes de começar um bloco.

> O repositório é público. Não registre aqui falhas de segurança; trate-as em canal privado.

## Ordem sugerida

| # | Bloco | Depende de | Por que nesta posição |
|---|---|---|---|
| 1 | Perfis e contexto de departamento (**entregue**) | nada | Quase todos os outros blocos precisam de permissões por departamento |
| 2 | Auditoria | nada | As ações dos blocos 3 a 6 precisam ficar registradas |
| 3 | Gestão documental (Avaliação, Recolhimento, Eliminação) (**entregue**) | 1, 2 | É o núcleo do GED |
| 4 | Detalhe do documento e Protocolo | 2 | Visualização e versões precisam de auditoria |
| 5 | Busca | 1 | O resultado respeita perfil, departamento e Nível de acesso |
| 6 | Portal e LGPD | 2 | Registra download e consentimento |
| 7 | Plano, Temporalidade, Arquivos e Dossiês | nada | Completa cadastros que já funcionam |
| 8 | Login e conta do usuário | 2 | Independente dos demais |
| 9 | Assinatura, armazenamento e console da Systa | 1 | Depende de separar o papel da Systa do papel do cliente |

Cada bloco deve virar uma spec própria.

## 1. Perfis e contexto de departamento

**Entregue.** A coluna "Hoje" desta tabela descreve o sistema antes da entrega. Das permissões de US-04, "montar listagem de eliminação" e "aprovar eliminação" entram com as telas, no bloco 3.

| ID | O que fazer | Hoje |
|---|---|---|
| US-01 | Dar a cada usuário um perfil por departamento | O vínculo usuário–departamento não tem perfil; as permissões valem para o sistema inteiro |
| US-02 | Perfis prontos e editáveis: Administrador, Gestor documental, Protocolista, Consulta e Auditor. Super Admin fica reservado à Systa | Só existe o papel do usuário |
| US-03, MN-12 | Definir módulos e permissões no código; trocar as duas telas de cadastro por uma matriz "Perfis e permissões" | Módulos e permissões são cadastrados pela interface |
| US-04 | Criar as permissões: visualizar, baixar, transferir e recolher, montar listagem de eliminação, aprovar eliminação, acessar sigilosos, gerenciar lixeira e consultar auditoria | Existem classificar, excluir e aprovar exclusão; "editar" inclui transferir |
| US-06 | Convite por e-mail para o usuário criar a própria senha | O administrador define a senha |
| US-07 | CPF opcional; retirar data de nascimento e sexo | São campos do cadastro |
| US-08 | Mostrar o último acesso | O dado não é gravado |
| US-09 | Esconder as permissões de Gestão documental no RED | Depende de US-03 |
| TJ-04 | Aplicar o departamento selecionado também no servidor | O servidor trabalha com todos os departamentos do usuário |
| SD-02, SD-03 | Seleção mostra só departamentos com acesso, com o perfil do usuário e as pendências | Depende de US-01 |
| NA-05, PR-10 | Departamentos adicionais com tipo de acesso: Leitura ou Edição | O acesso adicional não tem tipo |
| DP-03 | Impedir a troca da sigla depois do primeiro Arquivo | A sigla pode ser trocada a qualquer momento; os códigos já emitidos não mudam |
| DP-04 | Responsável pelo departamento | Não há campo |
| DP-05 | Departamento em uso só pode ser inativado; inativo não aparece na seleção nem recebe documentos | Há inativação; as demais regras estão incompletas |

**Decisões tomadas em 24/12/2026** (ver o [ADR 0006](../adr/0006-permissoes-por-perfil-e-departamento.md) e a spec do bloco)
1. Há perfis da empresa (Administrador, Auditor) e perfis do departamento (Gestor documental, Protocolista, Consulta).
2. Na migração, Admin vira Administrador e usuário comum vira Consulta em cada departamento que já tem.
3. Ninguém acessa Sigilosos automaticamente, nem o Administrador nem a Systa.
4. O Departamento ativo limita as telas de trabalho de todos, inclusive dos administradores.

## 2. Auditoria

| ID | O que fazer | Hoje |
|---|---|---|
| AU-01 | Registrar visualização, download, login sem sucesso, troca de departamento, alteração de permissão e exportação | Registra login, logout e a maior parte das alterações de cadastro |
| AU-02 | Gravar o endereço IP de origem do usuário | Depende da configuração de proxy da instalação |
| AU-03 | Registros só de inclusão, garantidos no banco | A API só lê |
| AU-04 | Mostrar nome do usuário e nome do item, com link | O registro guarda identificadores |
| AU-06 | Filtros por período, usuário, ação, tipo de item e departamento | Não há período nem departamento |
| AU-08 | Exportar o resultado em CSV e PDF | Não existe |

**Decisões em aberto**
1. Por quanto tempo guardar os registros, dado o volume de visualizações?
2. O nome do usuário e do item é copiado no registro ou buscado na hora?
3. A aplicação pode usar uma credencial de banco separada da usada nas migrations?

## 3. Gestão documental (só GED)

**Entregue**, pela spec [Gestão documental](gestao-documental.md). "Hoje" descreve o sistema antes da entrega. Falta: modelos de PDF editáveis (EL-05), "Próxima destinação" (AQ-07), sugestão de Classe (CL-02) e os 30 dias e a escolha do aprovador na exclusão (RM-02).

### Avaliação

| ID | O que fazer |
|---|---|
| AV-01, AV-02 | Tela com itens que cumpriram o prazo intermediário, separados em "Para recolhimento" e "Para eliminação" |
| AV-03 | Confirmar a Destinação, prorrogar com justificativa ou mudar para Guarda permanente |
| AV-04, AC-06 | Aba "Enviados para avaliação", alimentada pela ação "Enviar para avaliação" dos documentos vencidos |
| AV-05 | Mostrar a regra aplicada: Classe, versão da Temporalidade e início da contagem |
| EM-06 | Cadastro da Comissão de avaliação, usado nos termos |

Hoje: o Dashboard conta os itens que aguardam Destinação. Não há tela nem registro de decisão.

### Transferências e Recolhimento

| ID | O que fazer | Hoje |
|---|---|---|
| TR-02 | Trabalhar por Dossiê e Documento avulso | Trabalha por Documento |
| TR-03 | Transferir em lote e gerar Guia de Transferência numerada em PDF, com a nova localização | Um por vez, sem guia |
| TR-04 | Exigir justificativa na transferência antes do prazo | Não pede |
| TR-05 | Tela de Recolhimento, com Termo em PDF; item recolhido não pode ser eliminado | A API recolhe um Documento por vez; não há tela nem termo |
| AQ-07 | Coluna "Próxima destinação" na lista de Arquivos | Não é calculada |

### Eliminação

| ID | O que fazer |
|---|---|
| EL-01, EL-02 | Processo em quatro etapas: listagem, aprovação, edital de ciência com prazo e execução com termo |
| EL-03 | Só entram itens com Destinação Eliminação, prazo cumprido e aprovados na Avaliação |
| EL-04 | Apagar o Conteúdo de forma definitiva, registrar o descarte físico e guardar os metadados mínimos |
| EL-05 | Listagem, edital e termo em PDF, com modelos editáveis e assinaturas |
| EL-06 | Quem aprova não pode ser quem montou a listagem |

Hoje: não existe nada deste fluxo.

### Classificar documentos e exclusão

| ID | O que fazer | Hoje |
|---|---|---|
| CL-02 | Sugerir a Classe pelo Tipo documental ou por documentos parecidos | A fila e a classificação em lote funcionam, sem sugestão |
| RM-02 | Limitar a exclusão por erro de protocolo a 30 dias e permitir escolher o aprovador | Pedido, aprovação e recusa existem; não encontrei o limite de 30 dias |

**Decisões tomadas em 31/12/2026**
1. A Comissão aparece só com nome e cargo nos PDFs; quem aprova no sistema é quem tem a permissão.
2. O Edital é obrigatório por padrão, com 30 dias; cada empresa pode mudar os dois.
3. O Conteúdo eliminado some em até 90 dias, pela retenção do Storage (ver o [ADR 0007](../adr/0007-eliminacao-apaga-o-documento-e-guarda-copia-na-listagem.md)).
4. O Dossiê é avaliado sempre inteiro.

## 4. Detalhe do documento e Protocolo

| ID | O que fazer | Hoje |
|---|---|---|
| DT-02 | Ver PDF, imagem e Office convertido na própria tela, com registro na auditoria | Só download |
| DT-03 | Editar todos os metadados no Detalhe, guardando valor antigo e novo | Parte dos campos é editável |
| DT-04, AC-06 | Versões do Conteúdo; "Renovar" um documento vencido protocola a nova versão | Um Documento tem exatamente um Conteúdo |
| DT-05 | Aba Histórico só deste Documento | A auditoria não filtra por item |
| DT-07 | Compartilhar por link com validade | Não existe |
| AC-08, DT-07 | Ação "Mover" própria | A troca de Dossiê é feita pela edição |
| PR-08 | Avisar o responsável por e-mail 30 dias antes do vencimento | Não há aviso |
| PR-09 | Pedir o fundamento do Nível de acesso Restrito ou Sigiloso | Não há campo |
| PR-11 | Protocolar vários arquivos de uma vez | Um por vez |
| PR-13 | Metadados do Decreto nº 10.278/2020 e assinatura ICP-Brasil para digitalizados | Guarda só a origem |

**Decisões em aberto**
1. A conversão de Office roda no servidor da instância ou em serviço externo, considerando o sigilo?
2. "Versão" muda a definição de Documento no glossário (hoje, um único Conteúdo).
3. Quem recebe o aviso de vencimento, se o Documento não tem responsável?
4. O papel vai ser descartado depois de digitalizado? Disso depende o PR-13.

## 5. Busca

| ID | O que fazer | Hoje |
|---|---|---|
| BU-01 | Aba Busca com formulários de Arquivos e de Documentos | Há campo de texto em cada lista |
| BU-02, BU-03, BU-06 | Filtros de Localização, Período do protocolo, Tipo documental, Interessado, Validade, Arquivo, Dossiê, Classe, Nível de acesso e Fase | A API filtra Documentos por Dossiê, Classe, Fase, Nível de acesso e texto |
| BU-04 | Opção "Todos os meus departamentos", só nesta tela | Não existe |
| BU-05 | Busca no texto completo, com OCR para imagens e PDFs digitalizados, mostrando o trecho encontrado | Não existe |
| BU-07 | Resultado e trecho respeitam o Nível de acesso | As listas já filtram; o mesmo deve valer para o índice de texto |
| BU-08 | Salvar uma busca com nome | Não existe |
| AC-02, AC-04 | Filtros de Nível de acesso e Localização nas abas do Acervo que exigem apoio da API | Parciais |

**Decisões em aberto**
1. OCR local ou serviço externo?
2. Os documentos já guardados passam pelo OCR retroativamente?

## 6. Portal e LGPD

| ID | O que fazer | Hoje |
|---|---|---|
| PT-02, PR-09 | Campo próprio "Publicar no portal", independente do nível Público | Não há campo |
| PT-03 | Finalidade, aviso de privacidade, consentimento e registro de cada download | O cadastro rápido existe, sem esses itens |
| PT-04 | Dashboard com publicados e downloads do mês | Não existe |
| LG-07 | Páginas de Política de privacidade e Termos de uso | Não existem; faltam os textos |

**Decisões em aberto**
1. Ao criar o campo, os documentos que já aparecem no portal continuam publicados?
2. Quem escreve e aprova os textos legais?

## 7. Plano, Temporalidade, Arquivos, Dossiês e modo

| ID | O que fazer | Hoje |
|---|---|---|
| PC-05 | Importar plano por planilha ou modelo do CONARQ | Cadastro manual |
| PC-07 | No RED, limitar as Classes a dois níveis | Sem limite |
| TT-02 | Novos eventos: "enquanto vigente", "até o trânsito em julgado", "até a aprovação das contas" | Dois eventos: encerramento do Dossiê e data do Documento |
| TT-05 | Motivo da alteração em cada versão | A versão existe, sem motivo próprio |
| TT-07 | Exportar a tabela em PDF e planilha | Não existe |
| DS-04 | Responsável pelo Dossiê | Interessado e Nível de acesso já existem |
| NA-01 | Campo Observações no Arquivo | Os demais atributos já existem |
| EM-02 | Antes da troca de modo, informar quantos itens vão para a fila | Verificar no começo do bloco |
| EM-04 | Pedir a senha para confirmar a troca de modo | A troca exige permissão e é auditada, sem senha |

**Diferenças entre o PDF e o que já foi construído (o código atual prevalece até nova decisão)**
- **AQ-04:** o PDF só permite encerrar o Arquivo com todos os Dossiês encerrados. Hoje, encerrar o Arquivo encerra também os Dossiês abertos.
- **DS-02:** o PDF aceita Documento de outra Classe com justificativa. Hoje o Documento sempre usa a Classe do Dossiê.

**Verificar no começo do bloco:** Documento com Categoria no RED, mas sem Temporalidade, não conta prazo depois da troca para GED.

**Decisão em aberto:** quem registra a data em que ocorreu um evento externo, como o trânsito em julgado?

## 8. Login e conta do usuário

| ID | O que fazer | Hoje |
|---|---|---|
| LG-04 | Verificação em duas etapas, obrigatória para administradores | Não existe |
| LG-05 | Bloqueio temporário da conta após 5 tentativas, com registro na auditoria | Há limite de tentativas, sem bloqueio de conta |
| MN-10 | Telas "Minha conta" ("Meu perfil" no PDF) e "Alterar senha" | Não existem |

**Decisões em aberto**
1. Segundo fator por aplicativo, e-mail ou ambos? Como recuperar o acesso?
2. Quanto dura o bloqueio e quem pode desbloquear?

## 9. Assinatura, armazenamento e console da Systa

| ID | O que fazer | Hoje |
|---|---|---|
| DB-03, CA-02 | Comprar armazenamento | Há campo de armazenamento contratado, sem compra |
| CA-01 | Levar pagamentos, suspensão, backup, logs técnicos e monitores para um console da Systa | Ficam no mesmo sistema |
| CA-02 | "Minha assinatura" para o administrador do cliente: plano, consumo e faturas | A consulta é restrita ao Super Admin |
| CA-04 | Aviso em português do que falta no cadastro da empresa e da assinatura | Parcial |

**Decisões em aberto**
1. O console da Systa é outra aplicação ou uma área restrita desta?
2. A compra é paga no sistema ou só abre um pedido para a Systa?
3. O que acontece quando o armazenamento contratado acaba?
4. ~~SaaS compartilhado ou uma instância por cliente?~~ Uma instalação por empresa ([ADR 0005](../adr/0005-uma-instalacao-por-empresa.md)).
