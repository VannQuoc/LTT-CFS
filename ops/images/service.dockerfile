FROM node:26.4.0-trixie-slim AS build
WORKDIR /workspace
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/ packages/
COPY services/ services/
COPY ops/images/migrate.mjs ./
ARG SERVICE
RUN case "$SERVICE" in sample|settings|gateway) ;; *) exit 1 ;; esac \
    && npx --yes pnpm@10.32.1 install --frozen-lockfile \
    && npx --yes pnpm@10.32.1 turbo run build --filter="@ltt/$SERVICE" \
    && npx --yes pnpm@10.32.1 --filter="@ltt/$SERVICE" deploy --prod --legacy /out \
    && rm -rf /out/src /out/test \
    && case "$SERVICE" in \
        sample|settings) cp -r "services/$SERVICE/src/db/migrations" /out/migrations \
            && cp migrate.mjs /out/ ;; \
        gateway) ;; \
    esac

FROM node:26.4.0-trixie-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends tini \
    && rm -rf /var/lib/apt/lists/*
ARG REVISION
LABEL org.opencontainers.image.revision=$REVISION
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/ ./
USER node
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main.js"]
