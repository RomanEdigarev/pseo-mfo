FROM node:22-alpine AS base

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS db-tools
COPY . .

FROM db-tools AS builder
ARG MFO_DIR_MAX_WAVE=1
ENV MFO_DIR_MAX_WAVE=$MFO_DIR_MAX_WAVE
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM base AS runner
WORKDIR /app
ARG APP_RELEASE_SHA=unknown
ARG APP_BUILD_TIME=unknown
ARG MFO_DIR_MAX_WAVE=1
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV APP_RELEASE_SHA=$APP_RELEASE_SHA
ENV APP_BUILD_TIME=$APP_BUILD_TIME
ENV MFO_DIR_MAX_WAVE=$MFO_DIR_MAX_WAVE
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
CMD ["node", "server.js"]
