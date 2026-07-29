FROM node:20-alpine

# Install git for Helia dependencies
RUN apk add --no-cache git

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy built application
COPY dist/ ./dist/
COPY mcp-ipfs.config.json ./

# Create data directory
RUN mkdir -p /app/ipfs-data

# Expose IPFS ports
EXPOSE 4002 4003 5001 8080

# Set environment
ENV NODE_ENV=production
ENV MCP_IPFS_DATA_PATH=/app/ipfs-data

# Run the MCP server
CMD ["node", "dist/index.js"]
