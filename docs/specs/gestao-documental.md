# Gestão documental: Avaliação, Recolhimento e Eliminação

Bloco 3 do [backlog](red-ged-backlog-funcional.md), só no GED. Decidido em 31/12/2026. Vocabulário: [GLOSSARY.md](../../GLOSSARY.md). Contrato: `packages/@ged/types/src/gestao-documental.ts`.

## Item

O trabalho é por **item**: um Dossiê inteiro ou um Documento avulso, do departamento dono.

- Documentos na Lixeira não contam. Dossiê sem Documentos não é item.
- Um Dossiê cumpriu o prazo quando **todos** os seus Documentos cumpriram.
- Destinação prevista do Dossiê: Eliminação só se a de todos os Documentos for Eliminação; senão, Guarda permanente.
- Um Dossiê com Documentos que a pessoa não pode ver aparece, mas não pode ser avaliado para eliminar nem entrar em Listagem por ela. A recusa é genérica: não diz quais nem quantos.

## Avaliação (AV-01 a AV-05)

- Lista itens na Fase Intermediária com prazo cumprido, em "Para eliminação" e "Para recolhimento", com a regra aplicada: Classe, versão da Temporalidade, início da contagem e data em que cumpriu.
- O prazo intermediário conta da transferência ou do fim do prazo corrente, o que vier depois: antecipar a transferência não encurta a guarda. Com o Dossiê aberto e a Temporalidade contando do encerramento, não começa.
- Decisões: `ELIMINAR`, `PERMANENTE`, `PRORROGAR`. Exigem justificativa: prorrogar, sempre, com data futura; e qualquer decisão diferente da Destinação prevista.
- Eliminar o que está previsto para Guarda permanente é recusado.
- Item prorrogado sai da fila até a data e depois volta. A decisão pode ser trocada enquanto o item não foi recolhido nem está em Listagem em andamento; a anterior fica no histórico.
- "Enviados para avaliação": Documento com Validade vencida enviado pelo Acervo, com motivo. A pessoa mantém (tira da aba) ou, se o prazo de guarda já cumpriu, decide como nos demais. Vencer a Validade nunca antecipa a Eliminação.
- A decisão vale para os Documentos que o Dossiê tinha: se outro entra, ele volta à fila e precisa ser avaliado de novo.
- Permissão: Transferir e recolher.

## Transferências e Recolhimento (TR-02 a TR-05)

- Transferir em lote, por item, gera a Guia de Transferência numerada. Antes do prazo exige justificativa, também na rota de um Documento só.
- Recolher em lote, só itens com Avaliação `PERMANENTE`, gera o Termo de Recolhimento.
- Numeração própria por tipo, `NN/AAAA`. O PDF sai da cópia gravada no ato.
- O lote é gravado inteiro ou não é gravado.

## Eliminação (EL-01 a EL-06)

`MONTADA` → `APROVADA` → `EM_EDITAL` → `EXECUTADA`; ou `RECUSADA` / `CANCELADA`, que devolvem os itens.

- **Montar:** itens com Avaliação `ELIMINAR`, prazo cumprido e fora de outra Listagem em andamento. Permissão nova `MONTAR_ELIMINACAO`.
- **Aprovar ou recusar (com motivo):** permissão nova `APROVAR_ELIMINACAO`, e nunca quem montou, nem o Super Admin.
- **Edital:** se a empresa o exige (padrão: sim, 30 dias), a execução só abre depois do prazo. Sem exigência, vai de `APROVADA` a `EXECUTADA`.
- **Executar:** permissão `APROVAR_ELIMINACAO`, digitando o número da Listagem. Confere tudo de novo, dentro da transação; se algum item mudou, nada é apagado e a resposta diz qual. Informa o método de descarte dos itens físicos. Ver o [ADR 0007](../adr/0007-eliminacao-apaga-o-documento-e-guarda-copia-na-listagem.md).
- Enquanto o item está em Listagem em andamento, nem ele nem seus Documentos podem ser editados, movidos, excluídos ou receber Documentos.
- Com Listagem em andamento, a instância não troca de GED para RED: no RED não há tela para decidir sobre ela.
- Nos PDFs, um Documento que já saiu do Acervo é Sigiloso se o era no ato ou quando saiu.
- A execução só seria publicada com todos os testes dela passando, o que se confirmou em 01/01/2027. Para desligá-la, `EXECUCAO_DE_ELIMINACAO_DISPONIVEL` em `false`: a API recusa e a tela explica.

## Comissão e Edital

Em "Empresa e modo de uso": membros (nome e cargo), se o Edital é obrigatório e o prazo em dias. Os membros são copiados para a Listagem na aprovação. Permissão: Editar empresa.

## Perfis

A migration dá `MONTAR_ELIMINACAO` ao Gestor documental pronto. `APROVAR_ELIMINACAO` não vai para nenhum perfil do departamento; o Administrador já a tem por acessar todos.

## Fica para depois

Modelos de PDF editáveis, sugestão de Classe (CL-02), "Próxima destinação" (AQ-07), Encerrar Arquivo só com os Dossiês encerrados (AQ-04).
