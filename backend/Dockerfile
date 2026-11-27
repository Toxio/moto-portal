FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
ENV CI=true
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
COPY backend/prisma backend/prisma
RUN npm ci --workspace backend --include=dev --no-audit --no-fund
COPY backend/src backend/src
COPY backend/tsconfig.json backend/tsconfig.json
RUN npm run build -w backend && mkdir -p backend/node_modules

FROM base AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 MEDIA_DIRECTORY=/var/lib/la-moto/media
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/backend/node_modules /app/backend/node_modules
COPY --from=build /app/backend/dist /app/backend/dist
COPY --from=build /app/backend/prisma /app/backend/prisma
COPY --from=build /app/backend/package.json /app/backend/package.json
COPY backend/scripts/bootstrap-admin.mjs /app/backend/scripts/bootstrap-admin.mjs
WORKDIR /app/backend
RUN mkdir -p .adminjs "$MEDIA_DIRECTORY" && chown -R node:node .adminjs "$MEDIA_DIRECTORY"
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health/ready',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
