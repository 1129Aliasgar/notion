# ==============================================================================
# Multi-Stage Dockerfile for the Notion y-websocket collaboration server
# ==============================================================================

FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/collab-server/package.json ./apps/collab-server/
COPY apps/shared/package.json ./apps/shared/
COPY apps/web/package.json ./apps/web/

RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

RUN npm run prisma:generate
RUN npm run build -w apps/shared
RUN npm run build -w apps/collab-server
RUN npm prune --omit=dev

FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=1234

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 collab

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/apps/shared/dist ./apps/shared/dist
COPY --from=builder /app/apps/shared/package.json ./apps/shared/package.json
COPY --from=builder /app/apps/collab-server/dist ./apps/collab-server/dist
COPY --from=builder /app/apps/collab-server/package.json ./apps/collab-server/package.json
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

RUN chown -R collab:nodejs /app
USER collab

EXPOSE 1234
CMD ["node", "apps/collab-server/dist/index.js"]
