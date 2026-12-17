# syntax=docker/dockerfile:1
# HAMZZA LAW — API (NestJS + Prisma)
#
# الصورة فيها الأدوات اللي الشغل الفعلي محتاجها: psql لتطبيق المايغريشن،
# Tesseract بالعربي والإنجليزي للمسح الضوئي، وpdftoppm لتحويل صفحات الـPDF صور.
FROM node:20-bookworm-slim AS base
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      postgresql-client \
      tesseract-ocr tesseract-ocr-ara tesseract-ocr-eng \
      poppler-utils \
      ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && tesseract --list-langs | grep -qx ara \
    && tesseract --list-langs | grep -qx eng

# ---------- بناء ----------
FROM base AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --include-workspace-root
COPY tsconfig*.json ./
COPY database ./database
COPY scripts ./scripts
COPY apps/api ./apps/api
RUN npx prisma generate --schema database/schema/schema.prisma \
    && npm --workspace apps/api run build \
    && npm prune --omit=dev \
    && npm install --no-save tsx@4.19.2

# ---------- تشغيل ----------
FROM base AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=4000 \
    DOCUMENT_STORAGE_DIR=/data/documents \
    TESSDATA_PREFIX=/usr/share/tesseract-ocr/5/tessdata
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/apps/api ./apps/api
COPY --from=build /app/database ./database
COPY --from=build /app/scripts ./scripts
COPY docker/entrypoint-api.sh /usr/local/bin/entrypoint-api.sh
RUN chmod +x /usr/local/bin/entrypoint-api.sh && mkdir -p /data/documents && useradd -m -u 10001 hamzza && chown -R hamzza:hamzza /data /app
USER hamzza
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/local/bin/entrypoint-api.sh"]
