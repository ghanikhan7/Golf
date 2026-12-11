"""Lightweight httpx client for Google Gemini AI Studio Free Tier (zero LangChain/SDK bloat)."""

import json
import time
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import Settings
from app.core.errors import AppError

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"


@dataclass
class LLMJsonResult:
    data: dict[str, Any]
    prompt_tokens: int
    completion_tokens: int
    provider: str
    model: str


def call_gemini_json(
    *,
    settings: Settings,
    system_instruction: str,
    user_prompt: str,
    response_schema: dict[str, Any] | None = None,
) -> LLMJsonResult:
    """Call Google Gemini generateContent with strict JSON output and zero paid fallback."""
    api_key = settings.GEMINI_API_KEY.strip()
    if not api_key:
        raise AppError("AI_NOT_CONFIGURED", "Gemini API key is not configured.", 503)

    model = settings.AI_MODEL.strip() or "gemini-3.1-flash-lite"
    url = f"{GEMINI_BASE_URL}/{model}:generateContent"

    generation_config: dict[str, Any] = {
        "temperature": 0.2,
        "responseMimeType": "application/json",
    }
    if response_schema is not None:
        generation_config["responseSchema"] = response_schema

    payload: dict[str, Any] = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": generation_config,
    }

    try:
        with httpx.Client(timeout=settings.AI_TIMEOUT_SECONDS) as client:
            resp = client.post(
                url,
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": api_key,
                },
                json=payload,
            )
            if resp.status_code == 503:
                time.sleep(1.5)
                resp = client.post(
                    url,
                    headers={
                        "Content-Type": "application/json",
                        "x-goog-api-key": api_key,
                    },
                    json=payload,
                )
    except httpx.TimeoutException as exc:
        raise AppError(
            "AI_PROVIDER_TIMEOUT",
            "The AI service timed out. Please try again in a moment.",
            504,
        ) from exc
    except httpx.HTTPError as exc:
        raise AppError(
            "AI_PROVIDER_UNAVAILABLE",
            "Could not reach the free-tier AI provider.",
            503,
        ) from exc

    if resp.status_code == 429:
        raise AppError(
            "AI_FREE_QUOTA_EXHAUSTED",
            "Google Gemini free-tier quota is temporarily exhausted. No paid fallback is used.",
            429,
        )
    if resp.status_code in (401, 403):
        raise AppError(
            "AI_AUTH_ERROR",
            "Server AI credentials were rejected by the provider.",
            503,
        )
    if resp.status_code == 404:
        raise AppError(
            "AI_MODEL_UNAVAILABLE",
            f"Configured Gemini model '{model}' is not available for this API key. Update AI_MODEL.",
            502,
        )
    if resp.status_code == 503:
        raise AppError(
            "AI_PROVIDER_BUSY",
            "Google Gemini free tier is temporarily experiencing high demand. Please retry shortly.",
            503,
        )
    if resp.status_code >= 400:
        raise AppError(
            "AI_PROVIDER_ERROR",
            f"AI provider returned HTTP {resp.status_code}.",
            502,
        )

    try:
        body = resp.json()
        candidates = body.get("candidates") or []
        parts = candidates[0]["content"]["parts"]
        raw_text = "".join(p.get("text", "") for p in parts).strip()
        if raw_text.startswith("```"):
            raw_text = raw_text.strip("`").removeprefix("json").strip()
        parsed = json.loads(raw_text)
        if not isinstance(parsed, dict):
            raise ValueError("Expected JSON object from LLM.")
    except (KeyError, IndexError, ValueError, json.JSONDecodeError) as exc:
        raise AppError(
            "AI_INVALID_OUTPUT",
            "AI returned an invalid structured response; output was rejected by validation.",
            502,
        ) from exc

    usage = body.get("usageMetadata") or {}
    return LLMJsonResult(
        data=parsed,
        prompt_tokens=int(usage.get("promptTokenCount") or 0),
        completion_tokens=int(usage.get("candidatesTokenCount") or 0),
        provider="gemini",
        model=model,
    )
