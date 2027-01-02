# Radar de pisos de banco · El Vendrell → Barcelona

Agente que vigila los portales inmobiliarios de bancos y *servicers* en España, se queda con las
viviendas en venta de la franja **Tarragona capital – Barcelona capital, hasta ~50 km hacia el interior**
(Tarragonès, Baix Penedès, Alt Camp, Alt Penedès, Garraf, Anoia, Baix Llobregat, Barcelona + L'Hospitalet, Vallès Occidental;
y como «zona límite» Conca de Barberà y Bages sur), detecta **altas nuevas, bajadas de precio y retiradas**,
avisa por **Telegram** y publica una **web unificada** (fotos, filtros, orden por precio / €/m²) en GitHub Pages.

Proyecto personal, independiente de cualquier otro repositorio.

## Fuentes cubiertas

| Portal | Quién hay detrás | Cómo se lee |
|---|---|---|
| Solvia | Intrum (ex Sabadell; absorbió Haya y Casaktua; comercializa Ibercaja) | API JSON interna (`/api/inmuebles/v2/buscarInmuebles` por municipio + `/api/inmuebles/v1/cercanos` por geolocalización para municipios grandes) |
| Aliseda | Anticipa/Blackstone (ex Santander/Popular; comercializa Sareb) | HTML renderizado en servidor (`/comprar-viviendas/cataluna/{provincia}?page=N`) |
| Servihabitat | CaixaBank / Lone Star (comercializa Kutxabank y Sareb) | HTML por comarca (`/es/venta/vivienda/{prov-comarca}?delta=20&start=N`) |
| Altamira | doValue (Santander, fondos, cesiones de remate) | API JSON (`/nodejs/getResultados`) |
| Hipoges | servicer (comercializa Sareb) | API JSON (`/api/assets/listing`) |
| Unicaja Inmuebles (GIA) | Unicaja | listado HTML por provincia (`busquedaHeader.do`) + ficha para precio y fotos |
| Bankinter | portal propio | tabla HTML (`ebk+inmuebles+listado?codProvincia=`) |

| fotocasa | portal generalista (Adevinta; misma base que habitaclia) | JSON embebido en la página de resultados, por comarca y con `maxPrice` en la URL; trae `isOccupied`, `isBareOwnership`, `isAuctioned`, `isRentedWithTenants` |
| pisos.com | portal generalista (Vocento) | tarjetas HTML `.ad-preview` + JSON‑LD, por comarca y con `hasta-${MAX_PRICE}` en la URL |

Todas las fuentes cubren **viviendas y terrenos** (categoría `cat: vivienda | terreno`).

### Reglas del catálogo (`src/rules.js`)

- **Precio máximo** el configurado en `MAX_PRICE` (hoy 200.000 €); sin precio publicado no entra.
- **Fuera:** ocupados, sin posesión, sin acceso/visita, subastas y cesiones de remate, situación especial, alquilados/en rentabilidad, nuda propiedad, usufructos, proindivisos, con incidencias, obra parada, sobre plano.
- **Terrenos:** solo suelo urbano / solares edificables.
- **Deduplicación:** mismo municipio + precio + superficie (±2 m²) + habitaciones → una sola ficha, con enlaces a los demás anuncios (`tambien`). Prioridad: bancos y servicers antes que portales.
- Tras cambiar reglas: `node scripts/rebaseline.js` (limpia el estado guardado y evita una avalancha de falsas altas).

Descartados tras comprobarlos (20‑sep‑2026): **Haya** (dominio dado de baja, stock en Solvia), **Casaktua** (redirige a Solvia),
**Anticipa** (solo corporativa; su stock es Aliseda), **Sareb** (no vende a particulares; solo inventario por municipio y remite a Aliseda/Hipoges/Servihabitat),
**Kutxabank** (su stock lo comercializa Servihabitat), **Ibercaja** (su stock lo comercializa Solvia), **BBVA** (vendió su inmobiliaria a Cerberus/Haya; hoy en Solvia),
**Abanca Inmobiliario** e **Ibercaja portal** (dominios sin resolver DNS), **Cajamar/Cimenta2** (sin stock en Cataluña).

Portales generalistas: fotocasa y pisos.com conectados. Habitaclia comparte anuncios con fotocasa (conector escrito, desactivado).
idealista, yaencontre, indomio y milanuncios bloquean el acceso automático (403); tucasa y thinkspain son legibles y quedan pendientes.

## Pendiente de los terrenos (sin IA)

`src/geo/pendiente.js` mide la altura del terreno en 4 puntos a 40 m de la ubicación del anuncio (modelo EU-DEM de 25 m, `api.opentopodata.org`, gratis y sin clave)
y guarda la pendiente en % y su grado: llano <3 %, suave 3-10 %, moderada 10-25 %, fuerte >25 %. Es aproximada y no se calcula para anuncios ubicados solo por municipio.
Se ejecuta en cada corrida; para hacerlo a mano: `node scripts/pendientes.js`.

## Análisis de terrenos con IA (opcional)

Para cada terreno del catálogo, `src/analisis/terrenos.js` envía hasta 4 fotos a Claude (modelo `claude-opus-5` por defecto) y guarda en el anuncio
una estimación estructurada: **pendiente** (llano / suave / moderada / fuerte), **dificultad de cimentación** (baja / media / alta),
**excavación** (hecha / parcial / no), estructuras visibles y una nota breve. Es una estimación visual orientativa, no un estudio geotécnico.

- Requiere `ANTHROPIC_API_KEY` (secret en GitHub Actions o `.env` en local). Sin clave, el paso se omite y el resto funciona igual.
- Solo se analizan terrenos nuevos (o cuyas fotos cambiaron); el resultado queda guardado. Tope por corrida: `ANALISIS_MAX` (120).
- Coste orientativo con Opus 5: unos 0,03‑0,05 € por terreno (4 fotos). Para abaratar: `ANALISIS_MODEL=claude-haiku-4-5` (≈5× más barato) o `ANALISIS_EFFORT=low`.
- Backlog completo de una vez: `node --env-file=.env scripts/analizar.js 5000`.

## Lado de la N-340 y geolocalización

`data/n340.json` guarda la traza de la N-340 / N-340a entre Tarragona y Barcelona (OpenStreetMap, Overpass). `src/geo/n340.js` clasifica cada anuncio
con coordenadas como **«entre la N-340 y el mar»** o **«interior»** (el mar queda al sureste de la traza en toda la zona). Los anuncios que llegan sin
coordenadas (Aliseda, Servihabitat, Unicaja, Bankinter) se geolocalizan por dirección con Nominatim (`src/geo/geocode.js`, 1 petición/s, tope
`GEOCODE_MAX` por corrida, 150); si la calle no resuelve se usa el centroide del municipio y la web lo marca como aproximado.
Backlog de una vez: `node scripts/geocodificar.js`.

## Cómo funciona

```
src/run.js            orquestador: baja fuentes → filtra zona → diff → historia → Telegram → web
src/zona.js           zona de interés (data/municipios.json: INE, comarca, centroide) y normalización de nombres
src/sources/*.js      un conector por portal; devuelven un esquema común
src/store.js          data/listings.json (estado), data/history.jsonl (eventos), data/runs.jsonl (log)
src/notify/telegram.js
src/site/build.js     genera docs/index.html + docs/listings.json (GitHub Pages)
```

Esquema de una vivienda: `src, id, url, title, type, muni, comarca, prov, price, priceOld, m2, rooms, baths, img, lat, lng, flags[], eur_m2, firstSeen, lastSeen, prevPrice, priceHistory[], removed`.

Las etiquetas de riesgo (`Sin posesión`, `Situación especial`, `REO`, `Cesión de remate`, `Llaves no disponibles`, `Subasta`)
se conservan tal cual las publica cada portal: son inmuebles ocupados o en proceso judicial, baratos pero con riesgo.

## Uso en local

```bash
npm install
node src/run.js --dry --only bankinter,altamira     # prueba sin guardar ni avisar
node src/run.js                                     # ejecución completa (~10 min por Solvia)
npm run serve                                       # ver la web en http://localhost:8080
```

Variables de entorno (opcional, para alertas): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `MAX_ALERTS` (por defecto 25).
Se pueden dejar en un archivo `.env` y cargar con `node --env-file=.env src/run.js`.

## Alertas al móvil (Telegram)

1. En Telegram, habla con **@BotFather** → `/newbot` → copia el *token*.
2. Escribe cualquier mensaje a tu bot nuevo y abre `https://api.telegram.org/bot<TOKEN>/getUpdates`: el `chat.id` que aparece es tu `TELEGRAM_CHAT_ID`.
3. Guarda ambos como *secrets* del repositorio (Settings → Secrets → Actions) o en `.env` para local.

Cada alta nueva llega con foto, precio, €/m², municipio, etiquetas de riesgo y enlace a la ficha. Las bajadas de precio llegan con el precio anterior y el %.

## Ejecución automática (GitHub Actions)

`.github/workflows/radar.yml` corre 4 veces al día, guarda `data/` y `docs/` en el propio repo y publica la web.
Activar **Settings → Pages → Deploy from branch → `main` /docs**. La web queda en `https://<usuario>.github.io/radar-pisos-banco/`.
Es instalable como app (PWA básica: «Añadir a pantalla de inicio»).

La primera carga (`data/listings.json`) es la foto del 20‑sep‑2026 marcada como `baseline`: no genera alertas; a partir de ahí todo lo nuevo sí.

## Ajustar la zona

Editar `data/municipios.json` (añadir/quitar municipios; el código INE es el que usa Solvia como `idPoblacion`).
Las comarcas cuyo nombre contiene «límite» se ocultan por defecto en la web y se pueden mostrar con un check.
Para Servihabitat hay que añadir además la comarca en `ZONAS` de `src/sources/servihabitat.js`.

## Roadmap

- [ ] Ficha ampliada por inmueble (descripción, todas las fotos, historial de precio) sin salir de la web.
- [ ] Mapa (Leaflet) con los inmuebles geolocalizados (Solvia, Altamira e Hipoges ya traen coordenadas).
- [ ] Scoring de oportunidad: €/m² frente a la mediana del municipio y descuento acumulado.
- [ ] Notificaciones push web (PWA) además de Telegram; app móvil nativa si hace falta.
- [ ] Más fuentes si aparecen (idealista/fotocasa «pro» de bancos como respaldo).
