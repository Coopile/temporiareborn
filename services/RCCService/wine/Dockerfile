# Experimental compatibility container. This does not replace the production renderer.
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive \
    WINEPREFIX=/opt/temporia-wine \
    WINEARCH=win32 \
    RCC_PORT=64989

RUN dpkg --add-architecture i386 \
    && apt-get update \
    && apt-get install -y --no-install-recommends software-properties-common ca-certificates \
    && add-apt-repository -y universe \
    && apt-get update \
    && apt-get install -y --no-install-recommends wine wine32:i386 xvfb xauth \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/temporia/RCCService
COPY . /opt/temporia/RCCService/

RUN test -s ./RCCService.exe \
    && test -d ./content \
    && chmod +x ./wine/start-wine.sh

EXPOSE 64989

ENTRYPOINT ["./wine/start-wine.sh"]
