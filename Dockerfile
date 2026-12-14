# Keep the deployment archive small for the production worker. Only Node,
# certificates and the bundled client/server are needed at runtime.
FROM alpine:3.24
RUN apk add --no-cache nodejs ca-certificates \
    && node -e "if (Number(process.versions.node.split('.')[0]) !== 24) process.exit(1)"
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080

COPY server/monsoon.cjs server/NOTICE.txt ./server/
COPY melaka/atlas.html ./melaka/

USER 10001:10001
RUN node -e "const fs = require('node:fs'); require('./server/monsoon.cjs'); fs.accessSync('melaka/atlas.html', fs.constants.R_OK)"
EXPOSE 8080
CMD ["node", "server/monsoon.cjs"]
