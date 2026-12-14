import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// base './' = relative paths, so the app works at https://<account>.github.io/<repo>/ and anywhere else.
export default defineConfig({ base: './', plugins: [preact()] });
