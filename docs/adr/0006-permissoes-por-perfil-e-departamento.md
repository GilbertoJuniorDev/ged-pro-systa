---
status: accepted
---

# Permissões por perfil e departamento, verificadas na API

As permissões passam a ser uma lista fixa no código, e o usuário só as recebe por perfis: no máximo um **perfil da empresa**, que vale para a instalação, e um **perfil do departamento** em cada departamento. Substituem os papéis Admin e Usuário, as permissões marcadas por pessoa e o cadastro de módulos e permissões pela tela, que permitia remover uma permissão usada pelo código. A regra que decide o acesso fica em um só módulo da API, com um espelho em SQL para as listas.

Alternativas descartadas:

- **Perfil "Administrador" por departamento**, como no desenho da Systa: quem administrasse só o RH poderia mudar usuários, Aparência e Modo de uso da empresa inteira.
- **Regras no banco (RLS)**, que a Systa cita como exemplo: duplicariam a regra que a API já precisa ter e exigiriam passar o usuário a cada conexão do pool.

## Consequences

- **Ninguém passa por cima da checagem.** Administrador é um perfil com permissões; ver todos os departamentos é uma delas, e acessar Sigilosos é outra, que nenhum perfil pronto tem.
- **Ninguém altera os próprios perfis nem concede o que não tem.** Por isso, só o Super Admin (Systa) altera o perfil Administrador e concede "Acessar sigilosos" pela primeira vez.
- O Super Admin continua fora dos perfis, reservado à Systa, e também não abre Sigilosos sem liberação.
- **Do modelo antigo ficou só a marca de Super Admin** (`users.super_admin`), ligada pela carga inicial de uma instalação nova. O papel, os módulos e as permissões cadastradas saíram do banco; a Auditoria guarda os nomes deles nos registros daquele tempo.
- Uma permissão nova exige versão nova do sistema; a empresa decide apenas quais perfis a têm.
- Um acesso ao banco que não passe pela API não é protegido por estas regras.
