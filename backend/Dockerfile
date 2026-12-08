FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=builder /app/dist ./dist
COPY migrations ./migrations
EXPOSE 4000
CMD ["sh", "-c", "node dist/migrate.js && ([ \"$AUTO_SEED\" = \"true\" ] && node dist/seed.js || true) && node dist/index.js"]
