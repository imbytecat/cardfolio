import { z } from 'zod'

// The server's Content-Security-Policy forbids eval. Without `jitless`, Zod probes `new Function`
// whenever it builds an object schema, and the browser reports each probe as a violation.
// Imported first in main.tsx so it runs before any schema is created.
z.config({ jitless: true })
