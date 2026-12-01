import json, socket, secrets, urllib.request

BASE = "http://127.0.0.1:18810"


def get(path):
    with urllib.request.urlopen(BASE + "/api/" + path, timeout=5) as response:
        return json.load(response)


def post(path, data={}, token=None):
    if path == "join" and "version" not in data:
        from pathlib import Path
        data = {**data, "version": json.loads((Path(__file__).resolve().parents[1]/"src/ui/build.json").read_text())["version"]}
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    with urllib.request.urlopen(
        urllib.request.Request(
            BASE + "/api/" + path, data=json.dumps(data).encode(), headers=headers
        ),
        timeout=5,
    ) as response:
        return json.load(response)


assert not get("info")["engineRunning"]
host = post("join", {"nickname": "Discoverable host"})
try:
    assert not get("info")[
        "engineRunning"
    ], "Lobby must not launch a native game engine"
    nonce = secrets.token_hex(8)
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.settimeout(3)
        probe.sendto(
            b"BLASTIRMISH_DISCOVERY_V1 " + nonce.encode(), ("127.0.0.1", 37088)
        )
        reply = json.loads(probe.recvfrom(2048)[0])
        assert (
            reply["nonce"] == nonce
            and reply["name"] == "Discoverable host's lobby"
            and reply["port"] == 18810
        )
    servers = get("discover")["servers"]
    assert len(servers) == 1 and servers[0]["players"] == 1
finally:
    post("leave", token=host["token"])
assert get("discover")["servers"] == [] and not get("info")["engineRunning"]
print(
    "PASS UDP advertisement, discoverable lobby, lazy native engine and withdrawal after leaving"
)
