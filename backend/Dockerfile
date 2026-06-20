# ── Build stage ──────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

# ── Production stage ─────────────────────────────────────────
FROM node:20-alpine

RUN addgroup -g 1001 -S nodejs && \
    adduser  -S sfts -u 1001 -G nodejs

WORKDIR /app

# Copy node_modules from builder
COPY --from=builder /app/node_modules ./node_modules

# Copy source
COPY --chown=sfts:nodejs . .

# Create uploads dir with proper ownership
RUN mkdir -p uploads && chown sfts:nodejs uploads

USER sfts

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://localhost:5000/health || exit 1

CMD ["node", "src/index.js"]
