FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY platform ./platform
COPY src/config ./src/config
COPY src/utils/ApiError.js src/utils/params.js src/utils/response.js ./src/utils/
COPY src/middlewares/errorHandler.js src/middlewares/access.js ./src/middlewares/
COPY finance-api ./finance-api
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 5002
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:5002/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "finance-api/src/server.js"]
