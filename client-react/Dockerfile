ARG NODE_VERSION=26
ARG MODE=production
ARG BUILD_DATE=unknown
ARG VCS_REF=unknown
ARG VERSION=${VCS_REF}-dev


FROM node:${NODE_VERSION}-alpine AS build

ARG VERSION
ARG MODE

WORKDIR /md

ENV MD_VERSION=${VERSION}

COPY ["./package.json", "./package-lock.json", "./"]
# --include=dev: tsc and vite are devDependencies, and MODE=production
# must not prune them before the build.
RUN ["npm", "ci", "--include=dev"]

COPY ["./index.html", "./tsconfig.json", "./vite.config.ts", "./"]
COPY ["./src", "./src"]
COPY ["./public", "./public"]
RUN ["npm", "run", "build"]


FROM scratch AS static

COPY --from=build ["/md/dist", "/"]


FROM nginx:mainline-alpine AS nginx

ARG VERSION
ARG BUILD_DATE
ARG VCS_REF

EXPOSE 8080

LABEL org.opencontainers.image.created=${BUILD_DATE}
LABEL org.opencontainers.image.url="https://github.com/ccomarato/potagainsthumanity"
LABEL org.opencontainers.image.source="https://github.com/ccomarato/potagainsthumanity"
LABEL org.opencontainers.image.version=${VERSION}
LABEL org.opencontainers.image.revision=${VCS_REF}
LABEL org.opencontainers.image.vendor="Webswerve <hobos@webswerve.com>"
LABEL org.opencontainers.image.licenses="AGPL-3.0+"
LABEL org.opencontainers.image.title="PoT Against Humanity (Client)"
LABEL org.opencontainers.image.description="The web client for PoT Against Humanity, the recognized symbol of excellence in online gaming."

COPY --from=static ["/", "/usr/share/nginx/html/"]
COPY ["./nginx.conf", "/etc/nginx/nginx.conf.template"]
COPY ["./docker-entrypoint.sh", "/"]
RUN chmod +x /docker-entrypoint.sh

ENTRYPOINT ["/docker-entrypoint.sh"]
