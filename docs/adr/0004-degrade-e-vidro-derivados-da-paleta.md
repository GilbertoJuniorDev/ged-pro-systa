---
status: accepted
---

# Degradê e vidro derivados da Paleta; marca Systa como padrão

A identidade visual da Systa (fundo em degradê roxo e magenta, cartões de vidro, barra lateral violeta-escura) entra como **valor padrão da Paleta**, e não como cores fixas. O admin continua podendo trocar a Paleta, e degradê, vidro e barra lateral são calculados a partir dela pelo mesmo mecanismo de tokens semânticos do [ADR 0002](0002-tokens-semanticos-paleta-tema.md), que este complementa. A especificação RED/GED v1.0 pedia o vocabulário do Systa Design System (`bg-card`, `glass`); mantemos `background`/`surface` e acrescentamos tokens próprios para degradê, vidro e barra lateral.

Alternativas descartadas: fixar as cores da Systa e retirar a Paleta (mais simples e fiel à marca, mas tira do assinante uma função que ele já usa) e adotar o vocabulário do Systa Design System (já rejeitado no ADR 0002, e o pacote não existe neste repositório).

## Consequences

- **O degradê vai da primária para a secundária da Paleta.** Onde houver texto sobre ele, a ponta é escurecida até atingir 4,5:1. Com a Paleta padrão, o magenta puro (`#E6339F`) só aparece em áreas sem texto, porque branco sobre ele dá 3,93:1.
- **A barra lateral é escura nos dois Temas.** Ela tem tokens próprios e não acompanha `surface`; é a única área da interface em que o Tema do usuário não muda a luminosidade.
- **Vidro não é universal.** Tabelas, listas e formulários longos ficam em fundo sólido, por leitura e desempenho. Sem suporte a desfoque, ou com transparência reduzida no sistema operacional, o vidro vira superfície sólida.
- **O contraste do vidro é medido no pior caso**, com o texto sobre o ponto do degradê que menos o favorece.
- **Instâncias que ainda usam as três cores padrão antigas migram para as novas**; Paletas personalizadas não mudam.
- **O Tema inicial passa a ser claro** para quem nunca escolheu.
