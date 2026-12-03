FROM node:26.4.0-trixie-slim AS build
WORKDIR /workspace
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/ packages/
COPY apps/web/ apps/web/
RUN npx --yes pnpm@10.32.1 --filter '@ltt/web...' install --frozen-lockfile \
    && npx --yes pnpm@10.32.1 --filter '@ltt/web...' run build \
    && cp -r apps/web/.next/static apps/web/.next/standalone/apps/web/.next/ \
    && if [ -d apps/web/public ]; then cp -r apps/web/public apps/web/.next/standalone/apps/web/; fi

FROM node:26.4.0-trixie-slim AS runtime
RUN apt-get update \
    && apt-get upgrade -y \
    && apt-get install -y --no-install-recommends tini \
    && rm -rf /var/lib/apt/lists/* /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/pnpm \
        /usr/local/bin/pnpx /usr/local/bin/yarn /usr/local/bin/yarnpkg
ARG REVISION
LABEL org.opencontainers.image.revision=$REVISION
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /workspace/apps/web/.next/standalone/ ./
USER node
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "apps/web/server.js"]
