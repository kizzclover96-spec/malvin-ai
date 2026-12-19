import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'

// Serve development recognition files from their canonical sources. A production
// build may remove generated public copies while this server remains running.
function recognitionAssets() {
  const assets = {
    'models/face_landmarker.task': ['src/studio/security/assets/face_landmarker.task', 'application/octet-stream'],
    'synthetic-id.svg': ['src/studio/security/mav-profiles/synthetic/synthetic-id.svg', 'image/svg+xml'],
    'templates/demo-logo.svg': ['src/studio/security/mav-profiles/synthetic/demo-logo.svg', 'image/svg+xml'],
    'templates/demo-emblem.svg': ['src/studio/security/mav-profiles/synthetic/demo-emblem.svg', 'image/svg+xml'],
  }
  for (const name of ['vision_wasm_internal', 'vision_wasm_module_internal']) {
    assets['wasm/' + name + '.js'] = ['node_modules/@mediapipe/tasks-vision/wasm/' + name + '.js', 'text/javascript']
    assets['wasm/' + name + '.wasm'] = ['node_modules/@mediapipe/tasks-vision/wasm/' + name + '.wasm', 'application/wasm']
  }
  return {
    name: 'local-recognition-assets',
    configureServer(server) {
      server.middlewares.use('/mss-recognition', async (req, res) => {
        const key = new URL(req.url, 'http://localhost').pathname.slice(1)
        const asset = Object.hasOwn(assets, key) ? assets[key] : undefined
        if (!asset) { res.statusCode = 404; res.end('Recognition asset unavailable'); return }
        try {
          const file = path.resolve(server.config.root, asset[0])
          const info = await stat(file)
          res.setHeader('Content-Type', asset[1])
          res.setHeader('Content-Length', info.size)
          res.setHeader('Cache-Control', 'no-store')
          const stream = createReadStream(file)
          stream.on('error', () => res.destroy())
          stream.pipe(res)
        } catch { res.statusCode = 503; res.end('Local recognition asset could not be loaded') }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), recognitionAssets(), {
    name: 'studio-local-edge-only',
    apply: 'serve',
    configResolved(config) {
      // The local router validates the Firebase token. This marker is not a credential.
      config.env.VITE_SUPABASE_URL = 'http://127.0.0.1:3101'
      config.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'local-browser-routing'
      delete config.env.VITE_SUPABASE_ANON_KEY
    },
  }],
  resolve: {
    alias: {
      react: path.resolve('./node_modules/react'),
      'react-dom': path.resolve('./node_modules/react-dom'),
      // Map 'firebase/auth' and 'firebase/app' directly to their ESM versions
      'firebase/app': path.resolve(__dirname, 'node_modules/firebase/app/dist/index.mjs'),
      'firebase/auth': path.resolve(__dirname, 'node_modules/firebase/auth/dist/index.mjs'),
    },
  },
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
  },
  build: {
    commonjsOptions: {
      include: [/node_modules/],
    },
  },
})
