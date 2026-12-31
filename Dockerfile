FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production \
    PORT=8765 \
    DB=/data/rooms.json

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server.js ./
COPY public ./public

# rooms.json lives on a volume so games survive redeploys
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data

EXPOSE 8765
CMD ["node", "server.js"]
