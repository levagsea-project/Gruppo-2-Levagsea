# Caddy with the frontend's production build inside. Build context: the repository root (deploy/caddy.yaml),
# because Quorma imports files from QUORMA-backend-engine/data at build time. What the context may hold is in
# caddy.Dockerfile.dockerignore, next to this file.

FROM node:22-alpine AS web
WORKDIR /build
COPY Quorma/package.json Quorma/package-lock.json Quorma/
RUN cd Quorma && npm ci
COPY QUORMA-backend-engine/data QUORMA-backend-engine/data
# the Arbitro chat in the rules page uses the assistants' bot as it is (Quorma imports these modules)
COPY QUORMA-backend-engine/assistants/web/src QUORMA-backend-engine/assistants/web/src
COPY Quorma Quorma
# Every API call goes to /api (Caddy strips it); VITE_SITE_URL writes the canonical URL and the sitemap.
ARG VITE_SITE_URL=
ENV VITE_API_URL=/api \
    VITE_SITE_URL=${VITE_SITE_URL}
RUN cd Quorma && npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=web /build/Quorma/build/client /srv
