from typing import Dict, List, Set
from fastapi import WebSocket


class ConnectionManager:
    """Manages active authenticated WebSocket connections per user."""

    def __init__(self) -> None:
        self.active_connections: Dict[int, Set[WebSocket]] = {}

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        if user_id not in self.active_connections:
            self.active_connections[user_id] = set()
        self.active_connections[user_id].add(websocket)

    def disconnect(self, user_id: int, websocket: WebSocket) -> bool:
        """Returns True if user has no more active sockets (went offline)."""
        sockets = self.active_connections.get(user_id)
        if not sockets:
            return True
        sockets.discard(websocket)
        if not sockets:
            del self.active_connections[user_id]
            return True
        return False

    def is_user_online(self, user_id: int) -> bool:
        return bool(self.active_connections.get(user_id))

    async def send_personal_message(self, user_id: int, payload: dict) -> None:
        sockets = list(self.active_connections.get(user_id, set()))
        dead: List[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(user_id, ws)

    async def broadcast_to_users(self, user_ids: List[int], payload: dict, exclude_user_id: int | None = None) -> None:
        for uid in set(user_ids):
            if exclude_user_id is not None and uid == exclude_user_id:
                continue
            await self.send_personal_message(uid, payload)


manager = ConnectionManager()
