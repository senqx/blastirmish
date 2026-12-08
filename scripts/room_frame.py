"""Compact LAN frames for ordered streams and acknowledged HTTP polls."""
from copy import deepcopy


def _changes(previous, current, excluded=()):
    patch = {}
    for key, value in current.items():
        if key not in excluded and previous.get(key) != value:
            patch[key] = deepcopy(value)
    return patch


def _baseline(peer, room, frame):
    snapshot = deepcopy(room)
    peer.update(frame=frame, room=snapshot)
    return {"frame": frame, "room": snapshot}


def poll_frame(peer, ack, room):
    last = peer.get("frame", 0)
    if "room" not in peer or type(ack) is not int or ack != last:
        return _baseline(peer, room, last + 1)
    return room_frame(peer, room) or {"base": last, "frame": last}


def _grid_shape(grid):
    return None if grid is None else tuple(map(len, grid))


def _same_match_state(previous, current):
    if previous is None or current is None:
        return previous is current
    return (
        previous.get("round") == current.get("round")
        and _grid_shape(previous.get("grid")) == _grid_shape(current.get("grid"))
    )


def _state_delta(previous, current):
    packet = {}
    state = _changes(previous, current, {"players", "grid"})
    if state:
        packet["state"] = state

    grid = current.get("grid")
    revision = current.get("terrainRevision")
    if grid and grid[0] and (revision is None or revision != previous.get("terrainRevision")):
        tiles = []
        width = len(grid[0])
        for y, row in enumerate(grid):
            for x, tile in enumerate(row):
                if tile != previous["grid"][y][x]:
                    tiles.extend((y * width + x, tile))
        if tiles:
            packet["tiles"] = tiles

    players = {}
    old_players = previous.get("players", [])
    for player in current.get("players", []):
        player_id = player["id"]
        if player_id < len(old_players):
            diff = _changes(old_players[player_id], player)
            if diff:
                players[player_id] = diff
    if players:
        packet["players"] = players
    return packet


def room_frame(peer, room):
    """Return a full snapshot or a delta. Unchanged rooms keep their frame number."""
    previous = peer.get("room")
    frame = peer.get("frame", 0) + 1
    if (
        previous is None
        or previous.get("phase") != room.get("phase")
        or not _same_match_state(previous.get("state"), room.get("state"))
    ):
        return _baseline(peer, room, frame)

    state = room.get("state")
    packet = _state_delta(previous["state"], state) if state is not None else {}
    patch = _changes(previous, room, {"state"})
    if patch:
        packet["patch"] = patch
    if not packet:
        return None

    peer.update(frame=frame, room=deepcopy(room))
    return {"frame": frame, "base": frame - 1, **packet}
