import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

// https://astro.build/config
import mdx from "@astrojs/mdx";
import solid from "@astrojs/solid-js";

// https://astro.build/config
export default defineConfig({
  integrations: [mdx(), solid()],
  vite: {
    plugins: [tailwindcss()],
  },
});
