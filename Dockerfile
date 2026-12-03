FROM node:24-bookworm-slim
WORKDIR /app
COPY standalone/package*.json ./
RUN npm ci
COPY standalone/next.config.ts standalone/tsconfig.json ./
COPY standalone/app ./app
COPY standalone/lib ./lib
COPY standalone/public ./public
RUN npm run build
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["npm", "start"]
