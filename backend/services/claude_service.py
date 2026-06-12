"""
Thin wrapper around the Anthropic SDK.
All agents call through here so retry logic and model config stay in one place.
"""
import json
import anthropic
from tenacity import retry, stop_after_attempt, wait_exponential
from config import get_settings

_client: anthropic.AsyncAnthropic | None = None


def get_client() -> anthropic.AsyncAnthropic:
    global _client
    if _client is None:
        _client = anthropic.AsyncAnthropic(api_key=get_settings().anthropic_api_key)
    return _client


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=10))
async def complete(
    system: str,
    user: str,
    max_tokens: int = 4096,
    temperature: float = 0.2,
) -> str:
    """Single-turn completion. Returns the text response."""
    settings = get_settings()
    message = await get_client().messages.create(
        model=settings.claude_model,
        max_tokens=max_tokens,
        temperature=temperature,
        system=system,
        messages=[{"role": "user", "content": user}],
    )
    return message.content[0].text


@retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=10))
async def complete_json(
    system: str,
    user: str,
    max_tokens: int = 4096,
) -> dict | list:
    """Like complete() but parses the response as JSON."""
    raw = await complete(
        system=system + "\n\nYou MUST respond with valid JSON only. No markdown fences.",
        user=user,
        max_tokens=max_tokens,
    )
    # Strip accidental markdown fences
    cleaned = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    return json.loads(cleaned)
