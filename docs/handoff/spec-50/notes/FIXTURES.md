# Slot fixtures

`bash $S/slot.sh <a|b> run node $S/fixtures/seed.mjs` (the slot's API must be up and the admin login working).

- Everything goes through the HTTP API. Re-running creates only what is missing (looked up by name, code or e-mail) and prints `{"criados":N,...totals}`; a second run prints `criados: 0`.
- Refuses (exit 2) unless DATABASE_URL is `ged_slot_a|b` on localhost, the API is that slot's port and the admin is `visual@ged.local`.
- Switches GED -> RED through `PATCH /modo-uso` to create items without Classe or department, then restores the mode it found, even on error. Do not run it at the same time as the visual check.
- After `slot.sh <slot> resetdb`, start the API, wait for the login to succeed and run it again.
- The API accepts 5 logins per minute (fixed, not affected by THROTTLE_LIMIT). Each seed run and each visual run uses one.

## What it creates
- Company, subscription (50 GB), 5 Tipos documentais, one address path (Prédio Sede > ... > Caixa 041).
- Departments FIN, RH, JUR (JUR has a long name on purpose). No icon or colour.
- Non-admin user `maria.slot@ged.local` / `Usuario-Slot-2026!`: VIEWER, departments FIN and RH, can create/edit/delete documents and manage Dossiês and Arquivos.
- Plano: 010 and 020 (parents); 010.1, 010.2 (RH only), 020.1 with Temporalidade; 020.2 (JUR only) without it.
- 4 Arquivos, one of them without Dossiês (`Arquivo sem dossiês`).
- 16 Dossiês, one without Classe (`Convênio estadual sem classificação`), one outside any Arquivo.
- 44 Documentos, enough to paginate at 20 per page:

| Case | Name |
| --- | --- |
| Expired (6) | `Nota fiscal 0001`-`0004`, `Assentamento funcional 1`, `Documento sem departamento 1` |
| Valid, with Validade | `Nota fiscal 0005`-`0008` |
| Avulso without Classe (4) | `Avulso sem Classe 1`-`4` |
| No department, so also no Classe (3) | `Documento sem departamento 1`-`3` |
| Avulso with Classe | `Ofício avulso 1`-`5` |
| Restrito (12) / Sigiloso (1) | every 5th Nota fiscal, Assentamentos, ... / `Parecer sigiloso sobre sindicância` |
| Ready for transfer | Notas fiscais multiple of 3 and `Ofício avulso 1`-`2` (old document date) |
| Very long name | `Contrato de prestação de serviços continuados...` |
| Trash | `Documento enviado por engano` |
| Deletion awaiting approval | `Ofício avulso 5` (GED only; asked by the admin, so another user must decide) |

Nothing is in Fase Intermediária or Permanente, and no Dossiê or Arquivo is closed: do that through the API in your own test if you need it, or extend the script.
