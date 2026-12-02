FROM postgres:18.1-bookworm
RUN apt-get update \
    && apt-get install -y --no-install-recommends pgbackrest postgresql-18-postgis-3 \
    && rm -rf /var/lib/apt/lists/*
ARG REVISION
LABEL org.opencontainers.image.revision=$REVISION
