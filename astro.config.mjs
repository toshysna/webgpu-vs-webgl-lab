import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
  site: 'https://toshysna.github.io',
  base: '/webgpu-vs-webgl-lab',
  integrations: [
    starlight({
  title: 'WebGL2 vs WebGPU Lab',
  customCss: ['./src/styles/lab-chrome.css'],
  components: {
    Header: './src/components/SiteHeader.astro',
  },
})
  ],
});