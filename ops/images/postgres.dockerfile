FROM postgres:18.1-bookworm
# Vá gói Debian đã có bản sửa (Trivy chặn HIGH/CRITICAL có bản vá).
# gosu của image gốc build bằng Go cũ nên dính các CVE stdlib đã có bản vá: thay bằng
# setpriv của util-linux (gosu cũng khuyên dùng), giữ cách gọi `gosu user cmd...`
# cho docker-entrypoint.sh và ltt-restore.
RUN apt-get update \
    && apt-get upgrade -y \
    && apt-get install -y --no-install-recommends pgbackrest postgresql-18-postgis-3 \
    && rm -rf /var/lib/apt/lists/* \
    && printf '%s\n' '#!/bin/sh' 'set -eu' 'user="${1%%:*}"' 'shift' \
        'exec setpriv --reuid="$(id -u "$user")" --regid="$(id -g "$user")" --init-groups -- "$@"' \
        > /usr/local/bin/gosu \
    && chmod 0755 /usr/local/bin/gosu \
    && gosu postgres true \
    && test "$(gosu postgres id -un)" = postgres
COPY ops/images/pgbackrest.conf /etc/pgbackrest/ltt.conf
COPY --chmod=0755 ops/images/ltt-pgbackrest ops/images/ltt-restore /usr/local/bin/
ARG REVISION
LABEL org.opencontainers.image.revision=$REVISION
