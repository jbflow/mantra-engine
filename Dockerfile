FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
COPY src ./src
COPY tsconfig.json ./
COPY tests ./tests

RUN git config --global --add url.https://github.com/.insteadOf ssh://git@github.com/ \
    && git config --global --add url.https://github.com/.insteadOf git@github.com: \
    && npm ci

CMD ["sh", "-c", "npm test && npm run build"]
