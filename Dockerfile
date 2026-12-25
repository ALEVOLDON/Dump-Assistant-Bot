# --- Stage 1: Build the website ---
FROM node:22-alpine AS website-builder
WORKDIR /build/website
COPY website/package*.json ./
RUN npm ci
COPY website/ ./
RUN npm run build

# --- Stage 2: Main application ---
FROM node:22-alpine
WORKDIR /app

RUN apk add --no-cache ffmpeg git

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY prompts ./prompts

# Copy the built website from stage 1
COPY --from=website-builder /build/website/dist ./website/dist

RUN mkdir -p data && chown -R node:node /app/data

ENV NODE_ENV=production
EXPOSE 3001

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/index.js"]