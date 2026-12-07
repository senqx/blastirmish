"""Compact, per-connection room frames for the ordered LAN SSE stream."""
from copy import deepcopy


def _changes(previous, current, excluded=()):
    patch = {}
    for key, value in current.items():
        if key not in excluded and previous.get(key) != value:
            patch[key] = deepcopy(value)
    return patch


def room_frame(peer, room):
    """Return a full baseline or a delta from this connection's prior frame.

    SSE runs over ordered TCP, so a frame can build on the preceding frame
    without per-event acknowledgements. A new HTTP connection gets a fresh
    peer dictionary and therefore always receives a complete baseline.
    """
    frame = peer.get("frame", 0) + 1
    previous = peer.get("room")
    current = deepcopy(room)
    peer["frame"] = frame
    peer["room"] = current

    if (
        previous is None
        or previous.get("phase") != current.get("phase")
        or (previous.get("state") or {}).get("round")
        != (current.get("state") or {}).get("round")
    ):
        return {"frame": frame, "room": current}

    packet = {"frame": frame, "base": frame - 1}
    patch = _changes(previous, current, {"state"})
    if patch:
        packet["patch"] = patch

    old_state = previous.get("state")
    new_state = current.get("state")
    if new_state is None:
        return packet
    if old_state is None:
        return {"frame": frame, "room": current}

    state = _changes(old_state, new_state, {"players", "grid"})
    if state:
        packet["state"] = state

    old_grid = old_state.get("grid")
    new_grid = new_state.get("grid")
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
    return packet
