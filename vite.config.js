import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    base: './',
    assetsInclude: ['**/*.glb'],
    plugins: standalone ? [viteSingleFile({ removeViteModuleLoader: true })] : [],
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      watch: { ignored: ['**/.tmp/**', '**/research/**', '**/.edge-profile*/**'] },
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true,
    },
    build: {
      target: 'es2020',
      outDir: standalone ? 'dist-standalone' : 'dist',
      emptyOutDir: true,
      cssCodeSplit: false,
      assetsInlineLimit: 100_000_000,
      chunkSizeWarningLimit: 6000,
      sourcemap: false,
    },
  };
});
