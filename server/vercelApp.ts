import express from "express";
import { mountSharedApiMiddlewareAndRoutes } from "./coreApiRoutes.ts";

const app = express();
app.disable("x-powered-by");

// Mount shared hardened security headers, body limits, rate limiters, Live Class & AI APIs
mountSharedApiMiddlewareAndRoutes(app);

// Clean JSON 404 for unknown /api/* endpoints
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found" });
});

export default function handler(req: any, res: any) {
  return app(req, res);
}
