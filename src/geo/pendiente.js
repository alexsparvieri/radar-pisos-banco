// Pendiente del terreno a partir de un modelo de elevación (EU-DEM 25 m, vía api.opentopodata.org). No usa IA ni clave.
// Se mide la altura en 4 puntos a 40 m de la ubicación del anuncio (N, S, E, O) y se calcula la inclinación.
// Es APROXIMADA: depende de que la ubicación publicada sea buena. Los anuncios ubicados solo por municipio no se miden.
// Límites del servicio público: 100 puntos por petición, 1 petición/s, 1000 peticiones/día.
import { http, sleep } from '../http.js';

const API = 'https://api.opentopodata.org/v1/eudem25m?locations=';
const D = 40; // metros desde el centro
const POR_PETICION = 25; // terrenos por petición (4 puntos cada uno)

export const clasificar = (pct) => (pct < 3 ? 'llano' : pct < 10 ? 'suave' : pct < 25 ? 'moderada' : 'fuerte');

const firma = (l) => `${(+l.lat).toFixed(5)},${(+l.lng).toFixed(5)}`;

function puntos(l) {
  const lat = +l.lat, lng = +l.lng;
  const dLat = D / 111320, dLng = D / (111320 * Math.cos((lat * Math.PI) / 180));
  return [[lat + dLat, lng], [lat - dLat, lng], [lat, lng + dLng], [lat, lng - dLng]];
}

/** Calcula la pendiente de los terrenos que aún no la tienen (o cambiaron de ubicación). Devuelve cuántos cambiaron. */
export async function calcularPendientes(listings, { max = parseInt(process.env.PENDIENTE_MAX || '6000', 10), log = console.log } = {}) {
  let cambios = 0;
  const pendientes = [];
  for (const l of Object.values(listings)) {
    if (l.removed || l.cat !== 'terreno') continue;
    const medible = l.lat != null && l.lng != null && l.geo !== 'municipio';
    if (!medible) { if (l.relieve) { delete l.relieve; cambios++; } continue; }
    if (l.relieve?.firma !== firma(l)) pendientes.push(l);
  }
  const lote = pendientes.slice(0, max);
  let ok = 0, fallosSeguidos = 0;
  for (let i = 0; i < lote.length && fallosSeguidos < 3; i += POR_PETICION) {
    const grupo = lote.slice(i, i + POR_PETICION);
    const locs = grupo.flatMap(puntos).map(([a, b]) => `${a.toFixed(6)},${b.toFixed(6)}`).join('|');
    try {
      const { results } = await http(API + locs, { json: true });
      grupo.forEach((l, k) => {
        const [n, s, e, o] = results.slice(k * 4, k * 4 + 4).map((r) => r.elevation);
        // sin dato (fuera de cobertura o en el mar): se guarda sin pendiente para no volver a pedirlo
        if ([n, s, e, o].some((z) => z == null)) l.relieve = { firma: firma(l) };
        else {
          const pct = Math.round((Math.hypot(e - o, n - s) / (2 * D)) * 1000) / 10;
          l.relieve = { pct, pendiente: clasificar(pct), firma: firma(l) };
        }
        ok++; cambios++;
      });
      fallosSeguidos = 0;
    } catch (e) {
      fallosSeguidos++;
      log(`[pendiente] ${e.message.slice(0, 120)}`);
    }
    await sleep(1100);
  }
  if (lote.length) log(`[pendiente] terrenos medidos: ${ok}/${lote.length}`);
  return cambios;
}
