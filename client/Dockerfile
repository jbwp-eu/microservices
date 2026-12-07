FROM node:22-alpine AS build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm install --legacy-peer-deps
COPY client ./
RUN BUILD_STANDALONE=true npm run build
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/client/.next/standalone ./
COPY --from=build /app/client/.next/static ./.next/static
EXPOSE 3000
CMD ["node","server.js"]
