// Calcula la pendiente de los terrenos que aún no la tienen y regenera la web. No necesita clave.
//   node scripts/pendientes.js
import { loadListings, saveListings } from '../src/store.js';
import { calcularPendientes } from '../src/geo/pendiente.js';
import { buildSite } from '../src/site/build.js';

const L = loadListings();
if (await calcularPendientes(L)) { saveListings(L); buildSite(L); }
