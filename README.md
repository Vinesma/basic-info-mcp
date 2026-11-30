## What is this?

A basic MCP server that exposes simple tools for agents.

### How to use

#### Bare metal

```sh
npm install
npm start
```

#### Docker

```sh
docker compose up -d --build
```

Will set up everything. The server listens on `PORT` (default 8080) inside the container; to change the published host port, edit the left side of the `ports:` entry in `docker-compose.yml` (e.g. `"9090:8080"`).

Docker requires a network:

```sh
docker network create mcp-net
```

This is used so that my harness, which is also in Docker, can communicate with the MCP server.
