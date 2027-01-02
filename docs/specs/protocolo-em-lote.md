# Protocolo: Fundamento, vários documentos e textos

PR-09 (em parte) e PR-11 do [backlog](red-ged-backlog-funcional.md), nos dois Modos de uso. Decidido em 31/12/2026. Vocabulário: [GLOSSARY.md](../../GLOSSARY.md).

## Fundamento do Nível de acesso

- Opções fixas no código: "Contém dados pessoais", "Segredo comercial", "Sigilo profissional ou legal", "Informação estratégica da empresa" e "Outro", que pede um texto de até 200 caracteres.
- Obrigatório ao Protocolar um Documento Restrito ou Sigiloso e ao mudar o Nível de acesso para um dos dois. Em Público não existe: mudar para Público o apaga.
- A API confere; a tela não basta. A recusa é 400, com mensagem em PT-BR.
- Documentos anteriores ficam sem Fundamento, e a tela mostra "não informado". Editar outros dados deles não o exige.
- O aumento em cascata, vindo do Dossiê ou do Arquivo, não o pede nem o inventa.
- Quem não pode mudar o Nível de acesso também informa o Fundamento ao Protocolar: o Documento nasce Restrito.
- Aparece no Detalhe do documento, a quem pode vê-lo. Entra na Auditoria com o valor anterior e o novo, sob a mesma regra dos Sigilosos.
- Só Documentos. Dossiês e Arquivos não têm Fundamento.

## Vários documentos

- A área de envio aceita até 20 documentos de uma vez. Com um só, a tela é a de hoje.
- Os campos valem para todos. Cada documento tem o próprio Nome, sugerido pelo nome do ficheiro, e antes de confirmar a pessoa pode ajustar em cada um: Nome, Tipo documental, Data do documento e Validade.
- Cada um é um Documento, com o próprio Número de protocolo, pela rota que já existe. Vão um de cada vez, cada um com o próprio `envioId`: repetir não duplica.
- A falha em um não impede os demais. No fim, a tela mostra os registrados, com o número, e os que falharam, com o motivo e "Tentar de novo" só para eles.
- Ficheiro de tipo ou tamanho não aceito é recusado ao escolher, com o motivo, sem descartar os outros.
- Sair da página durante o envio pergunta antes.

## Textos

A tela se chama "Protocolo", e o botão, em toda parte, "Protocolar documento" (ou "Protocolar 3 documentos").

## Fica para depois

Publicar no Portal (PT-02), aviso de vencimento por e-mail (PR-08), Decreto nº 10.278/2020 e ICP-Brasil (PR-13).
