import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8'));
let gitSha = 'dev';
try {
  gitSha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
} catch {
  gitSha = Date.now().toString(36).slice(-6);
}
const appVersion = `${pkg.version}+${gitSha}`;

function versionManifestPlugin() {
  return {
    name: 'alibi-version-manifest',
    writeBundle(options: { dir?: string }) {
      const outDir = options.dir || path.resolve(rootDir, 'dist');
      const payload = JSON.stringify(
        { version: appVersion, builtAt: new Date().toISOString() },
        null,
        2
      );
      fs.writeFileSync(path.join(outDir, 'version.json'), payload, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), versionManifestPlugin()],
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
