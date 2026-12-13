# REST API — Modulo IoT

## 4.1 Dispositivi — /api/iot/devices

| Metodo | Path | Request Body | Descrizione |
| --- | --- | --- | --- |
| GET | `/api/iot/devices` | — | Lista tutti i dispositivi, ognuno con `components` (e per ogni component i `linkedNodes`) |
| GET | `/api/iot/devices/:id` | — | Singolo dispositivo, con `components` e relativi `linkedNodes`. 404 `Device {id} not found` se inesistente |
| POST | `/api/iot/devices` | `DeviceDto` | Crea dispositivo |
| PATCH | `/api/iot/devices/:id` | `DeviceDto` | Aggiornamento parziale. 404 `Device {id} not found` se inesistente |
| DELETE | `/api/iot/devices/:id` | — | Elimina dispositivo (cascade: componenti e telemetria). I nodi AutoEngine collegati ai suoi componenti restano, con `iotComponentId = null`. 404 se inesistente |

## 4.2 Componenti — /api/iot/devices/:deviceId/components

Tutte le operazioni di scrittura e di dettaglio sui component sono scoped sotto il device. L'unico path non scoped è la lista flat in sola lettura `GET /api/iot/components` (vedi 4.2bis).

`GET`, `PATCH`, `DELETE` di `/:id` e `POST /:id/command` verificano che il component appartenga a `:deviceId`: se non esiste o appartiene a un altro device rispondono 404 `DeviceComponent {id} not found on device {deviceId}` senza modificare nulla. Gli endpoint di telemetria (`/:id/telemetry`, `/:id/telemetry/latest`) non fanno questa verifica.

| Metodo | Path | Request Body | Descrizione |
| --- | --- | --- | --- |
| GET | `/api/iot/devices/:deviceId/components` | — | Lista componenti del device |
| POST | `/api/iot/devices/:deviceId/components` | `DeviceComponentDto` | Crea componente nel device |
| GET | `/api/iot/devices/:deviceId/components/:id` | — | Singolo componente. 404 se inesistente o di un altro device |
| PATCH | `/api/iot/devices/:deviceId/components/:id` | `DeviceComponentDto` | Aggiornamento parziale. 404 se inesistente o di un altro device |
| DELETE | `/api/iot/devices/:deviceId/components/:id` | — | Elimina componente (cascade: telemetria). I nodi AutoEngine collegati restano, con `iotComponentId = null`. 404 se inesistente o di un altro device (nessuna cancellazione) |
| GET | `/api/iot/devices/:deviceId/components/:id/telemetry?limit=N` | — | Log telemetria (default 100, `createdAt DESC`) |
| GET | `/api/iot/devices/:deviceId/components/:id/telemetry/latest` | — | Ultimo log — usare per conoscere lo stato attuale del component |
| POST | `/api/iot/devices/:deviceId/components/:id/command` | `CommandDto` | Imposta un comando pendente sul component; restituisce il `DeviceComponentDto` aggiornato. 404 se inesistente o di un altro device |

Tutte le risposte che restituiscono componenti usano `DeviceComponentDto` con `device` e `linkedNodes` popolati.

### Cancellazione e nodi AutoEngine collegati

La cancellazione di un component (o di un device, per tutti i suoi component) sgancia i nodi AutoEngine che lo referenziano: `iotComponentId` diventa `null`, il nodo non viene cancellato. Lo sgancio avviene prima della delete: se fallisce, la delete non viene eseguita.

Per avvisare l'utente prima della cancellazione, i nodi collegati sono in `linkedNodes` (`{ id, code, description }[]`) di ogni component, disponibile in:

- `GET /api/iot/devices` e `GET /api/iot/devices/:id` → `components[].linkedNodes`
- `GET /api/iot/devices/:deviceId/components[/:id]` e `GET /api/iot/components` → `linkedNodes`

## 4.2bis Componenti (lista flat) — /api/iot/components

| Metodo | Path | Descrizione |
| --- | --- | --- |
| GET | `/api/iot/components` | Tutti i componenti di tutti i device, in sola lettura. Ogni elemento è un `DeviceComponentDto` che include `device` (`DeviceDto` con `params`) e `linkedNodes` (nodi AutoEngine collegati, `{ id, code, description }[]`) |

## 4.3 Telemetria globale — /api/iot/telemetry-logs

| Metodo | Path | Descrizione |
| --- | --- | --- |
| GET | `/api/iot/telemetry-logs?limit=N` | Log di tutti i componenti, ordinati `createdAt DESC`. `limit` opzionale: se assente restituisce tutti i log |
| GET | `/api/iot/telemetry-logs/:id` | Singolo log. 404 `TelemetryLog {id} not found` se inesistente |

## 4.3bis Driver — /api/iot/drivers

| Metodo | Path | Descrizione |
| --- | --- | --- |
| GET | `/api/iot/drivers` | Driver disponibili nel `driverRegistry`, con `deviceParams` — usato dal form "Nuovo Device" per sapere quali campi mostrare in base al driver scelto |

## 4.4 DTO

### DeviceDto

Usato sia per POST (creazione) che per PATCH (aggiornamento parziale).

| Campo | Tipo | Obbligatorio | Note |
| --- | --- | --- | --- |
| `deviceName` | string | No | |
| `driver` | string | No | Chiave nel driverRegistry (es. `shelly-http`, `sonoff-diy`) |
| `params` | `{key, value}[]` | No | Parametri richiesti dal driver scelto (es. `ipAddress`) — vedi `GET /api/iot/drivers` per sapere quali servono per ogni driver |
| `components` | `DeviceComponentDto[]` | — | Sola lettura, presente nelle risposte: componenti del device con `linkedNodes` (senza `device`). Ignorato in POST/PATCH |

### DeviceComponentDto

Usato sia per POST che per PATCH. Il `deviceId` in input viene ignorato — viene ricavato dal path.

Campi di input:

| Campo | Tipo | Obbligatorio | Note |
| --- | --- | --- | --- |
| `componentName` | string | No | |
| `hardwareAddress` | string | No | Es. ID switch Shelly |

Campi aggiuntivi in output:

| Campo | Tipo | Note |
| --- | --- | --- |
| `id` | number | |
| `deviceId` | number | FK → IotDevice |
| `createdAt` | datetime | |
| `device` | `DeviceDto` | Device di appartenenza, con `params` |
| `linkedNodes` | `{ id, code, description }[]` | Sola lettura: nodi AutoEngine collegati al component (0..N). `code` e `description` possono essere `null` |

> `nextValue` e `nextValueUpdatedAt` sono campi interni — non compaiono mai nei DTO. Vedi [next-value.md](next-value.md).

### TelemetryLogDto

Solo output — mai usato come input.

| Campo | Tipo | Note |
| --- | --- | --- |
| `id` | number | |
| `componentId` | number | FK → IotDeviceComponent |
| `value` | string | Valore letto o scritto |
| `direction` | string | `READ` oppure `WRITE` |
| `createdAt` | datetime | |

### CommandDto

Solo input — usato per `POST /command`.

| Campo | Tipo | Obbligatorio | Note |
| --- | --- | --- | --- |
| `value` | string | **Sì** | Valore da impostare come comando pendente |
