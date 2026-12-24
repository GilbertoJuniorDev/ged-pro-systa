---
status: accepted
---

# Uma instalação por empresa

Cada empresa contratante tem a própria instalação do GED Pro, com banco e Storage próprios. A especificação da Systa (premissa P6) supõe um SaaS em que várias empresas dividem a mesma instância. Mantivemos a instalação separada porque o código já nasceu assim (`company` e `subscription` aceitam uma só linha) e porque o isolamento entre empresas fica garantido pela infraestrutura, sem depender de cada consulta filtrar a empresa certa.

Alternativa descartada: SaaS compartilhado, com a empresa identificada em todas as tabelas. Baratearia a operação com muitos clientes, mas exigiria reescrever o modelo de dados e todas as regras de acesso.

## Consequences

- Não existe "empresa" nas regras de acesso: um perfil da empresa vale para a instalação inteira.
- **Instalar em banco vazio é o caminho de todo cliente novo.** O que o sistema precisa para funcionar, como os perfis prontos, vem das migrations, e não de carga manual.
- Publicar uma versão significa atualizar cada instalação.
- Um console da Systa que reúna vários clientes precisará ser outra aplicação, que converse com cada instalação.
