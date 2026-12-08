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


def room_frame(peer, room):
    """Return a full baseline or a delta from this connection's prior frame.

    SSE runs over ordered TCP, so a frame can build on the preceding frame
    without per-event acknowledgements. A new HTTP connection gets a fresh
    peer dictionary and therefore always receives a complete baseline.
    """
    frame = peer.get("frame", 0) + 1
    previous = peer.get("room")
    current = room
    if (
        previous is None
        or previous.get("phase") != current.get("phase")
        or (previous.get("state") or {}).get("round")
        != (current.get("state") or {}).get("round")
    ):
        return _baseline(peer, current, frame)

    packet = {"frame": frame, "base": frame - 1}
    patch = _changes(previous, current, {"state"})
    if patch:
        packet["patch"] = patch

    old_state = previous.get("state")
    new_state = current.get("state")
    if (old_state is None) != (new_state is None):
        return _baseline(peer, current, frame)
    if new_state is None:
        if len(packet) <= 2:
            return None
        peer["frame"] = frame
        peer["room"] = deepcopy(current)
        return packet

    old_grid = old_state.get("grid")
    new_grid = new_state.get("grid")
    if (old_grid is None) != (new_grid is None):
        return _baseline(peer, current, frame)
    if old_grid is not None:
        old_shape = (len(old_grid), tuple(map(len, old_grid)))
        new_shape = (len(new_grid), tuple(map(len, new_grid)))
        if old_shape != new_shape:
            return _baseline(peer, current, frame)

    state = _changes(old_state, new_state, {"players", "grid"})
    if state:
        packet["state"] = state

    if (
        old_grid is not None
        and new_grid is not None
        and (
            new_state.get("terrainRevision") is None
            or old_state.get("terrainRevision") != new_state.get("terrainRevision")
        )
    ):
        width = len(new_grid[0]) if new_grid else 0
        if width and len(old_grid) == len(new_grid):
            tiles = []
            for y, row in enumerate(new_grid):
                for x, tile in enumerate(row):
                    if tile != old_grid[y][x]:
                        tiles.extend((y * width + x, tile))
            if tiles:
                packet["tiles"] = tiles

    old_players = old_state.get("players", [])
    new_players = new_state.get("players", [])
    players = {}
    for player in new_players:
        player_id = player["id"]
        if player_id < len(old_players):
            diff = _changes(old_players[player_id], player)
            if diff:
                players[player_id] = diff
    if players:
        packet["players"] = players

    # Do not send empty numbered frames just to keep the stream alive. The
    # HTTP handler emits an SSE comment heartbeat separately.
    if len(packet) <= 2:
        return None
    peer["frame"] = frame
    peer["room"] = deepcopy(current)
    return packet
