# MCP-IPFS Docker Support

This directory contains Docker configuration for running MCP-IPFS in a containerized environment.

## Quick Start

```bash
# Build the image
docker build -t mcp-ipfs .

# Run with default settings
docker run -p 4002:4002 mcp-ipfs

# Run with persistent storage
docker run -p 4002:4002 -v ipfs-data:/app/ipfs-data mcp-ipfs

# Run with custom config
docker run -p 4002:4002 -v $(pwd)/mcp-ipfs.config.json:/app/config.json mcp-ipfs
```

## Docker Compose

```yaml
version: '3.8'
services:
  mcp-ipfs:
    build: .
    ports:
      - "4002:4002"
    volumes:
      - ipfs-data:/app/ipfs-data
      - ./mcp-ipfs.config.json:/app/config.json:ro
    environment:
      - NODE_ENV=production
    restart: unless-stopped

volumes:
  ipfs-data:
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `MCP_IPFS_BACKEND` | Backend to use | `helia` |
| `MCP_IPFS_PERSISTENCE_ENABLED` | Enable persistence | `true` |
| `MCP_IPFS_DATA_PATH` | Data directory | `/app/ipfs-data` |
| `MCP_IPFS_BOOTSTRAP` | Connect to bootstrap | `true` |
