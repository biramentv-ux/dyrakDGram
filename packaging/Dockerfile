# Runtime-only image: CI builds and tests the real TDWeb/WASM bundle first.
# Do not COPY repository sources or credentials into the published image.
FROM nginxinc/nginx-unprivileged:stable-alpine

ARG SOURCE_COMMIT=unverified
LABEL org.opencontainers.image.title="dyrakDGram TDWeb"
LABEL org.opencontainers.image.description="Self-hosted Telegram TDWeb/WebAssembly browser alpha with local QR login"
LABEL org.opencontainers.image.source="https://github.com/biramentv-ux/dyrakDGram"
LABEL org.opencontainers.image.licenses="MIT"
LABEL org.opencontainers.image.revision="${SOURCE_COMMIT}"

COPY packaging/nginx.conf /etc/nginx/conf.d/default.conf
COPY web/pages-dist/ /usr/share/nginx/html/

EXPOSE 8080
