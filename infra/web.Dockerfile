FROM node:22-bookworm-slim
WORKDIR /srv/app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* && npm install --global pnpm@10.11.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY apps/web/package.json apps/web/
COPY infra/schema.prisma infra/
RUN pnpm install --frozen-lockfile && pnpm db:generate
COPY packages packages
COPY apps apps
COPY infra/migrations infra/migrations
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build && mkdir -p .pactline && chown -R node:node .pactline apps/web/.next
USER node
ENV NODE_ENV=production PACT_STORAGE=postgres PORT=3100
EXPOSE 3100
CMD ["sh","-c","exec node node_modules/next/dist/bin/next start apps/web -H 0.0.0.0 -p \"$PORT\""]
