# Build the static app on the build machine's own platform, then serve it with an unprivileged nginx.
# The image only contains the example data: mount a folder with your btc_ledger.sql (+ altcoin_ledger.sql,
# config.json, coins.json) to /usr/share/nginx/html/data. See docs/DEPLOY.md.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
