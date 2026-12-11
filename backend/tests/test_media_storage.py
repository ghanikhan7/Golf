"""Tests for bundled demo media fallback and Cloudflare R2 persistent storage."""

from __future__ import annotations

from types import SimpleNamespace
from PIL import Image

from app.modules.media import storage


def test_four_demo_media_assets_exist_and_resolve_when_local_missing():
    expected_files = [
        "dest-bandon.png",
        "resort-pinehurst.png",
        "course-augusta.png",
        "course-pebble.png",
    ]
    for name in expected_files:
        path = storage.DEMO_MEDIA_DIR / name
        assert path.exists(), f"Missing demo media file: {path}"
        with Image.open(path) as img:
            img.verify()

    # Verify all 4 seeded production media_assets IDs resolve via fallback even if storage_filename is missing on disk
    for asset_id, expected_demo in storage.DEMO_MEDIA_FALLBACK_BY_ID.items():
        raw, path = storage.read_media_bytes(
            asset_id=asset_id,
            storage_filename="nonexistent-ephemeral-disk-file.png",
            original_filename="unknown.png",
        )
        assert raw is None
        assert path is not None
        assert path.name == expected_demo


def test_r2_storage_puts_object_and_returns_public_url(monkeypatch):
    captured: dict = {}

    class DummyResponse:
        status_code = 200

        def raise_for_status(self):
            return None

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def put(self, url, content, headers):
            captured["url"] = url
            captured["content_len"] = len(content)
            captured["auth"] = headers.get("Authorization", "")
            return DummyResponse()

    fake_settings = SimpleNamespace(
        R2_ACCOUNT_ID="acct123",
        R2_ACCESS_KEY_ID="key123",
        R2_SECRET_ACCESS_KEY="secret456",
        R2_BUCKET_NAME="squeez-media",
        R2_PUBLIC_URL="https://media.squeez.demo",
    )
    monkeypatch.setattr(storage, "get_settings", lambda: fake_settings)
    monkeypatch.setattr(storage.httpx, "Client", DummyClient)

    ref = storage.store_media_bytes("abc123.png", b"fake-png-bytes", "image/png")
    assert ref == "https://media.squeez.demo/abc123.png"
    assert captured["url"] == "https://acct123.r2.cloudflarestorage.com/squeez-media/abc123.png"
    assert captured["content_len"] == len(b"fake-png-bytes")
    assert captured["auth"].startswith("AWS4-HMAC-SHA256 ")
