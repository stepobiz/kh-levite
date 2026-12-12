# Strategy Catalog — Implementazioni

Questa pagina documenta le implementazioni concrete delle Strategy per ogni category.

---

# 1. NodeManualValueByUrlStrategy

## Category

`node_manual_value_by_url`

## Descrizione

Nodo di input che legge il proprio valore da un URL esterno ad ogni ciclo. Usato tipicamente come child di `out_thermostat` per fornire il setpoint, ma può essere usato per qualsiasi valore scalare da sistemi esterni (calendario Google, API BMS, sistema prenotazione, ecc.).

## Topologia

```
[ out_thermostat ]
    ├──► [ in_sensor ]                      (temperatura attuale)
    └──► [ node_manual_value_by_url ]       (setpoint da URL esterno)
```

È sempre una foglia — non ha child.

## Attributi richiesti

| Attributo | Tipo | Obbligatorio | Note |
| --- | --- | --- | --- |
| `setpoint_url` | string | **Sì** | URL che risponde con `{ "value": "21.5" }` |

## Implementazione

```typescript
calculateDesired(node: AuenNode): string {
  const url = node.attributes.find(a => a.code === 'setpoint_url')?.value;
  if (!url) return node.actual_value;
  try {
    const response = http.get(url);
    return String(response.data.value);
  } catch {
    return node.actual_value; // conservativo se URL non risponde
  }
}
updateActual(node: AuenNode): string | undefined { return node.desired_value; }
syncHardware(): 'NONE' { return 'NONE'; }
```

---

# 2. ThermostatStrategy

## Category

`out_thermostat`

## Descrizione

Confronta due child: un sensore (`in_sensor`) e un setpoint (`node_manual_value_by_url` o `node_manual_target`). Produce on/off con isteresi configurabile.

## Topologia

```
[ out_thermostat ]
    ├──► [ in_sensor ]                  (temperatura attuale)
    └──► [ node_manual_value_by_url ]   (setpoint)
         oppure [ node_manual_target ]
```

## Attributi

| Attributo | Tipo | Obbligatorio | Note |
| --- | --- | --- | --- |
| `hysteresis` | number | No | Default `0.5` gradi |

## Implementazione

```typescript
calculateDesired(node: AuenNode): string {
  const sensor = node.children.find(c => c.type.category === 'in_sensor');
  const setpoint = node.children.find(c =>
    c.type.category === 'node_manual_value_by_url' ||
    c.type.category === 'node_manual_target'
  );
  const currentTemp = parseFloat(sensor.actual_value);
  const targetTemp = parseFloat(setpoint.actual_value);
  const hysteresis = parseFloat(
    node.attributes.find(a => a.code === 'hysteresis')?.value ?? '0.5'
  );
  if (node.actual_value === '1') {
    return currentTemp > targetTemp + hysteresis ? '0' : '1';
  } else {
    return currentTemp < targetTemp - hysteresis ? '1' : '0';
  }
}
updateActual(node: AuenNode): string | undefined { return node.desired_value; }
syncHardware(): 'WRITE' { return 'WRITE'; }
```

---

# 3. ProxyMirrorStrategy

## Category

`proxy_mirror`

## Descrizione

Copia `actual_value` dal nodo sorgente (o `desired_value` se `evaluate_on_desired = true` oppure `delay_from_child_reference = desired`, vedi [Valore letto dai relè](#valore-letto-dai-relè--evaluate_on_desired)). Può avere `delay_from_child` — utile per pompe che devono aspettare che le valvole siano aperte prima di partire. `syncHardware` è dinamico — delega al nodo sorgente. Il delay è gestito dall'helper condiviso `delay-from-child.helper.ts` (vedi [logic-engine.md](logic-engine.md#gestione-del-delay--delay_from_child)).

## Topologia

```
[ out_logic_or "Linea sale stradali" ]
       ↑ source_node_id
[ proxy_mirror "Pompa Auditorium" ]  (delay_from_child: 10s)
[ proxy_mirror "Chiller" ]
```

## Attributi

| Attributo | Tipo | Obbligatorio | Note |
| --- | --- | --- | --- |
| `source_node_id` | auen_node | **Sì** | ID del nodo da cui copiare actual_value |
| `delay_from_child` | number | No | Secondi di attesa prima che `actual` segua `desired` |
| `delay_from_child_direction` | select (figlio di `delay_from_child`) | No | `both` (default) / `on` / `off` — transizioni a cui applicare il delay |
| `delay_from_child_reference` | select (figlio di `delay_from_child`) | No | `actual` (default) / `desired` — valore del sorgente da copiare |
| `evaluate_on_desired` | boolean | No | Default false. Se `true` copia il `desired_value` del sorgente, indipendentemente da `delay_from_child` |

## Implementazione

```typescript
calculateDesired(node: AuenNode, allNodes: AuenNode[]): string {
  const sourceId = node.attributes.find(a => a.code === 'source_node_id')?.value;
  if (!sourceId) return node.actual_value;
  const source = allNodes.find(n => n.id === parseInt(sourceId));
  return source ? referenceValue(node, source) : node.actual_value; // actual o desired del sorgente
}
updateActual(node: AuenNode): string | undefined {
  return actualAfterDelay(node); // delay_from_child + direction
}
syncHardware(node: AuenNode, allNodes: AuenNode[]): 'READ' | 'WRITE' | 'NONE' {
  const sourceId = node.attributes.find(a => a.code === 'source_node_id')?.value;
  if (!sourceId) return 'NONE';
  const source = allNodes.find(n => n.id === parseInt(sourceId));
  if (!source) return 'NONE';
  return StrategyFactory.get(source.type.category).syncHardware();
}
```

---

# 4. ProxyInverterStrategy

## Category

`proxy_inverter`

## Descrizione

Come `ProxyMirrorStrategy` ma inverte il valore. **Solo per nodi sorgente con** `value_type = 'boolean'`. Se il sorgente non è boolean: comportamento conservativo.

## Attributi

Stessi di `proxy_mirror`: `source_node_id` (obbligatorio), `delay_from_child`, `delay_from_child_direction`, `delay_from_child_reference` (opzionali). `evaluate_on_desired` **non** è associato a `proxy_inverter` (il tipo si chiama "Inverso", non "Relè"): la strategy lo rispetterebbe comunque, perché usa lo stesso helper `referenceValue`.

## Implementazione

```typescript
calculateDesired(node: AuenNode, allNodes: AuenNode[]): string {
  const sourceId = node.attributes.find(a => a.code === 'source_node_id')?.value;
  if (!sourceId) return node.actual_value;
  const source = allNodes.find(n => n.id === parseInt(sourceId));
  if (!source || source.type.value_type !== 'boolean') return node.actual_value;
  return referenceValue(node, source) === '1' ? '0' : '1';
}
// updateActual e syncHardware: identici a ProxyMirrorStrategy
```

---

# Valore letto dai relè — evaluate_on_desired

Attributo boolean (default `false`, non obbligatorio) associato ai tipi nodo "Relè": `proxy_mirror` (Relè copiante), `out_logic_or` (Relè comandato da OR), `out_logic_and` (Relè comandato da AND).

Di default un relè calcola il proprio `desired_value` dall'`actual_value` della sorgente (proxy) o dei figli (OR/AND, incluso il confronto con `thermal_trigger`). Con `evaluate_on_desired = true` lo calcola dal loro `desired_value`: il relè reagisce all'intenzione della sorgente/dei figli senza aspettare che questi abbiano applicato i propri ritardi.

La scelta è fatta dall'helper `referenceValue` in `delay-from-child.helper.ts`, usato da tutte le strategy relè:

```typescript
const useDesired = evaluate_on_desired === true || delay_from_child_reference === 'desired';
return useDesired ? source.desiredValue : source.actualValue;
```

Interazione con `delay_from_child`:

- `evaluate_on_desired` decide **quale valore** della sorgente/dei figli il relè legge in `calculateDesired`. Non richiede `delay_from_child` e non ne dipende.
- `delay_from_child` (con `delay_from_child_direction`) decide **quando** l'`actual_value` del relè segue il proprio `desired_value` (`updateActual`). Non è influenzato da `evaluate_on_desired`: il timer parte sempre da `desired_value_updated_at` del relè, che con `evaluate_on_desired = true` cambia prima (insieme al desired del figlio).
- `delay_from_child_reference = desired` (figlio di `delay_from_child`, quindi impostabile solo con un delay) ha lo stesso effetto sul valore letto. Le due impostazioni sono in OR: basta una delle due per leggere il desired. Con `evaluate_on_desired = true` il valore di `delay_from_child_reference` diventa irrilevante.
- Valori accettati come vero: `'1'` (quello scritto dalla UI) e `'true'`. Assente o qualsiasi altro valore → `false`.
