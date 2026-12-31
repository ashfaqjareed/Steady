import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import pkg from './package.json' with { type: 'json' }

// Strict Content-Security-Policy for the production build only (Vite's dev server injects inline code).
const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "frame-src 'none'",
].join('; ')

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'steady-csp',
      apply: 'build',
      transformIndexHtml: (html) =>
        html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${csp}" />`),
    },
  ],
  define: { __VERSION__: JSON.stringify(process.env.STEADY_VERSION ?? pkg.version) },
  server: { host: true },
})
