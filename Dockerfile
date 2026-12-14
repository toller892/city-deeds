FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080

COPY --chown=node:node server/monsoon.cjs server/NOTICE.txt ./server/
COPY --chown=node:node melaka/atlas.html ./melaka/

USER node
EXPOSE 8080
CMD ["node", "server/monsoon.cjs"]
