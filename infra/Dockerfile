FROM node:22-bookworm-slim
WORKDIR /srv/app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* && npm install --global pnpm@10.11.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY apps/web/package.json apps/web/
COPY infra/schema.prisma infra/
RUN pnpm install --frozen-lockfile && pnpm db:generate
COPY packages packages
COPY apps/api apps/api
COPY apps/worker apps/worker
COPY infra infra
RUN mkdir .pactline && chown node:node .pactline
USER node
ENV NODE_ENV=production PACT_STORAGE=postgres PACT_BIND=0.0.0.0
EXPOSE 3101
CMD ["node","--import","tsx","apps/api/server.ts"]
