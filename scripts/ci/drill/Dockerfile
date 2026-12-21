# The API watch drill's stand-in (#7641, server.mjs). The API image's own base.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /drill
COPY server.mjs .
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
