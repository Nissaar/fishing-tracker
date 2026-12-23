FROM node:26-alpine

# Install Python, pip, and curl for healthchecks (and pull Alpine security patches)
RUN apk upgrade --no-cache && apk add --no-cache python3 py3-pip curl

WORKDIR /app

ENV NODE_ENV=production
ENV NODE_OPTIONS=--no-network-family-autoselection

# Copy package files
COPY package*.json ./

# Install exactly what the lockfile pins, without dev tooling, then strip npm/yarn
# from the runtime image (their bundled tar/promzard are unused at runtime).
RUN npm ci --omit=dev \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn*

# Copy Python requirements and install
COPY requirements.txt ./
RUN pip3 install --no-cache-dir -r requirements.txt --break-system-packages

# Copy application code
COPY . .

# Run as the unprivileged user the node image ships with; it only needs to
# write its own logs
RUN mkdir -p logs && chown -R node:node logs

# The commit this image was built from: the release tag on Sentry events
# (image.yml passes it; empty for local builds). After the COPY, so it only
# adds a tiny layer.
ARG GIT_SHA=
ENV SENTRY_RELEASE=${GIT_SHA}
USER node

EXPOSE 5000

CMD ["node", "src/server.js"]
