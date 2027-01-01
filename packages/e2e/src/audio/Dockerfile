# PulseAudio for the tests that record what an engine plays: the suite builds this image once and keeps it
# (`pnpm clean` removes it). The container's command, given by the suite, loads its modules.
FROM debian:stable-slim
RUN ["apt-get", "update"]
RUN ["apt-get", "install", "--yes", "--no-install-recommends", "pulseaudio"]
ENTRYPOINT ["pulseaudio"]
