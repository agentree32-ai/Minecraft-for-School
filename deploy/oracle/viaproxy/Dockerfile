# syntax=docker/dockerfile:1
# ViaProxy translates between the browser client's protocol (1.21.4) and the 26.4 server.
# https://github.com/ViaVersion/ViaProxy (GPL-3.0). The official release jar is downloaded
# at build time and checked against its SHA-256, so the build fails if the file was changed.
FROM eclipse-temurin:25-jre

ARG VIAPROXY_VERSION=3.5.0
ARG VIAPROXY_SHA256=41ca52f09358684ba4d32d91cf8e18ff336e0888085f3aac22f453eb17c27ce3

ADD --checksum=sha256:${VIAPROXY_SHA256} \
    https://github.com/ViaVersion/ViaProxy/releases/download/v${VIAPROXY_VERSION}/ViaProxy-${VIAPROXY_VERSION}.jar \
    /app/ViaProxy.jar

RUN useradd --system --uid 10001 --home-dir /app/run --create-home viaproxy \
 && chmod 644 /app/ViaProxy.jar
USER viaproxy
WORKDIR /app/run
ENV VP_RUN_DIR=/app/run

# Listens on 25568 inside the Docker network only (the port is not published).
# Backend: the "mc" service, Minecraft 26.4, no Microsoft login (the server runs in offline mode).
# ViaProxy reads each option value as YAML, where a bare 26.4 is a number and ViaProxy then
# fails to start ("Failed to load CLI arguments"). The single quotes keep it the version name.
ENTRYPOINT ["java", "-Xms128M", "-Xmx1G", "-jar", "/app/ViaProxy.jar", "cli", \
            "--bind-address", "0.0.0.0:25568", \
            "--backend-address", "mc:25565", \
            "--backend-version", "'26.4'", \
            "--auth-method", "NONE"]
