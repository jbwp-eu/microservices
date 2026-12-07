FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY common ./common
COPY streams ./streams
COPY scripts ./scripts
RUN npm install --legacy-peer-deps && npm run build:common && npm run register:common && npm run build:streams
FROM node:22-alpine
WORKDIR /app
COPY --from=build /app ./
CMD ["node","streams/dist/setup.js"]
