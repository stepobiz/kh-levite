# REST API — Modulo InfraModule

## Info applicazione — /api/info

| Metodo | Path | Request Body | Descrizione |
| --- | --- | --- | --- |
| GET | `/api/info` | — | Nome e versione dell'applicazione: `200 {"name": "kh-levite", "version": "<version di package.json>"}` |

La versione è letta a runtime da `package.json` (risalendo le cartelle dal file compilato), quindi coincide con quella del pacchetto sia in sviluppo sia nell'immagine Docker. La stessa versione è usata in Swagger (`/api-docs`).
