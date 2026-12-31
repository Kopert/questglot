"""Sends one pointer or key action to the KWin of session.sh: input.py "click X Y" or input.py "key CTRL+7".

KWin accepts this only because session.sh starts it with KWIN_WAYLAND_NO_PERMISSION_CHECKS. It speaks just enough of the
Wayland protocol for org_kde_kwin_fake_input, so that no extra program is needed.
"""
import os
import socket
import struct
import sys
import time

KEYS = {"CTRL": 29, "ALT": 56, "SHIFT": 42, "META": 125, "1": 2, "2": 3, "3": 4, "4": 5, "5": 6, "6": 7, "7": 8, "8": 9, "9": 10, "0": 11,
        "ENTER": 28, "TAB": 15, "ESC": 1, "SPACE": 57, "HOME": 102, "PGUP": 104, "F9": 67, "KP5": 76, "NUM": 69}
LEFT_BUTTON = 272
DISPLAY, REGISTRY, CALLBACK, FAKE_INPUT = 1, 2, 3, 4

connection = socket.socket(socket.AF_UNIX)
connection.connect(os.path.join(os.environ["XDG_RUNTIME_DIR"], os.environ["WAYLAND_DISPLAY"]))


def send(target, request, body=b""):
    connection.sendall(struct.pack("<IHH", target, request, 8 + len(body)) + body)


def text(value):
    data = value.encode() + b"\0"
    return struct.pack("<I", len(data)) + data + b"\0" * (-len(data) % 4)


def numbers(*values):
    return struct.pack(f"<{len(values)}I", *values)


def find_fake_input():
    """Reads what KWin offers until it has listed everything."""
    send(DISPLAY, 1, numbers(REGISTRY))
    send(DISPLAY, 0, numbers(CALLBACK))
    received, found = b"", None
    while True:
        received += connection.recv(65536)
        while len(received) >= 8:
            sender, event, length = struct.unpack("<IHH", received[:8])
            if len(received) < length:
                break
            body, received = received[8:length], received[length:]
            if sender == REGISTRY and event == 0:
                name, size = struct.unpack("<II", body[:8])
                if body[8:8 + size - 1] == b"org_kde_kwin_fake_input":
                    found = name, struct.unpack("<I", body[-4:])[0]
            if sender == CALLBACK:
                return found


def key(name, down):
    send(FAKE_INPUT, 10, numbers(KEYS[name], down))
    time.sleep(0.02)


def move(x, y):
    send(FAKE_INPUT, 9, struct.pack("<ii", int(x * 256), int(y * 256)))
    time.sleep(0.05)


offer = find_fake_input()
if offer is None:
    sys.exit("KWin offers no fake input")
send(REGISTRY, 0, numbers(offer[0]) + text("org_kde_kwin_fake_input") + numbers(min(offer[1], 4), FAKE_INPUT))
send(FAKE_INPUT, 0, text("questglot") + text("test"))

action, *rest = sys.argv[1].split()
if action == "click":
    x, y = map(float, rest)
    move(x - 3, y)
    move(x, y)
    for down in (1, 0):
        send(FAKE_INPUT, 2, numbers(LEFT_BUTTON, down))
        time.sleep(0.03)
elif action == "key":
    names = rest[0].split("+")
    for name in names:
        key(name, 1)
    for name in reversed(names):
        key(name, 0)
else:
    sys.exit(f"Unknown action {action}")
time.sleep(0.1)
