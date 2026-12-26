FROM node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS build

WORKDIR /app

COPY --from=ghcr.io/pnpm/pnpm:12.29.0@sha256:c1e1c5314d3d41c540c138073b33094f482ebbff3e8b6f80e3ad62157664377c /opt/pnpm/ /opt/pnpm/
ENV PATH="/opt/pnpm:${PATH}"

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY api/package.json ./api/package.json
COPY packages/core/package.json ./packages/core/package.json
COPY packages/font-fixtures/package.json ./packages/font-fixtures/package.json
COPY packages/registry-client/package.json ./packages/registry-client/package.json
COPY packages/registry/package.json ./packages/registry/package.json
COPY packages/telemetry/package.json ./packages/telemetry/package.json
COPY packages/api/package.json ./packages/api/package.json

RUN pnpm --filter 'api...' install --frozen-lockfile --ignore-scripts

COPY tsconfig.json ./
COPY packages/core ./packages/core
RUN pnpm --filter '@fontsource-utils/core' build
RUN pnpm --filter 'api' --prod deploy /app/deploy

COPY api ./api
COPY packages/telemetry/src ./packages/telemetry/src
COPY packages/registry/src/formats ./packages/registry/src/formats
COPY packages/registry/src/content.ts ./packages/registry/src/content.ts

RUN pnpm --filter 'api' container:build

FROM node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY --from=build /app/deploy/node_modules ./node_modules
COPY --from=build /app/api/container/dist ./container/dist

EXPOSE 3000

CMD ["node", "./container/dist/server.mjs"]
