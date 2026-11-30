# Stage 1: the web page (web/). Static files only; the Python image serves them at / (server.py, WEB_DIR).
FROM node:24-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY pyproject.toml ./
COPY lorekeeper ./lorekeeper
RUN pip install .
COPY eval ./eval
# l'Arbitro reads only its pack: no docs/ or data/ in the image, nothing mounted for the rules
COPY rules_data ./rules_data
COPY --from=web /web/dist ./web/dist

RUN useradd --system --no-create-home lorekeeper && mkdir /cache && chown lorekeeper /cache
USER lorekeeper

# The vault is mounted read-only at /vault and the keyword index lives in memory. The only file written is the
# optional vector cache in /cache (mount a volume there; without one, vectors are recomputed at each start).
# Embeddings come from EMBED_URL (an Ollama-compatible /api/embed): the host, a sidecar, or "off".
ENV VAULT_PATH=/vault HOST=0.0.0.0 PORT=8090 DISCLOSURE=full EMBED_CACHE=/cache/vectors.sqlite WEB_DIR=/app/web/dist \
    RULES_PACK=/app/rules_data/rules-pack.it.json
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8090/health').status==200 else 1)"
CMD ["python", "-m", "lorekeeper"]
