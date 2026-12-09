# RARS web UI

React + TypeScript + [shadcn/ui](https://ui.shadcn.com) front end for the RARS simulator.
The simulation itself is the unchanged Java code; `rars.web.WebServer` exposes it as a small JSON API
(`/api/assemble`, `/api/run`, `/api/step`, …) and serves the built UI.

```bash
npm install
npm run build      # outputs web/dist, served by the Java server
npm run dev        # vite dev server on :5173, proxying /api to the Java server on :8080
```
