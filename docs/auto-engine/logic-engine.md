# Logic Engine — ciclo di esecuzione

## Panoramica

Il Logic Engine è un **processo continuo** (loop while) che scorre tutti i nodi della rete e applica la Strategy corrispondente. Parte con `onModuleInit` e gira indefinitamente. Tra un ciclo e l'altro rispetta l'intervallo configurato in `autoengine.cycle_min_interval_ms`.

## Ciclo di esecuzione

```
Per ogni nodo in auen_node (con relations: type, parent, children, attributes)
ordinati in ordine topologico (foglie prima, radici ultime):

  strategy = StrategyFactory.get(node.type.category)

  ┌─ FASE 1: Calcolo del desired ────────────────────────────────┐
  │  nextDesired = strategy.calculateDesired(node)               │
  │  if nextDesired !== node.desired_value:                      │
  │      aggiorna desired_value e desired_value_updated_at       │
  └──────────────────────────────────────────────────────────────┘

  ┌─ FASE 2: Transizione a actual ───────────────────────────────┐
  │  if node.actual_value !== node.desired_value:                │
  │      nextActual = strategy.updateActual(node)                │
  │      if nextActual !== undefined:                            │
  │          aggiorna actual_value e actual_value_updated_at     │
  └──────────────────────────────────────────────────────────────┘
```

## Fase 1 — calculateDesired

La Strategy calcola cosa il nodo "vorrebbe" essere in base ai suoi child, parent, sorgente (proxy) o sistemi esterni. Il controllo `nextDesired !== node.desired_value` evita scritture inutili su DB e aggiorna `desired_value_updated_at` — necessario per i calcoli di delay nella fase 2.

## Fase 2 — updateActual

Il controllo `actual !== desired` è centralizzato nel Logic Engine. Le Strategy decidono solo se e quando la transizione può avvenire:

- **Transizione immediata** → `updateActual` ritorna `node.desired_value`
- **Transizione con delay** → controlla `desired_value_updated_at` vs `delay_from_child`: se il tempo trascorso è inferiore al delay, ritorna `undefined`
- **Transizione bloccata** → ritorna `undefined`

## Gestione del delay — delay_from_child

Disponibile per: `out_logic_or`, `out_logic_and`, `proxy_mirror`, `proxy_inverter`. La logica è in un unico helper condiviso dalle quattro strategy: `src/auto-engine/business/node-strategy/delay-from-child.helper.ts`.

| Attributo | Default | Significato |
| --- | --- | --- |
| `delay_from_child` | — | Secondi di attesa tra il cambio di `desired_value` e l'allineamento di `actual_value`. Assente, non numerico o `<= 0` → nessun delay |
| `delay_from_child_direction` (figlio) | `both` | `both` = delay su ON e OFF; `on` = solo transizioni verso `'1'`; `off` = solo verso `'0'`. Se il desired non è booleano (`'1'`/`'0'`, es. proxy_mirror che copia numeri) vale sempre `both` |
| `delay_from_child_reference` (figlio) | `actual` | Da quale stato dei figli (out_logic_or/and, incluso `thermal_trigger`) o del sorgente (proxy_*) il nodo calcola il proprio desired: `actual` = `actual_value`, `desired` = `desired_value` |

Il timer parte sempre da `desired_value_updated_at` del nodo.

Il valore letto da `calculateDesired` può essere il `desired_value` anche senza delay, con l'attributo indipendente `evaluate_on_desired` (boolean, default `false`, sui tipi `proxy_mirror`, `out_logic_or`, `out_logic_and`). `referenceValue` legge il desired se `evaluate_on_desired = true` **oppure** `delay_from_child_reference = desired`; altrimenti legge l'actual. `evaluate_on_desired` non tocca il timer del delay: cambia solo il momento in cui cambia il desired del nodo, e quindi `desired_value_updated_at` da cui il timer parte.

```typescript
// updateActual delle 4 strategy
return actualAfterDelay(node);

// calculateDesired: valore del figlio/sorgente secondo il reference
const value = referenceValue(node, child); // child.desiredValue se evaluate_on_desired o reference=desired, altrimenti child.actualValue
```

### Reference: actual vs desired

Con `actual` il padre "vede" il figlio cambiare solo quando il figlio ha applicato il suo eventuale delay: i ritardi si **sommano**. Con `desired` il padre segue l'intenzione del figlio: il suo `desired_value_updated_at` (e quindi il timer del delay) parte nello stesso ciclo in cui cambia il desired del figlio, e i ritardi **non si sommano**.

**Esempio:** valvola (figlio, `delay_from_child = 30`) sotto una pompa `out_logic_or` (padre, `delay_from_child = 10`). Al comando di accensione:

- pompa con `delay_from_child_reference = actual` → la valvola diventa `actual = 1` dopo 30s, la pompa cambia desired in quel momento e passa ON dopo altri 10s: **40s**;
- pompa con `delay_from_child_reference = desired` → la pompa cambia desired subito insieme alla valvola e passa ON dopo **10s**.

Con `delay_from_child_direction = on` la pompa ritarda solo l'accensione e si spegne subito; con `off` si accende subito e ritarda lo spegnimento.

> Ordine di valutazione: i figli sono processati prima dei padri nello stesso ciclo (vedi sotto), quindi il desired letto da un `out_logic_*` è già quello del ciclo corrente. Per i `proxy_*` il sorgente non è un discendente: se viene processato dopo il proxy, il proxy legge il valore del ciclo precedente (ritardo massimo di un ciclo), come già accade con `actual`.

## Aggiornamento manuale — node_manual_target

L'unico punto fuori dal ciclo in cui `actual_value` viene aggiornato è `setManualValue` — usato da `POST /api/auen/nodes/:id/value` per i nodi `node_manual_target`.

> `desired_value` e `actual_value` vengono sempre aggiornati insieme nella stessa operazione Prisma.

```typescript
setManualValue(id: number, value: string) {
  const now = new Date();
  return this.prisma.auenNode.update({
    where: { id },
    data: {
      desiredValue: value,
      desiredValueUpdatedAt: now,
      actualValue: value,
      actualValueUpdatedAt: now,
    },
    include: NODE_INCLUDE,
  });
}
```

## Ordine di esecuzione — ordinamento topologico

I nodi vengono processati dalle foglie verso la radice. Le foglie (`in_sensor`, `node_manual_target`, `node_manual_value_by_url`, `proxy_*` senza figli) vengono elaborate per prime, così quando un nodo `out_*` viene processato i valori dei suoi child sono già aggiornati nel ciclo corrente.

## Configurazioni

| Config | Default | Descrizione |
|---|---|---|
| `autoengine.enabled` | true | Se false il processo si mette in pausa (controlla ogni 5s) |
| `autoengine.cycle_min_interval_ms` | 1000 | Intervallo minimo tra cicli in ms |
| `autoengine.cycle_cooldown_ms` | 0 | Pausa fissa aggiuntiva post-ciclo in ms |

## Cosa NON fa il Logic Engine

- Non comunica con l'hardware — quello è compito di SyncEngine + IoT
- Non scrive `actual_value` sui nodi `in_sensor` — quei valori arrivano da SyncEngine
- Non gestisce errori di comunicazione hardware
