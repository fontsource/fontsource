FROM node:26.15.0-bookworm-slim AS build

WORKDIR /app

RUN npm install --global pnpm@12.29.0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY api/package.json ./api/package.json
COPY packages/core/package.json ./packages/core/package.json
COPY packages/font-fixtures/package.json ./packages/font-fixtures/package.json
COPY packages/registry-client/package.json ./packages/registry-client/package.json
COPY packages/registry/package.json ./packages/registry/package.json
COPY packages/api/package.json ./packages/api/package.json

RUN pnpm --filter 'api...' install --frozen-lockfile

COPY tsconfig.json ./
COPY packages/core ./packages/core
RUN pnpm --filter '@fontsource-utils/core' build
RUN pnpm --filter 'api' --prod deploy /app/deploy

COPY api ./api
COPY packages/registry/src/formats ./packages/registry/src/formats
COPY packages/registry/src/content.ts ./packages/registry/src/content.ts

RUN pnpm --filter 'api' container:build

FROM node:26.15.0-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY --from=build /app/deploy/node_modules ./node_modules
COPY --from=build /app/api/container/dist ./container/dist

EXPOSE 3000

CMD ["node", "./container/dist/server.mjs"]
