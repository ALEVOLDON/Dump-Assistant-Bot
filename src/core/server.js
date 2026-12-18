const express = require("express");
const cors = require("cors");
const path = require("path");
const { logger } = require("./logger");
const createApiRouter = require("../routes/api");

function startServer({ config, state, posts, bot }) {
  const app = express();
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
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

  // Логирование всех запросов для отладки
  app.use((req, res, next) => {
    logger.info(`[Web] ${req.method} ${req.url}`);
    next();
  });

  // Раздача скомпилированного фронтенда из website/dist
  const distPath = path.join(process.cwd(), "website", "dist");
  app.use(express.static(distPath));

  // Маршрут для Web App
  app.get("/app", (req, res) => {
    res.sendFile(path.join(distPath, "app.html"));
  });

  // Health-check для сервера
  app.get("/api/health", (req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  // Настройка API маршрутов
  const apiRouter = createApiRouter({ config, state, posts, bot });
  app.use("/api", apiRouter);

  // 404 JSON для неизвестных API-маршрутов
  app.use("/api", (req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Возвращаем index.html (лендинг) на все остальные неопознанные GET-запросы
  app.use((req, res, next) => {
    if (req.method === "GET") {
      return res.sendFile(path.join(distPath, "index.html"));
    }
    next();
  });

  const server = app.listen(config.port, () => {
    logger.info(`✓ Web server started on port ${config.port}`);
  });

  return server;
}

module.exports = { startServer };
