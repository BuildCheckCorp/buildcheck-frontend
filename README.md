# buildcheck-frontend

Web UI of **BuildCheck** (React + TypeScript + Vite). The same build is served by nginx
and loaded by the Electron client from `buildcheck-desktop`.

```bash
npm install
npm run dev      # dev server on http://localhost:5173, proxies /api to VITE_DEV_API
npm test         # vitest
npm run build    # static files in dist/
```
