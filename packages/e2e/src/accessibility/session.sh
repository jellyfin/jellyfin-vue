# The desktop session of the accessibility image, then the container's command in it: an X server, a D-Bus session bus and
# the AT-SPI bus, at the addresses of the image's environment, so that the browsers the command launches and the commands run
# in the container later (the tree's reader) share them. Each step starts once the one before it is ready.
set -eu
x=$(mktemp -u) && bus=$(mktemp -u) && input=$(mktemp -u) && mkfifo "$x" "$bus" "$input"
# Xvfb writes its display's number once it accepts connections
Xvfb "$DISPLAY" -nolisten tcp -displayfd 3 3>"$x" &
read -r _ <"$x"
# dbus-daemon writes its address once it listens
dbus-daemon --session --address="$DBUS_SESSION_BUS_ADDRESS" --nofork --print-address=3 3>"$bus" &
read -r _ <"$bus"
# The AT-SPI bus starts on demand (D-Bus activation): asking for its address starts it and answers once it runs
dbus-send --session --print-reply --dest=org.a11y.Bus /org/a11y/bus org.a11y.Bus.GetAddress >/dev/null
# `playwright run-server` ends when its input closes, and a container's input is closed: the command reads a pipe that it
# holds open itself, which never ends
exec "$@" 0<>"$input"
