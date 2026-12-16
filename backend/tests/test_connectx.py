import os
import tempfile

# Use isolated temp DB for tests
_db_fd, _db_path = tempfile.mkstemp(suffix=".db")
os.close(_db_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_db_path}"

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.config import get_settings  # noqa: E402


def test_all_rest_endpoints_and_ws():
    settings = get_settings()
    with TestClient(app) as client:
        # 1. Health
        r = client.get("/api/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

        # 2. Register 2 independent users
        r1 = client.post(
            "/api/auth/register",
            json={
                "email": "alice@example.com",
                "username": "alice_cx",
                "password": "Password123!",
                "display_name": "Alice",
            },
        )
        assert r1.status_code == 201, r1.text
        alice_token = r1.json()["access_token"]
        alice_refresh = r1.json()["refresh_token"]
        alice_id = r1.json()["user"]["id"]

        r2 = client.post(
            "/api/auth/register",
            json={
                "email": "bob@example.com",
                "username": "bob_cx",
                "password": "Password123!",
                "display_name": "Bob",
            },
        )
        assert r2.status_code == 201, r2.text
        bob_token = r2.json()["access_token"]
        bob_id = r2.json()["user"]["id"]

        # 3. Login + Refresh + Forgot/Reset Password
        login_res = client.post(
            "/api/auth/login",
            json={"email": "alice@example.com", "password": "Password123!"},
        )
        assert login_res.status_code == 200

        ref_res = client.post("/api/auth/refresh", json={"refresh_token": alice_refresh})
        assert ref_res.status_code == 200
        assert "access_token" in ref_res.json()

        fp = client.post("/api/auth/forgot-password", json={"email": "bob@example.com"})
        assert fp.status_code == 200
        reset_tok = fp.json()["dev_reset_token"]
        assert reset_tok
        rp = client.post(
            "/api/auth/reset-password",
            json={"token": reset_tok, "new_password": "NewPassword123!"},
        )
        assert rp.status_code == 200

        alice_hdr = {"Authorization": f"Bearer {alice_token}"}
        bob_hdr = {"Authorization": f"Bearer {bob_token}"}

        # 4. Profile & Search
        up = client.put(
            "/api/users/me/profile",
            headers=alice_hdr,
            json={"bio": "Building ConnectX", "theme_preference": "dark"},
        )
        assert up.status_code == 200
        assert up.json()["profile"]["bio"] == "Building ConnectX"

        sr = client.get("/api/users/search?q=bob", headers=alice_hdr)
        assert sr.status_code == 200
        assert any(u["id"] == bob_id for u in sr.json()["users"])

        # 5. WebSocket auth + ping/pong
        with client.websocket_connect(f"/ws?token={bob_token}") as bob_ws:
            bob_ws.send_json({"event": "ping"})
            pong = bob_ws.receive_json()
            assert pong["event"] == "pong"

        # 6. Direct chat + messaging + persistence + read receipts
        dc = client.post("/api/chats/direct", headers=alice_hdr, json={"target_user_id": bob_id})
        assert dc.status_code == 200
        conv_id = dc.json()["id"]

        msg_res = client.post(
            f"/api/chats/{conv_id}/messages",
            headers=alice_hdr,
            json={"content": "Hello Bob!", "message_type": "text"},
        )
        assert msg_res.status_code == 201
        msg_id = msg_res.json()["id"]

        hist = client.get(f"/api/chats/{conv_id}/messages", headers=bob_hdr)
        assert hist.status_code == 200
        assert len(hist.json()["messages"]) == 1

        read_res = client.post(f"/api/chats/{conv_id}/read", headers=bob_hdr)
        assert read_res.status_code == 200

        hist_alice = client.get(f"/api/chats/{conv_id}/messages", headers=alice_hdr)
        receipts = hist_alice.json()["messages"][0]["receipts"]
        assert any(rc["user_id"] == bob_id and rc["status"] == "read" for rc in receipts)

        # 7. Edit, React, Pin/Archive/Mute, Forward, Delete
        ed = client.put(
            f"/api/chats/messages/{msg_id}",
            headers=alice_hdr,
            json={"content": "Hello Bob (edited)!"},
        )
        assert ed.status_code == 200
        assert ed.json()["is_edited"] is True

        react = client.post(
            f"/api/chats/messages/{msg_id}/reactions",
            headers=bob_hdr,
            json={"emoji": "🔥"},
        )
        assert react.status_code == 200
        assert len(react.json()["reactions"]) == 1

        pref = client.patch(
            f"/api/chats/{conv_id}/preferences",
            headers=alice_hdr,
            json={"is_pinned": True, "is_muted": True},
        )
        assert pref.status_code == 200
        assert pref.json()["is_pinned"] is True

        # 8. Group creation & member management
        grp = client.post(
            "/api/chats/groups",
            headers=alice_hdr,
            json={"name": "ConnectX Team", "description": "Core", "member_ids": [bob_id]},
        )
        assert grp.status_code == 201
        grp_conv_id = grp.json()["id"]

        fwd = client.post(
            f"/api/chats/messages/{msg_id}/forward",
            headers=alice_hdr,
            json={"target_conversation_ids": [grp_conv_id]},
        )
        assert fwd.status_code == 200

        del_msg = client.delete(f"/api/chats/messages/{msg_id}", headers=alice_hdr)
        assert del_msg.status_code == 200
        assert del_msg.json()["is_deleted"] is True

        # 9. Media upload & download
        up_img = client.post(
            "/api/media/upload",
            headers=alice_hdr,
            files={"file": ("test.png", b"\x89PNG\r\n\x1a\nfakeimg", "image/png")},
        )
        assert up_img.status_code == 200
        img_url = up_img.json()["file_url"]
        dl_img = client.get(img_url)
        assert dl_img.status_code == 200

        up_pdf = client.post(
            "/api/media/upload",
            headers=alice_hdr,
            files={"file": ("doc.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )
        assert up_pdf.status_code == 200
        assert up_pdf.json()["file_type"] == "pdf"

        # 10. Notifications, Calls ICE config, Reports, Block/Unblock
        notifs = client.get("/api/notifications", headers=bob_hdr)
        assert notifs.status_code == 200
        assert len(notifs.json()["notifications"]) >= 1

        ice = client.get("/api/calls/ice-config", headers=alice_hdr)
        assert ice.status_code == 200
        assert len(ice.json()["iceServers"]) >= 1

        rep = client.post(
            "/api/reports",
            headers=alice_hdr,
            json={"reported_user_id": bob_id, "reason": "Spam", "details": "Test"},
        )
        assert rep.status_code == 201

        blk = client.post(f"/api/users/{bob_id}/block", headers=alice_hdr)
        assert blk.status_code == 200
        unblk = client.delete(f"/api/users/{bob_id}/block", headers=alice_hdr)
        assert unblk.status_code == 200

        # 11. Admin authorization
        non_admin = client.get("/api/admin/stats", headers=alice_hdr)
        assert non_admin.status_code == 403

        admin_login = client.post(
            "/api/auth/login",
            json={"email": settings.FIRST_ADMIN_EMAIL, "password": settings.FIRST_ADMIN_PASSWORD},
        )
        assert admin_login.status_code == 200
        admin_hdr = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
        admin_stats = client.get("/api/admin/stats", headers=admin_hdr)
        assert admin_stats.status_code == 200
        assert admin_stats.json()["total_users"] >= 3
