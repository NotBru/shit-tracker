// Bundles the TUI for Node with the web app's own modules (app/src): its views (native/core.js), data, maths and
// sync, unchanged. Only the TUI's runtime deps and Node's own modules stay outside the bundle.
import { fileURLToPath } from 'node:url'
import react from '../app/node_modules/@vitejs/plugin-react/dist/index.js'

// (A plain object: vite itself is the web app's, in ../app/node_modules.)
export default {
  plugins: [react()],
  define: { __BUILT_AT__: JSON.stringify(new Date().toISOString()) },
  // The TUI's own imports of the app's packages: the app's copies (one Dexie, the one its db.js uses).
  resolve: { alias: [{ find: /^dexie$/, replacement: fileURLToPath(new URL('../app/node_modules/dexie/import-wrapper-prod.mjs', import.meta.url)) }] },
  ssr: { noExternal: true, external: ['fake-indexeddb', 'string-width', '@napi-rs/canvas'] },
  build: {
    ssr: true,
    outDir: 'dist',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { input: { main: 'src/main.js', engine: 'src/engine.js' }, output: { entryFileNames: '[name].mjs', chunkFileNames: '[name].mjs' } },
  },
  logLevel: 'warn',
}
