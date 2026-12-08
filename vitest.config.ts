import { defineConfig } from "vitest/config";

// OneDrive stores files as reparse points; Vite's native (Rust) resolver treats them like symlinks and fails
// ("Cannot find module") unless symlink resolution is skipped. The same bug hits this config file itself,
// so `npm test` loads it with Node (--configLoader native) instead of Vite's bundler.
export default defineConfig({ resolve: { preserveSymlinks: true } });
