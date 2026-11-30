// Imported first by main.tsx, before anything that loads zod (under the AI SDK). zod otherwise probes
// `Function("")` while the modules load, to compile its validators: the CSP blocks it (script-src 'self', no
// unsafe-eval) and zod falls back anyway, but every page load would show a CSP violation. zod reads this object
// when it loads (globalThis.__zod_globalConfig, zod 4), so the setting must exist before it.
const g = globalThis as { __zod_globalConfig?: Record<string, unknown> };
g.__zod_globalConfig = { ...g.__zod_globalConfig, jitless: true };

export {};
