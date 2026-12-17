# syntax=docker/dockerfile:1
# HAMZZA LAW — single-container demo image (API + web on one port).
# The web app talks to the API server-side, so the browser only ever hits this one port.
FROM node:20-bookworm-slim AS base
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      postgresql-client ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --include-workspace-root
COPY tsconfig*.json ./
COPY database ./database
COPY scripts ./scripts
COPY apps/api ./apps/api
COPY apps/web ./apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate --schema database/schema/schema.prisma \
 && npm --workspace apps/api run build \
 && npm --workspace apps/web run build
RUN npm prune --omit=dev && npm install --no-save tsx@4.19.2

FROM base AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    API_PORT=4000 \
    DOCUMENT_STORAGE_DIR=/tmp/documents \
    REMINDER_WORKER=off
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/apps/api ./apps/api
COPY --from=build /app/apps/web ./apps/web
COPY --from=build /app/database ./database
COPY --from=build /app/scripts ./scripts
COPY docker/entrypoint-demo.sh /usr/local/bin/entrypoint-demo.sh
RUN chmod +x /usr/local/bin/entrypoint-demo.sh && mkdir -p /tmp/documents
EXPOSE 3000
CMD ["/usr/local/bin/entrypoint-demo.sh"]

# build trigger: 2026-12-17T15:33Z
