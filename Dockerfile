# Last Ember - one container, many separate sessions (gateway.js). See README "Hosting".
# Node 22 is the oldest line still getting security fixes (20 went end-of-life in April 2026)
FROM node:22-alpine
ENV NODE_ENV=production DATA_DIR=/data PORT=4500
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js gateway.js run.js ./
COPY public ./public
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 4500
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||4500)+'/healthz',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "gateway.js"]
