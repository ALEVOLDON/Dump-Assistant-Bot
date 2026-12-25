const fs = require("fs");
const express = require("express");
const cors = require("cors");
const path = require("path");
const { logger } = require("./logger");
const createApiRouter = require("../routes/api");

function createApp({ config, state, posts, bot }) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  if (process.env.NODE_ENV !== "production") {
    app.use(cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) || origin === "https://web.telegram.org") {
          return cb(null, true);
        }
        return cb(null, false);
      }
    }));
  }
  app.use(express.json({ limit: "256kb" }));

  // Log request method and path without query parameters
  app.use((req, res, next) => {
    logger.info(`[Web] ${req.method} ${req.path}`);
    next();
  });

  // Serve built frontend from website/dist
  const distPath = path.join(process.cwd(), "website", "dist");
  const appHtmlPath = path.join(distPath, "app.html");
  const indexHtmlPath = path.join(distPath, "index.html");
  app.use(express.static(distPath));

  // Web App route
  app.get("/app", (req, res) => {
    if (!fs.existsSync(appHtmlPath)) {
      return res.status(503).type("text/plain").send("Web App bundle not built. Run: npm run build-site");
    }
    return res.sendFile(appHtmlPath);
  });

  // Health-check endpoint
  app.get("/api/health", (req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  // API routes
  const apiRouter = createApiRouter({ config, state, posts, bot });
  app.use("/api", apiRouter);

  // 404 JSON for unknown API routes
  app.use("/api", (req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Fallback to index.html for all other GET requests
  app.use((req, res, next) => {
    if (req.method === "GET") {
      if (!fs.existsSync(indexHtmlPath)) {
        return res.status(404).type("text/plain").send("Site bundle not built. Run: npm run build-site");
      }
      return res.sendFile(indexHtmlPath);
    }
    next();
  });

  // Express error handler (malformed JSON, payload too large, unexpected errors)
  app.use((err, req, res, _next) => {
    if (err?.type === "entity.parse.failed" || (err instanceof SyntaxError && err.status === 400)) {
      return res.status(400).json({ error: "Invalid JSON payload" });
    }
    if (err?.type === "entity.too.large" || err?.status === 413) {
      return res.status(413).json({ error: "Payload too large" });
    }
    logger.error("[Web] Unhandled Express error:", err?.message || err);
    if (req.path.startsWith("/api")) {
      return res.status(err?.status || 500).json({ error: "Internal server error" });
    }
    return res.status(err?.status || 500).type("text/plain").send("Internal server error");
  });

  return app;
}

function startServer({ config, state, posts, bot }) {
  const app = createApp({ config, state, posts, bot });

  const server = app.listen(config.port, () => {
    logger.info(`✓ Web server started on port ${config.port}`);
  });

  server.on("error", (err) => {
    logger.error(`[Web] Server error on port ${config.port}: ${err.message}`);
  });

  return server;
}

module.exports = { createApp, startServer };
