FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package.json ./

# Install dependencies with npm (no lockfile needed)
RUN npm install

# Copy source files
COPY . .

# Build TypeScript
RUN npm run build

# Run
CMD ["node", "dist/server.js"]
