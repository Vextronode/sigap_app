# BMKG tiruan untuk uji alur alert (branch uji/bmkg-tiruan). Tanpa dependensi npm.
ARG NODE_VERSION=24.22.2
FROM node:${NODE_VERSION}-bookworm-slim
WORKDIR /app
COPY tools/bmkg-tiruan/*.mjs tools/bmkg-tiruan/riwayat-awal.json ./
RUN mkdir -p /data && chown node:node /data
USER node
ENV PORT=8080 DATA_DIR=/data
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/_kendali/status').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
