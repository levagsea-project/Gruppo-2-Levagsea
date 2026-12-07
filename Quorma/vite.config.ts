import path from 'node:path'
import { reactRouter } from '@react-router/dev/vite'
import { defineConfig, loadEnv, type ProxyOptions } from 'vite'

// Indirizzi delle API: il browser chiama tutto con un prefisso, che il proxy toglie prima di inoltrare.
//   /api/decks, /api/matches, …          → backend (docker compose, porta 8080): /decks, /matches, …
//   /assistant/api/tools, /assistant/health → servizio degli assistenti (porta 8090): /api/tools, /health
//   tutto il resto                        → i file del sito (pagine, immagini, ritratti /avatars/*.webp)
// Un endpoint nuovo del backend funziona subito, senza toccare nessuna lista. In produzione fa lo stesso Caddy
// (deploy/, build con VITE_API_URL=/api). Il backend ha il CORS solo per le origini di cors.allowed-origins: togliendo
// Origin e Referer la richiesta diventa "stesso sito" e funziona su qualsiasi porta, anche con "npm run preview" (4173).
const strip = (prefix: string, target: string): ProxyOptions => ({
  target,
  changeOrigin: true,
  rewrite: (p) => p.slice(prefix.length) || '/',
  configure: (proxy) => {
    proxy.on('proxyReq', (req) => {
      req.removeHeader('origin')
      req.removeHeader('referer')
    })
  },
})

// I messaggi d'errore (src/lib/api.ts) e i nomi di carte e abilità nella battaglia (src/lib/battleNames.ts) vengono da
// QUORMA-backend-engine/data: la cartella è fuori dal progetto, quindi va permessa esplicitamente al server di sviluppo.
const GAME_DATA_DIR = path.resolve(import.meta.dirname, '../QUORMA-backend-engine/data')

// La chat dell'Arbitro (pagina Regole) usa il bot del servizio degli assistenti così com'è: i suoi moduli stanno in
// QUORMA-backend-engine/assistants/web/src e Quorma li importa, disegnando solo l'interfaccia. Le librerie che quei
// moduli usano (AI SDK, assistant-ui) sono installate in Quorma: dedupe le fa cercare qui, non accanto ai loro file.
const ASSISTANT_BOT_DIR = path.resolve(import.meta.dirname, '../QUORMA-backend-engine/assistants/web/src')
const ASSISTANT_BOT_DEPS = [
  'ai',
  '@ai-sdk/anthropic',
  '@ai-sdk/google',
  '@ai-sdk/openai',
  '@ai-sdk/openai-compatible',
  '@assistant-ui/react',
  '@assistant-ui/react-markdown',
  'remark-gfm',
  'react',
  'react-dom',
]

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = {
    '/api': strip('/api', env.BACKEND_URL || 'http://localhost:8080'),
    '/assistant': strip('/assistant', env.ASSISTANT_URL || 'http://localhost:8090'),
  }

  return {
    plugins: [reactRouter()],
    resolve: { dedupe: ASSISTANT_BOT_DEPS },
    server: { proxy, fs: { allow: [import.meta.dirname, GAME_DATA_DIR, ASSISTANT_BOT_DIR] } },
    preview: { proxy },
  }
})
