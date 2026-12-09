FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY tsconfig.json ./
COPY src ./src
RUN npm install -D typescript @types/express @types/cors && npm run build && npm prune --omit=dev
ENV NODE_ENV=production
ENV PORT=8788
EXPOSE 8788
CMD ["node", "dist/index.js"]
