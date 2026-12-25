# syntax=docker/dockerfile:1.7
#   docker build -f apps/web/Dockerfile -t touchgrass-web .
FROM public.ecr.aws/docker/library/node:22.21.1-bookworm-slim AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY packages ./packages
COPY apps/web ./apps/web
# Railway passes service variables to the build only when declared here. NEXT_PUBLIC_* are baked into the
# browser bundle at build time; SENTRY_AUTH_TOKEN uploads source maps and stays in this build stage (D-241).
# .next is copied whole after `deploy` (which already copied it without .next/node_modules; a plain cp would nest
# a second copy at .next/.next). `-L` resolves Turbopack's links from .next/node_modules into the monorepo's
# node_modules (Sentry's server runtime injection), so `next start` finds them in /app.
ARG NEXT_PUBLIC_SENTRY_DSN NEXT_PUBLIC_WEB_URL NEXT_PUBLIC_PLAY_STORE_URL NEXT_PUBLIC_APP_STORE_URL SENTRY_AUTH_TOKEN
RUN pnpm install --frozen-lockfile --filter @touchgrass/web... \
 && pnpm --filter @touchgrass/shared build \
 && pnpm --filter @touchgrass/web build \
 && pnpm --filter @touchgrass/web deploy --prod --legacy /out \
 && rm -rf /out/.next && cp -rL apps/web/.next /out/.next \
 && mkdir -p /out/public && cp -r apps/web/public/. /out/public/

FROM public.ecr.aws/docker/library/node:22.21.1-bookworm-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /out ./
# The image optimizer caches resized images under .next/cache; the server runs as `node`, so it must own .next
# (otherwise every /_next/image request re-encodes the image and logs EACCES; caught by Sentry, D-241).
RUN mkdir -p .next/cache && chown -R node:node .next
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start", "--port", "3000"]
