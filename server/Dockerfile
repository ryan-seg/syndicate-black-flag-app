FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
# Install everything from the lockfile (build tools included), build, then drop dev packages
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev
ENV NODE_ENV=production
ENV PORT=8788
EXPOSE 8788
CMD ["node", "dist/index.js"]
