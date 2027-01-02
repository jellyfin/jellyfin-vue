# The browsers of the tests that read an engine's accessibility tree, in a desktop session whose assistive technology bus
# sees them: Playwright's image of the suite's Playwright version (its browsers, Xvfb, D-Bus), the AT-SPI bus and registry,
# PyGObject with AT-SPI's bindings for the tree's reader (snapshot.py), and Playwright's server, which launches a browser for
# each connection. The suite builds this image when a run has an engine whose tree only AT-SPI exposes, and keeps it
# (`pnpm clean` removes it). It gives the Playwright version, and the container's command, which runs in the session
# (session.sh).
ARG PLAYWRIGHT_VERSION
FROM mcr.microsoft.com/playwright:v${PLAYWRIGHT_VERSION}
ARG PLAYWRIGHT_VERSION
RUN ["apt-get", "update"]
RUN ["apt-get", "install", "--yes", "--no-install-recommends", "at-spi2-core", "gir1.2-atspi-2.0", "python3-gi"]
RUN npm install --global "playwright-core@${PLAYWRIGHT_VERSION}"
COPY session.sh snapshot.py /opt/accessibility/
# The port of Playwright's server, which the suite publishes through the worker's network host
EXPOSE 3000
USER pwuser
# The session's addresses, for the processes the session starts and for the commands run in the container later
ENV DISPLAY=:0 DBUS_SESSION_BUS_ADDRESS=unix:path=/tmp/session-bus GNOME_ACCESSIBILITY=1 NO_AT_BRIDGE=0
ENTRYPOINT ["sh", "/opt/accessibility/session.sh"]
