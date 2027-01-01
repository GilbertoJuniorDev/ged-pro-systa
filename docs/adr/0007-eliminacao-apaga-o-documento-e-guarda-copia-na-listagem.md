---
status: accepted
---

# A Eliminação apaga o Documento e guarda os metadados mínimos na Listagem

Executar uma Listagem de eliminação apaga a linha do Documento e o Conteúdo no Storage. Os metadados mínimos que comprovam o ato (protocolo, nome, Classe, datas, regra aplicada) ficam copiados nos itens da Listagem, desde que ela é montada. A alternativa era manter o Documento marcado como eliminado; foi recusada porque toda lista, total, busca e regra de acesso teria de lembrar de escondê-lo, e um esquecimento mostraria como existente o que já foi destruído.

## Consequences

- O termo e a listagem em PDF saem da cópia, e não do Acervo: continuam iguais depois da execução.
- O versioning do Storage ([ADR 0001](0001-s3-como-storage.md)) mantém o Conteúdo apagado como versão não corrente por até 90 dias. O termo diz isso; não afirma que a destruição foi imediata.
- A linha sai primeiro e o Conteúdo depois. O Conteúdo que o Storage não apagar fica anotado no item, e uma rotina tenta de novo até conseguir.
