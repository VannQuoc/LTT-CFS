FROM node:26.4.0-bookworm-slim AS install
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /smoke
RUN npm install --no-save --no-package-lock \
    'https://github.com/uNetworking/uWebSockets.js/archive/refs/tags/v20.72.0.tar.gz' \
    sharp@0.34.5 argon2@0.44.0 onnxruntime-node@1.23.2

FROM node:26.4.0-bookworm-slim
WORKDIR /smoke
COPY --from=install --chown=node:node /smoke/node_modules ./node_modules
COPY --chown=node:node ops/images/native-smoke.mjs ./
USER node
CMD ["node", "native-smoke.mjs"]
