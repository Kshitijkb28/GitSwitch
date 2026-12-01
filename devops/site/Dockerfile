# The GitSwitch download site, built in two stages.
#
#   docker build -t gitswitch-site:0.2.4 .            (from devops/site)
#   docker run --rm -p 127.0.0.1:8081:80 gitswitch-site:0.2.4
#
# Another GitSwitch version:  docker build --build-arg VERSION=0.2.3 -t gitswitch-site:0.2.3 .

# Stage 1, "build": fill the version and the download links into the pages.
FROM alpine:3.24.4 AS build
WORKDIR /work
COPY VERSION build-site.sh ./
COPY src/ src/
ARG VERSION=""
ARG REPO="Kshitijkb28/GitSwitch"
RUN sh build-site.sh /out "$VERSION" "$REPO"

# Stage 2, the image you run: Nginx and the finished files. Stage 1's tools
# stay behind, so the image is small.
FROM nginx:1.30.8-alpine
# Nginx starts one worker per CPU (16 on a big PC); two are plenty here and
# keep each copy of the site small.
RUN sed -i 's/^worker_processes .*/worker_processes 2;/' /etc/nginx/nginx.conf \
 && rm -rf /usr/share/nginx/html/* \
 && mkdir -p /etc/nginx/site/logging
COPY nginx/00-log-formats.conf /etc/nginx/conf.d/00-log-formats.conf
COPY nginx/site.conf /etc/nginx/conf.d/default.conf
COPY --from=build /out/downloads.conf /etc/nginx/site/downloads.conf
COPY --from=build /out/html/ /usr/share/nginx/html/
# A config mistake stops the build here instead of the server later.
RUN nginx -t
# Docker asks this every 10 seconds; `docker ps` shows the answer as (healthy).
# A shell command on purpose: "|| exit 1" turns any failure of wget into the
# one code Docker reads as "unhealthy".
# hadolint ignore=DL3025
HEALTHCHECK --interval=10s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/health || exit 1
