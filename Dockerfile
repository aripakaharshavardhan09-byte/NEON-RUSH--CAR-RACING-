FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY vite.config.js ./
COPY client ./client
COPY server ./server
RUN npm run build && mkdir /data && chown node:node /data
USER node
ENV NODE_ENV=production DB_PATH=/data/arena.sqlite PORT=3000
EXPOSE 3000
CMD ["node","server/server.js"]
