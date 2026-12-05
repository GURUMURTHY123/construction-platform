# Build the API in one stage and run it in a smaller one, as a non-root user.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY shared/package.json shared/
COPY backend/package.json backend/
# The frontend workspace is listed in the root package.json, so its manifest must exist for `npm ci`.
COPY frontend/package.json frontend/
RUN npm ci --workspace @site/backend --workspace @site/shared --include-workspace-root
COPY shared shared
COPY backend backend
RUN npm run build -w @site/backend

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY shared/package.json shared/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev --workspace @site/backend --workspace @site/shared --include-workspace-root \
  && npm cache clean --force
COPY --from=build /app/backend/dist backend/dist
# Uploaded files live in a volume the app user can write to.
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/api/v1/health || exit 1
CMD ["node", "backend/dist/server.js"]
