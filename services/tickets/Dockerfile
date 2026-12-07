FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY common ./common
COPY services ./services
COPY streams ./streams
COPY scripts ./scripts
RUN npm install --legacy-peer-deps && npm run build:common && npm run register:common && npm run build:tickets
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 3000
CMD ["node","services/tickets/dist/index.js"]
