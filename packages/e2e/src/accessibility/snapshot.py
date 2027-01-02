# Prints the accessibility tree of the page of the container's browser as AT-SPI gives it to assistive technologies: the tree
# of the one top-level web document on the desktop (the session runs one browser with one page), as JSON {"role", "name",
# "states", "children"}, or null while the browser has none on the desktop yet. A new process has no cache: every read is
# answered by the browser. Usage: snapshot.py <the longest a call may wait for the browser's answer, in milliseconds>
import json
import sys

import gi

gi.require_version('Atspi', '2.0')
from gi.repository import Atspi, GLib  # noqa: E402

# Every state AT-SPI defines, from the library's own enumeration (0 is INVALID)
STATES = [Atspi.StateType(value) for value in range(1, int(Atspi.StateType.LAST_DEFINED))]

# The suite's bound for a step that hangs: libatspi's own default (800 ms) fails a call the browser answers late, which would
# make a read depend on the machine's load (and -1, documented as "no timeout", fails every call at once in libatspi 2.52)
timeout = int(sys.argv[1])
Atspi.set_timeout(timeout, timeout)


def children(accessible):
    """The accessible's children; one that leaves the tree while it is read is left out"""
    found = []
    for index in range(accessible.get_child_count()):
        try:
            child = accessible.get_child_at_index(index)
        except GLib.Error:
            continue
        if child is not None:
            found.append(child)
    return found


def tree(accessible):
    states = accessible.get_state_set()
    nodes = []
    for child in children(accessible):
        try:
            nodes.append(tree(child))
        except GLib.Error:
            # The child left the tree while it was read
            continue
    return {
        'role': accessible.get_role_name(),
        'name': accessible.get_name() or '',
        'states': sorted(state.value_nick for state in STATES if states.contains(state)),
        'children': nodes
    }


def documents(accessible):
    """The top-level web documents in the accessible's tree; a descendant that leaves the tree while it is read is left out"""
    if accessible.get_role() == Atspi.Role.DOCUMENT_WEB:
        return [accessible]
    found = []
    for child in children(accessible):
        try:
            found += documents(child)
        except GLib.Error:
            continue
    return found


found = []
for application in children(Atspi.get_desktop(0)):
    for document in documents(application):
        # The same document reached twice (a browser process's tree embedded in another's) is one
        if all(document is not other for other in found):
            found.append(document)

if len(found) > 1:
    sys.exit(f'{len(found)} top-level web documents on the desktop: the session runs one page')

print(json.dumps(tree(found[0]) if found else None))
