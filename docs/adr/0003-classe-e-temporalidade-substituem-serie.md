---
status: accepted
---

# Classe e Temporalidade substituem a Série documental

`DocumentSeries` (série por departamento, com prazos em meses embutidos) é substituída por duas entidades: **Classe**, um nó do Plano de Classificação único da instância, com código hierárquico e departamento como restrição opcional; e **Temporalidade**, tabela própria e versionada ligada à Classe, com prazos em meses ou anos, evento de início (encerramento do dossiê ou data do documento), Destinação, base legal e observação. O conceito é renomeado no código e no glossário porque a semântica muda: a classificação deixa de pertencer a um departamento e os prazos passam a ter histórico.

Alternativa descartada: manter `DocumentSeries` e só tornar `departamento_id` opcional. Ficaria um nome que contradiz o Plano de Classificação da spec RED/GED e prazos sem versão, o que impede saber qual regra valia quando um Documento foi avaliado.

## Consequences

- A instância ganha **Modo de uso** (RED/GED) na `Company`; no RED a Classe é opcional e a Temporalidade não existe para o usuário.
- Instâncias existentes migram em **GED**; Documentos sem série entram na fila Classificar documentos.
- Só **Classes folha** recebem Dossiês/Documentos e têm Temporalidade.
- Cada Documento **fica preso à versão da Temporalidade** vigente no encerramento do seu Dossiê; adotar uma versão nova é ato explícito na Avaliação, para que toda Eliminação seja rastreável à regra que a autorizou.
- Fase ganha **Permanente** e passa a um único `fase_desde`; o histórico de fases fica na auditoria.
