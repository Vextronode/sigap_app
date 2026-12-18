import { z } from "zod";

// Zod tidak mencoba Function(""), yang dilarang Content-Security-Policy tanpa 'unsafe-eval' (ADR-064).
z.config({ jitless: true });
