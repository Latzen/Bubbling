import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Das Spiel wird als eine einzige index.html gebaut. Sie läuft von jedem Webserver
// und lässt sich ohne weitere Dateien weitergeben.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
});
