FROM postgres:18.1-bookworm
RUN apt-get update \
    && apt-get upgrade -y \
    && apt-get install -y --no-install-recommends pgbackrest postgresql-18-postgis-3 \
    && rm -rf /var/lib/apt/lists/*
COPY ops/images/pgbackrest.conf /etc/pgbackrest/ltt.conf
COPY --chmod=0755 ops/images/ltt-pgbackrest ops/images/ltt-restore /usr/local/bin/
ARG REVISION
LABEL org.opencontainers.image.revision=$REVISION
