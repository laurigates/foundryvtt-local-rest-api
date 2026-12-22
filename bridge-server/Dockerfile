# Node 24 is Active LTS (EOL 2028-04-30); CI tests 22.x and 24.x.
FROM node:24.24.0-alpine AS deps

WORKDIR /app

# Production dependencies only; the cache mount keeps rebuilds fast
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev

FROM node:24.24.0-alpine

LABEL org.opencontainers.image.source="https://github.com/laurigates/foundryvtt-local-rest-api" \
      org.opencontainers.image.description="Local REST API bridge server for FoundryVTT" \
      org.opencontainers.image.licenses="MIT"

ENV NODE_ENV=production

# The bridge runs on node alone. Dropping the package managers also drops their
# bundled dependencies, which the image scan would report; the upgrade picks up
# Alpine fixes newer than the base image.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules /opt/yarn-* \
       /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
       /usr/local/bin/yarn /usr/local/bin/yarnpkg

WORKDIR /app

# Application files and dependencies, owned by the unprivileged `node` user
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node . .

# Data directory for configuration
RUN mkdir -p /app/data && chown node:node /app/data

USER node

EXPOSE 3030

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3030/api/status', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) })"

CMD ["node", "server.js"]
