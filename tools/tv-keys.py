#!/usr/bin/env python3
"""Press remote keys on the TV through its remote-control WebSocket (no pairing on this model).
usage: tools/tv-keys.py KEY_DOWN KEY_ENTER [sleep:1.5] KEY_RETURN ...   (TV=192.168.0.20)"""
import socket, base64, os, struct, json, sys, time
HOST = os.environ.get("TV", "192.168.0.20")
NAME = base64.b64encode(b"tizen-gemini-test").decode()

def send(s, txt):
    d = txt.encode(); m = os.urandom(4); n = len(d)
    h = bytes([0x81]) + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack(">H", n))
    s.sendall(h + m + bytes(b ^ m[i % 4] for i, b in enumerate(d)))

s = socket.create_connection((HOST, 8001), 5)
key = base64.b64encode(os.urandom(16)).decode()
s.sendall((f"GET /api/v2/channels/samsung.remote.control?name={NAME} HTTP/1.1\r\nHost: {HOST}:8001\r\n"
           f"Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
hdr = b""
while b"\r\n\r\n" not in hdr:
    hdr += s.recv(1)
s.settimeout(10); s.recv(4096)          # ms.channel.connect
delay = float(os.environ.get("DELAY", "0.6"))
for k in sys.argv[1:]:
    if k.startswith("sleep:"):
        time.sleep(float(k[6:])); continue
    send(s, json.dumps({"method": "ms.remote.control", "params": {"Cmd": "Click", "DataOfCmd": k, "Option": "false", "TypeOfRemote": "SendRemoteKey"}}))
    time.sleep(delay)
s.close()
