import { index, route, type RouteConfig } from '@react-router/dev/routes'

/** Tutti gli indirizzi del sito. Le pagine pre-generate sono elencate in react-router.config.ts. */
export default [
  index('routes/landing.tsx'), // /            landing pubblica (SEO)
  route('accedi', 'routes/accedi.tsx'), // /accedi      landing + finestra di accesso
  route('registrati', 'routes/registrati.tsx'), // /registrati  landing + finestra di registrazione
  route('termini', 'routes/termini.tsx'), // /termini     pagine legali pubbliche: servono a chi si registra
  route('privacy', 'routes/privacy.tsx'), // /privacy
  route('cookie', 'routes/cookie.tsx'), // /cookie
  route('app/*', 'routes/app.tsx'), // /app         area di gioco, solo dopo l'accesso
  route('backoffice/accedi', 'routes/backoffice-accedi.tsx'), // /backoffice/accedi  accesso degli amministratori
  route('backoffice/*', 'routes/backoffice.tsx'), // /backoffice  gestione del gioco, solo amministratori
] satisfies RouteConfig
