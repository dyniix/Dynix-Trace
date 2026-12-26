import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  // Bound to the loopback interface explicitly: the default "localhost"
  // binding resolves to IPv6 only on this machine, so http://127.0.0.1:5175
  // was refused. The dev server must never be exposed to the network.
  server: { port: 5175, strictPort: true, host: "127.0.0.1" },
});
