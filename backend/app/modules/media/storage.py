"""Persistent media storage abstraction: Cloudflare R2 (SigV4 over httpx) + local disk + bundled demo assets."""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import hmac
from pathlib import Path
from urllib.parse import quote

import httpx

from app.core.config import get_settings

UPLOAD_DIR = Path(__file__).resolve().parents[3] / "storage" / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

DEMO_MEDIA_DIR = Path(__file__).resolve().parents[2] / "assets" / "demo_media"

# Maps existing seeded demo MediaAsset original_filename or ID to tracked demo images
# so production deployments on ephemeral filesystems (e.g. Render) always serve them cleanly.
DEMO_MEDIA_FALLBACK_BY_FILENAME: dict[str, str] = {
    "dest-bandon.png": "dest-bandon.png",
    "resort-clubhouse.png": "resort-pinehurst.png",
    "resort-pinehurst.png": "resort-pinehurst.png",
    "group-social.png": "course-augusta.png",
    "course-augusta.png": "course-augusta.png",
    "dest-pinehurst.png": "course-pebble.png",
    "course-pebble.png": "course-pebble.png",
}

DEMO_MEDIA_FALLBACK_BY_ID: dict[str, str] = {
    "0990116b-2d39-4793-9f3a-5bc153666d69": "dest-bandon.png",
    "54db3b42-71cd-4d8b-b333-74c244d9dc3a": "resort-pinehurst.png",
    "6713b701-e4e9-4ea0-9a3b-718ecbedaf9d": "course-augusta.png",
    "a78010f4-5a07-4c1e-9afc-3d5603c63ed2": "course-pebble.png",
}


def is_r2_configured() -> bool:
    """Return True when Cloudflare R2 credentials and bucket are configured."""
    s = get_settings()
    return bool(
        s.R2_ACCOUNT_ID.strip()
        and s.R2_ACCESS_KEY_ID.strip()
        and s.R2_SECRET_ACCESS_KEY.strip()
        and s.R2_BUCKET_NAME.strip()
    )


def _sign(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _sigv4_headers(
    method: str,
    host: str,
    canonical_uri: str,
    payload: bytes,
    content_type: str | None = None,
) -> dict[str, str]:
    """Build AWS Signature Version 4 headers for Cloudflare R2 S3-compatible requests."""
    s = get_settings()
    now = datetime.now(timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    region = "auto"
    service = "s3"

    payload_hash = hashlib.sha256(payload).hexdigest()
    headers_to_sign: dict[str, str] = {
        "host": host,
        "x-amz-content-sha256": payload_hash,
        "x-amz-date": amz_date,
    }
    if content_type:
        headers_to_sign["content-type"] = content_type

    sorted_keys = sorted(headers_to_sign.keys())
    canonical_headers = "".join(f"{k}:{headers_to_sign[k]}\n" for k in sorted_keys)
    signed_headers = ";".join(sorted_keys)

    canonical_request = "\n".join(
        [
            method,
            canonical_uri,
            "",
            canonical_headers,
            signed_headers,
            payload_hash,
        ]
    )
    credential_scope = f"{date_stamp}/{region}/{service}/aws4_request"
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
        ]
    )

    k_date = _sign(("AWS4" + s.R2_SECRET_ACCESS_KEY.strip()).encode("utf-8"), date_stamp)
    k_region = _sign(k_date, region)
    k_service = _sign(k_region, service)
    k_signing = _sign(k_service, "aws4_request")
    signature = hmac.new(k_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    authorization = (
        f"AWS4-HMAC-SHA256 Credential={s.R2_ACCESS_KEY_ID.strip()}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )
    out = {
        "Authorization": authorization,
        "x-amz-date": amz_date,
        "x-amz-content-sha256": payload_hash,
    }
    if content_type:
        out["Content-Type"] = content_type
    return out


def _r2_endpoint_and_uri(object_key: str) -> tuple[str, str, str]:
    s = get_settings()
    host = f"{s.R2_ACCOUNT_ID.strip()}.r2.cloudflarestorage.com"
    bucket = quote(s.R2_BUCKET_NAME.strip(), safe="")
    encoded_key = quote(object_key.lstrip("/"), safe="/-_.~")
    canonical_uri = f"/{bucket}/{encoded_key}"
    url = f"https://{host}{canonical_uri}"
    return host, canonical_uri, url


def _extract_r2_key(storage_filename: str) -> str | None:
    if storage_filename.startswith("r2://"):
        return storage_filename[len("r2://") :].lstrip("/")
    s = get_settings()
    pub = s.R2_PUBLIC_URL.strip().rstrip("/")
    if pub and storage_filename.startswith(pub + "/"):
        return storage_filename[len(pub) + 1 :].lstrip("/")
    return None


def store_media_bytes(object_key: str, raw: bytes, content_type: str) -> str:
    """Persist image bytes to Cloudflare R2 if configured, otherwise to local UPLOAD_DIR.

    Returns the value to store in MediaAsset.storage_filename (existing DB column).
    """
    if is_r2_configured():
        host, canonical_uri, url = _r2_endpoint_and_uri(object_key)
        headers = _sigv4_headers("PUT", host, canonical_uri, raw, content_type=content_type)
        with httpx.Client(timeout=20.0) as client:
            resp = client.put(url, content=raw, headers=headers)
            resp.raise_for_status()
        pub = get_settings().R2_PUBLIC_URL.strip().rstrip("/")
        if pub:
            return f"{pub}/{object_key.lstrip('/')}"
        return f"r2://{object_key.lstrip('/')}"

    dest = UPLOAD_DIR / object_key
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(raw)
    return object_key


def read_media_bytes(
    *,
    asset_id: str,
    storage_filename: str,
    original_filename: str,
) -> tuple[bytes | None, Path | None]:
    """Resolve media content from R2, public HTTPS URL, local UPLOAD_DIR, or tracked demo assets.

    Returns (raw_bytes, local_path). Exactly one is non-None when found.
    """
    # 1. Public HTTPS URL (e.g. Cloudflare R2 public URL)
    if storage_filename.startswith("https://") or storage_filename.startswith("http://"):
        with httpx.Client(timeout=15.0, follow_redirects=True) as client:
            resp = client.get(storage_filename)
            if resp.status_code == 200:
                return resp.content, None
        return None, None

    # 2. Private Cloudflare R2 object key (r2://...)
    if storage_filename.startswith("r2://") and is_r2_configured():
        key = storage_filename[len("r2://") :].lstrip("/")
        host, canonical_uri, url = _r2_endpoint_and_uri(key)
        headers = _sigv4_headers("GET", host, canonical_uri, b"")
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(url, headers=headers)
            if resp.status_code == 200:
                return resp.content, None
        return None, None

    # 3. Local UPLOAD_DIR file
    local_path = UPLOAD_DIR / storage_filename
    if local_path.exists() and local_path.is_file():
        return None, local_path

    # 4. Bundled tracked demo media fallback (for seeded demo assets on ephemeral disks)
    demo_name = (
        DEMO_MEDIA_FALLBACK_BY_ID.get(asset_id)
        or DEMO_MEDIA_FALLBACK_BY_FILENAME.get(original_filename.lower())
        or DEMO_MEDIA_FALLBACK_BY_FILENAME.get(storage_filename.lower())
    )
    if demo_name:
        demo_path = DEMO_MEDIA_DIR / demo_name
        if demo_path.exists() and demo_path.is_file():
            return None, demo_path

    return None, None


def delete_media_object(storage_filename: str) -> None:
    """Best-effort delete of stored media from R2 or local UPLOAD_DIR."""
    r2_key = _extract_r2_key(storage_filename)
    if r2_key and is_r2_configured():
        try:
            host, canonical_uri, url = _r2_endpoint_and_uri(r2_key)
            headers = _sigv4_headers("DELETE", host, canonical_uri, b"")
            with httpx.Client(timeout=15.0) as client:
                client.delete(url, headers=headers)
        except Exception:
            pass
        return

    if not storage_filename.startswith(("http://", "https://", "r2://")):
        local_path = UPLOAD_DIR / storage_filename
        if local_path.exists():
            local_path.unlink(missing_ok=True)
