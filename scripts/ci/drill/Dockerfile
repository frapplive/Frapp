# The API watch drill's stand-in (#7641, server.mjs). The API image's own base.
FROM node:24-alpine
WORKDIR /drill
COPY server.mjs .
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
