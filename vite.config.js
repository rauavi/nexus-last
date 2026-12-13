import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite config.
// - The React plugin enables JSX and fast refresh during development.
// - manualChunks splits the large 3D libraries into their own file so the
//   browser can cache them separately from our (frequently changing) game code.
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          r3f: ['@react-three/fiber', '@react-three/drei', '@react-three/postprocessing'],
        },
      },
    },
  },
});
