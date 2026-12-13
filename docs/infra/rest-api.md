# REST API — Modulo InfraModule

## Info applicazione — /api/info

| Metodo | Path | Request Body | Descrizione |
| --- | --- | --- | --- |
| GET | `/api/info` | — | Nome e versione dell'applicazione: `200 {"name": "kh-levite", "version": "<version di package.json>"}` |

La versione è letta a runtime da `package.json` (risalendo le cartelle dal file compilato), quindi coincide con quella del pacchetto sia in sviluppo sia nell'immagine Docker. La stessa versione è usata in Swagger (`/api-docs`).

## Sezioni di configurazione — /api/cfg/sections

| Metodo | Path | Request Body | Descrizione |
| --- | --- | --- | --- |
| GET | `/api/cfg/sections` | — | Elenco sezioni con le relative configurazioni |
| POST | `/api/cfg/sections` | `SectionDto` | Crea una sezione |
| PATCH | `/api/cfg/sections/:id` | `SectionDto` | Aggiorna una sezione |
| DELETE | `/api/cfg/sections/:id` | — | Elimina una sezione; le configurazioni collegate non vengono cancellate ma scollegate (`sectionId` → `null`) |

Errori:

- `404` — `Section <id> not found` (PATCH, DELETE su id inesistente).
- `409` — `Section with code "<code>" already exists`: POST con un `code` già usato, oppure PATCH che assegna un `code` già usato da un'altra sezione (ripassare il `code` attuale della sezione stessa è consentito).

## Configurazioni — /api/cfg/configurations

| Metodo | Path | Request Body | Descrizione |
| --- | --- | --- | --- |
| GET | `/api/cfg/configurations?sectionId=<id>` | — | Elenco configurazioni, filtro opzionale per sezione |
| GET | `/api/cfg/configurations/:code` | — | Dettaglio configurazione |
| POST | `/api/cfg/configurations` | `ConfigurationDto` | Crea una configurazione (`code` obbligatorio) |
| PATCH | `/api/cfg/configurations/:code` | `ConfigurationDto` | Aggiorna una configurazione (il `code` non è modificabile) |
| DELETE | `/api/cfg/configurations/:code` | — | Elimina una configurazione |

Errori:

- `400` — `Section <id> not found`: POST o PATCH con `sectionId` valorizzato che non corrisponde a nessuna sezione (`sectionId` assente o `null` non viene verificato).
- `400` — `code is required for creation` e validazioni su `options` / `pattern` / `valText` per i tipi `select` e `json`.
- `404` — `Configuration <code> not found` (GET, PATCH, DELETE su code inesistente).
- `409` — `Configuration with code "<code>" already exists`: POST con un `code` già esistente.
