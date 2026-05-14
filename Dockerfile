# syntax=docker/dockerfile:1.7

# ─────────────────────────────────────────────────────────────────
# Stage 1 — deps: instala TODAS as deps (incl. devDependencies)
# ─────────────────────────────────────────────────────────────────
FROM node:22-alpine AS deps
WORKDIR /app
ENV NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false

# Cache de deps: copia somente manifests primeiro.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --include=dev

# ─────────────────────────────────────────────────────────────────
# Stage 2 — build: compila TypeScript
# ─────────────────────────────────────────────────────────────────
FROM node:22-alpine AS build
WORKDIR /app
ENV NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY public ./public

RUN npm run build && \
    npm prune --omit=dev

# ─────────────────────────────────────────────────────────────────
# Stage 3 — runtime: imagem mínima de produção
# ─────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runtime
WORKDIR /app

# dumb-init evita zombie processes e propaga SIGTERM corretamente.
RUN apk add --no-cache dumb-init tini && \
    addgroup -S app -g 1001 && \
    adduser -S app -G app -u 1001 && \
    mkdir -p /var/lib/fiscal/uploads /app/migrations && \
    chown -R app:app /var/lib/fiscal /app

ENV NODE_ENV=production \
    PORT=3000 \
    NODE_OPTIONS="--enable-source-maps --max-old-space-size=400"

COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/dist ./dist
COPY --chown=app:app package.json ./
COPY --chown=app:app public ./public
COPY --chown=app:app migrations ./migrations

USER app
EXPOSE 3000

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/server/main.js"]

# ─────────────────────────────────────────────────────────────────
# Stage alternativo — dev: hot-reload via tsx watch
# Uso: docker build --target dev -t fiscal-dev .
# ─────────────────────────────────────────────────────────────────
FROM node:22-alpine AS dev
WORKDIR /app
ENV NODE_ENV=development \
    PORT=3000

RUN apk add --no-cache dumb-init

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY . .

EXPOSE 3000
ENTRYPOINT ["dumb-init", "--"]
CMD ["npm", "run", "dev"]
