# Self-hosting image (production target is GitHub Pages; this is the same static site in a container).
# Stage 1 builds with the pinned Node and pnpm; stage 2 serves the static files from an unprivileged nginx:
# no sources, no node_modules, no root user (BUG-135).
#
# Build context: the REPO ROOT (the pnpm workspace: root manifests + apps/web + packages/*).
# Ignore rules: apps/web/Dockerfile.dockerignore (an allowlist).
#   docker build -f apps/web/Dockerfile --build-arg VITE_SITE_URL=https://www.example.com -t fateboard .
#   docker run --rm -p 8080:8080 fateboard        # http://localhost:8080

FROM node:26.13.0-slim AS build
WORKDIR /repo

# pnpm at the exact version the root package.json pins (Node 25+ no longer bundles corepack)
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
RUN npm install --global --no-fund --no-update-notifier "$(node -p "require('./package.json').packageManager")"

# Download every locked package from the lockfile alone: this layer is cached until pnpm-lock.yaml changes,
# not on every source edit.
RUN pnpm fetch

# Install the web app and the workspace packages it uses, offline from the fetched store.
# --ignore-scripts: no husky git hooks and no native test-only builds (canvas) inside the image.
COPY apps/web/ apps/web/
COPY packages/ packages/
RUN pnpm install --offline --frozen-lockfile --ignore-scripts --filter "fateboard..."

# Public build-time config (see apps/web/.env.example); VITE_SITE_URL is required, the build fails without it
ARG VITE_SITE_URL
ARG VITE_GA_ID=
ENV VITE_SITE_URL=${VITE_SITE_URL} \
    VITE_GA_ID=${VITE_GA_ID}
RUN pnpm --filter fateboard run build

FROM nginxinc/nginx-unprivileged:1.31.7-alpine AS serve
COPY apps/web/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
# the base image already runs as the unprivileged `nginx` user and listens on 8080
EXPOSE 8080
