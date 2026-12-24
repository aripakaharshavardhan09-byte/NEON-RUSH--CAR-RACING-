FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY vite.config.js ./
COPY shared ./shared
COPY client ./client
COPY server ./server
COPY db ./db
RUN npm run build && mkdir -p /data && chown node:node /data
USER node
ENV NODE_ENV=production DB_PATH=/data/arena.sqlite PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/server.js"]
