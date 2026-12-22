/**
 * Loads the optional `.env` in the repository root; real environment variables win.
 * (`node --watch` crashes on --env-file-if-exists when the file is missing.)
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../../.env', import.meta.url));
if (fs.existsSync(file)) process.loadEnvFile(file);
