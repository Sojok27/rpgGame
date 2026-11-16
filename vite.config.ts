import { defineConfig } from "vite";

export default defineConfig({
    server: {
        host: "127.0.0.1",
        port: 47311,
        strictPort: true
    },
    preview: {
        host: "127.0.0.1",
        port: 47312,
        strictPort: true
    }
});
