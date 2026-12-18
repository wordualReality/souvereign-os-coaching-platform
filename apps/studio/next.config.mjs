import path from "node:path";
import { fileURLToPath } from "node:url";

/** Arcava Studio: lokale, bedienbare App. Daten in data/store.json. */
export default {
  poweredByHeader: false,
  turbopack: { root: path.dirname(fileURLToPath(import.meta.url)) },
};
