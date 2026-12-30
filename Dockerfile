FROM oven/bun:1 AS base

# All deps stage
FROM base AS deps
WORKDIR /app
ADD package.json bun.lock ./
# @invadelol/ui is installed from its vendored build until it is on npm.
ADD vendor vendor
RUN bun install --frozen-lockfile

# Production only deps stage
FROM base AS production-deps
WORKDIR /app
ADD package.json bun.lock ./
ADD vendor vendor
RUN bun install --frozen-lockfile --production

# Build stage
FROM base AS build
WORKDIR /app
COPY --from=deps /app/node_modules /app/node_modules
ADD . .
RUN bun ace build

# Production stage
# Match the glibc native image dependency installed in the Bun stages.
FROM node:22.16.0-bookworm-slim
# ffmpeg encodes posted clips again smaller (app/services/clips/compression.ts).
RUN apt-get update && apt-get install -y --no-install-recommends fontconfig fonts-dejavu-core ffmpeg && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=production-deps /app/node_modules /app/node_modules
COPY --from=build /app/build /app
COPY --from=build /app/public /app/public
EXPOSE 8080
CMD ["node", "./bin/server.js"]