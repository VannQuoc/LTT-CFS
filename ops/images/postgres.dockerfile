FROM postgres:18.1-bookworm
# Vá gói Debian đã có bản sửa (Trivy chặn HIGH/CRITICAL có bản vá).
# gosu của image gốc build bằng Go cũ nên dính các CVE stdlib đã có bản vá: thay bằng
# setpriv của util-linux (gosu cũng khuyên dùng), giữ cách gọi `gosu user cmd...`
# cho docker-entrypoint.sh và ltt-restore. Shim nằm ở /usr/local/sbin (đứng trước
# /usr/local/bin trong PATH) và bản gốc bị xoá: ghi đè cùng đường dẫn thì Trivy vẫn
# thấy binary cũ ở lớp dưới, vì lớp trên không phải chương trình Go để thay thế nó.
# ca-certificates chỉ là gói "recommends" của pgbackrest: thiếu nó thì pgBackRest không
# xác minh được chứng chỉ TLS của B2 (lỗi [095] khi sao lưu lần đầu trên VPS).
RUN apt-get update \
    && apt-get upgrade -y \
    && apt-get install -y --no-install-recommends ca-certificates pgbackrest postgresql-18-postgis-3 \
    && rm -rf /var/lib/apt/lists/* \
    && printf '%s\n' '#!/bin/sh' 'set -eu' 'user="${1%%:*}"' 'shift' \
        'exec setpriv --reuid="$(id -u "$user")" --regid="$(id -g "$user")" --init-groups -- "$@"' \
        > /usr/local/sbin/gosu \
    && chmod 0755 /usr/local/sbin/gosu \
    && rm /usr/local/bin/gosu \
    && test "$(command -v gosu)" = /usr/local/sbin/gosu \
    && gosu postgres true \
    && test "$(gosu postgres id -un)" = postgres \
    && test -s /etc/ssl/certs/ca-certificates.crt
COPY ops/images/pgbackrest.conf /etc/pgbackrest/ltt.conf
COPY --chmod=0755 ops/images/ltt-pgbackrest ops/images/ltt-restore /usr/local/bin/
ARG REVISION
LABEL org.opencontainers.image.revision=$REVISION
