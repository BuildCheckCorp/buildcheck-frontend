# Stage 1: build static files.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Empty VITE_API_BASE = same origin (nginx proxies /api to the backend).
ARG VITE_API_BASE=""
ENV VITE_API_BASE=$VITE_API_BASE
RUN npm run build

# Stage 2: nginx with the built frontend. The nginx config and TLS certificates
# are provided by buildcheck-infra (mounted by docker compose).
FROM nginx:1.27-alpine AS web
RUN apk add --no-cache openssl
COPY --from=build /app/dist /usr/share/nginx/html
