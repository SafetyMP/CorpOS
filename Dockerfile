FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS manifests
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/core/package.json ./packages/core/
COPY packages/mcp-knowledge/package.json ./packages/mcp-knowledge/
COPY apps/api/package.json ./apps/api/
COPY apps/console/package.json ./apps/console/
RUN corepack prepare npm@11.17.0 --activate

FROM manifests AS build
RUN corepack npm ci --include=dev
COPY packages ./packages
COPY apps ./apps
COPY tsconfig*.json ./
RUN corepack npm run build

FROM manifests AS production
RUN corepack npm ci --omit=dev && mkdir -p /state/data

# Keep workspace-local dependencies alongside the hoisted modules. Only the
# SQLite directory needs to be writable by the non-root runtime.
FROM alpine:3.25.0@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc AS runtime
# Match the pinned Node image's musl and C++ runtime, without its build tools.
RUN apk add --no-cache libstdc++=15.2.0-r9 libgcc=15.2.0-r9
COPY --from=manifests /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=production /app/node_modules ./node_modules
COPY --from=production /app/packages ./packages
COPY --from=production /app/apps ./apps
COPY --from=build /app/packages/core/dist ./packages/core/dist
COPY --from=build /app/packages/mcp-knowledge/dist ./packages/mcp-knowledge/dist
COPY --from=build /app/apps/console/dist ./apps/console/dist
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY docs/aibom.json ./docs/aibom.json
WORKDIR /app/apps/api
COPY --from=production --chown=65532:65532 /state/ ./
ENV NODE_ENV=production PORT=3000
USER 65532:65532
EXPOSE 3000
CMD ["node", "dist/index.js"]
