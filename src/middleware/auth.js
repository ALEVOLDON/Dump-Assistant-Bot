const crypto = require("crypto");
const { logger } = require("../core/logger");

function createAuthMiddleware({ config }) {
  return function authMiddleware(req, res, next) {
    // Разрешаем обход авторизации ТОЛЬКО при явном флаге BYPASS_INIT_DATA_AUTH=true и НЕ в production
    if (process.env.NODE_ENV !== "production" && process.env.BYPASS_INIT_DATA_AUTH === "true") {
      logger.warn("⚠️  ВНИМАНИЕ: Авторизация WebApp отключена через BYPASS_INIT_DATA_AUTH=true");
      req.user = { id: config.ownerUserIds[0] || 0, username: "dev_admin" };
      return next();
    }

    const initDataStr = req.headers["x-telegram-init-data"];
    if (!initDataStr) {
      return res.status(401).json({ error: "Missing authorization headers" });
    }

    try {
      const params = new URLSearchParams(initDataStr);
      const hash = params.get("hash");
      if (!hash) {
        return res.status(401).json({ error: "Unauthorized: Missing hash" });
      }

      if (!config.telegramBotToken) {
        return res.status(500).json({ error: "Server auth is not configured" });
      }

      // Проверка срока действия данных (24 часа и не в будущем)
      const authDate = Number(params.get("auth_date"));
      const nowSec = Date.now() / 1000;
      if (!Number.isFinite(authDate) || authDate <= 0 || nowSec - authDate > 86400 || authDate > nowSec + 300) {
        return res.status(401).json({ error: "Unauthorized: Outdated auth session" });
      }

      // Формирование dataCheckString
      const keys = Array.from(params.keys()).filter((k) => k !== "hash").sort();
      const dataCheckString = keys.map((k) => `${k}=${params.get(k)}`).join("\n");

      // Расчет хэша по алгоритму Telegram
      const secretKey = crypto
        .createHmac("sha256", "WebAppData")
        .update(config.telegramBotToken)
        .digest();

      const calculatedHash = crypto
        .createHmac("sha256", secretKey)
        .update(dataCheckString)
        .digest("hex");

      const calculatedBuf = Buffer.from(calculatedHash, "utf8");
      const providedBuf = Buffer.from(hash, "utf8");
      if (calculatedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(calculatedBuf, providedBuf)) {
        return res.status(401).json({ error: "Unauthorized: Hash mismatch" });
      }

      // Извлекаем пользователя из initData
      const userJSON = params.get("user");
      if (!userJSON) {
        return res.status(401).json({ error: "Unauthorized: Missing user info" });
      }

      const user = JSON.parse(userJSON);
      if (!user || typeof user !== "object" || typeof user.id !== "number") {
        return res.status(401).json({ error: "Unauthorized: Invalid user info" });
      }

      // Проверяем, является ли пользователь владельцем (или есть ли в списке разрешенных)
      const isOwner = config.ownerUserIds.includes(user.id);
      if (!isOwner) {
        return res.status(403).json({ error: "Forbidden: Not an owner" });
      }

      req.user = user;
      next();
    } catch (error) {
      logger.error("[AuthMiddleware] Validation error:", error);
      return res.status(401).json({ error: "Unauthorized: Validation failed" });
    }
  };
}

module.exports = { createAuthMiddleware };
