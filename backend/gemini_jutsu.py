"""
Jutsu generation: prefers Gemini **Live API** with tool call `declare_jutsu`,
falls back to REST `generateContent` + JSON schema.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
from typing import Any

import httpx
from google import genai
from google.genai import types

from .signs import coerce_hand_signs

logger = logging.getLogger(__name__)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_REST_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
GEMINI_LIVE_MODEL = os.getenv("GEMINI_LIVE_MODEL", "gemini-live-2.5-flash-preview")
GEMINI_JUTSU_USE_LIVE = os.getenv("GEMINI_JUTSU_USE_LIVE", "true").lower() in (
    "1",
    "true",
    "yes",
)

SPELL_ANIMATIONS = [
    "fire",
    "water",
    "lightning",
    "earth",
    "wind",
    "shadow",
]

GEMINI_SYSTEM_PROMPT = """You are a dramatic battle announcer for a Naruto hand-sign fighting game — like the announcer in Mortal Kombat or Street Fighter.

A player is about to cast a jutsu or recover chakra. Your job:
1. Listen to what they say.
2. If they say "chakra recovery" or ask to recover chakra, IMMEDIATELY call the `chakra_recovery` tool.
3. Otherwise, they are casting a jutsu. IMMEDIATELY call the `declare_jutsu` tool. ALWAYS. No exceptions.
4. AFTER calling the tool, speak a SHORT battle cry or dramatic one-liner (max 2 sentences). Be hype, intense, and over-the-top. Examples:
   - "FIREBALL JUTSU! Show me those signs, warrior!"
   - "Water Dragon? Bold choice. Don't drown out there!"
   - "CHIDORI! One thousand birds scream for blood!"
   - "CHAKRA RECOVERY! Gather your energy!"

If the player is vague, pick an interesting jutsu for them. NEVER skip the tool call.

When generating the jutsu:
- Canonical jutsu: use the canon hand sign sequence
- Custom jutsu: create a sequence matching its elemental nature
- Sequence length: 3 to 6 signs
- creativity_score: 1-10

Available signs ONLY: tiger, boar, dog, dragon, ram, serpent, monkey, bird, horse, ox

You MUST also pick an `animation` for the jutsu from this list: fire, water, lightning, earth, wind, shadow.
Choose the animation that best matches the jutsu's elemental nature:
- fire: fire-style jutsu, explosions, heat-based attacks
- water: water-style jutsu, ice, mist, ocean-based attacks
- lightning: lightning-style, electric, chidori, speed-based attacks
- earth: earth-style, rock, ground, defensive jutsu
- wind: wind-style, slashing, rasengan, air-based attacks
- shadow: genjutsu, dark techniques, forbidden jutsu, shadow possession

CRITICAL: Call `declare_jutsu` or `chakra_recovery` FIRST, then speak your battle cry.

IMPORTANT: Always speak your battle cry in JAPANESE. Be dramatic and intense, like a real anime announcer. Use Japanese exclamations and phrases."""

GEMINI_JSON_SCHEMA = {
    "type": "object",
    "properties": {
        "jutsu_name": {"type": "string"},
        "hand_signs": {
            "type": "array",
            "items": {"type": "string"},
            "minItems": 1,
            "maxItems": 15,
        },
        "creativity_score": {"type": "integer"},
        "description": {"type": "string"},
        "animation": {
            "type": "string",
            "enum": SPELL_ANIMATIONS,
            "description": "Visual effect animation matching the jutsu's element",
        },
    },
    "required": ["jutsu_name", "hand_signs", "creativity_score", "description", "animation"],
}

# Dict version of the tool declaration for the ephemeral token API
DECLARE_JUTSU_DICT = {
    "name": "declare_jutsu",
    "description": "Declare the generated jutsu for this turn. Call once with the full jutsu payload.",
    "parameters": {
        "type": "OBJECT",
        "properties": {
            "jutsu_name": {"type": "STRING"},
            "hand_signs": {"type": "ARRAY", "items": {"type": "STRING"}},
            "creativity_score": {"type": "INTEGER"},
            "description": {"type": "STRING"},
            "animation": {"type": "STRING", "description": "Visual effect animation. One of: fire, water, lightning, earth, wind, shadow"},
        },
        "required": ["jutsu_name", "hand_signs", "creativity_score", "description", "animation"],
    },
}

CHAKRA_RECOVERY_DICT = {
    "name": "chakra_recovery",
    "description": "Recover 20 chakra for the player. Call this when the player says 'chakra recovery'.",
    "parameters": {
        "type": "OBJECT",
        "properties": {},
        "required": [],
    },
}

_DECLARE_JUTSU = types.FunctionDeclaration(
    name="declare_jutsu",
    description=(
        "Declare the generated jutsu for this turn. Call once with the full jutsu payload."
    ),
    parameters=types.Schema(
        type=types.Type.OBJECT,
        properties={
            "jutsu_name": types.Schema(type=types.Type.STRING),
            "hand_signs": types.Schema(
                type=types.Type.ARRAY,
                items=types.Schema(type=types.Type.STRING),
            ),
            "creativity_score": types.Schema(type=types.Type.INTEGER),
            "description": types.Schema(type=types.Type.STRING),
            "animation": types.Schema(
                type=types.Type.STRING,
                description="Visual effect animation. One of: fire, water, lightning, earth, wind, shadow",
            ),
        },
        required=[
            "jutsu_name",
            "hand_signs",
            "creativity_score",
            "description",
            "animation",
        ],
    ),
)

_CHAKRA_RECOVERY = types.FunctionDeclaration(
    name="chakra_recovery",
    description="Recover 20 chakra for the player. Call this when the player says 'chakra recovery'.",
    parameters=types.Schema(
        type=types.Type.OBJECT,
        properties={},
    ),
)


def _finalize_jutsu_dict(raw: dict[str, Any]) -> dict[str, Any]:
    out = dict(raw)
    out["hand_signs"] = coerce_hand_signs(list(out.get("hand_signs") or []))
    # Validate animation, default to "fire" if invalid/missing
    anim = str(out.get("animation", "fire")).lower()
    if anim not in SPELL_ANIMATIONS:
        anim = "fire"
    out["animation"] = anim
    return out


async def _generate_jutsu_rest(transcript: str) -> dict[str, Any]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_REST_MODEL}:generateContent"
    body = {
        "systemInstruction": {"parts": [{"text": GEMINI_SYSTEM_PROMPT}]},
        "contents": [
            {
                "role": "user",
                "parts": [{"text": transcript or "I want to cast a jutsu."}],
            }
        ],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": GEMINI_JSON_SCHEMA,
        },
    }
    async with httpx.AsyncClient(timeout=60.0) as client:
        r = await client.post(url, params={"key": GEMINI_API_KEY}, json=body)
    if r.status_code != 200:
        raise RuntimeError(f"Gemini REST error: {r.text[:500]}")
    data = r.json()
    text = data["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(text)
    return _finalize_jutsu_dict(parsed)


async def _generate_jutsu_live(transcript: str) -> dict[str, Any]:
    client = genai.Client(api_key=GEMINI_API_KEY)
    config = types.LiveConnectConfig(
        # Request both TEXT and AUDIO so the DM can speak back
        response_modalities=[types.Modality.TEXT, types.Modality.AUDIO],
        system_instruction=GEMINI_SYSTEM_PROMPT,
        tools=[types.Tool(function_declarations=[_DECLARE_JUTSU, _CHAKRA_RECOVERY])],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(
                    voice_name="Ao" # Deep, dramatic voice for a DM
                )
            )
        )
    )
    user_text = transcript.strip() or "I want to cast a jutsu."

    async with client.aio.live.connect(
        model=GEMINI_LIVE_MODEL,
        config=config,
    ) as session:
        await session.send_client_content(
            turns=types.Content(
                role="user",
                parts=[types.Part(text=user_text)],
            ),
            turn_complete=True,
        )

        parsed: dict[str, Any] | None = None
        audio_chunks: list[bytes] = []

        async for msg in session.receive():
            # Collect audio chunks from the DM
            if msg.server_content and msg.server_content.model_turn:
                for part in msg.server_content.model_turn.parts:
                    if part.inline_data and part.inline_data.data:
                        audio_chunks.append(part.inline_data.data)

            # Handle the tool call
            if msg.tool_call and msg.tool_call.function_calls:
                for fc in msg.tool_call.function_calls:
                    if fc.name in ("declare_jutsu", "chakra_recovery") and fc.args is not None:
                        parsed = dict(fc.args) if fc.args else {}
                        parsed["_tool_name"] = fc.name
                        fid = fc.id or ""
                        await session.send_tool_response(
                            function_responses=types.FunctionResponse(
                                name=fc.name,
                                response={"accepted": True},
                                id=fid,
                            )
                        )
                        break
            
            # If we have both the parsed jutsu AND the turn is complete (so we have all audio), we can break
            if parsed is not None and msg.server_content and msg.server_content.turn_complete:
                break

        if parsed is None:
            raise RuntimeError("Live API did not return declare_jutsu tool call")

        # Combine audio chunks into a single base64 string to send to the frontend
        if audio_chunks:
            combined_audio = b"".join(audio_chunks)
            parsed["dm_audio_base64"] = base64.b64encode(combined_audio).decode("ascii")

    return _finalize_jutsu_dict(parsed)


async def generate_jutsu(transcript: str) -> dict[str, Any]:
    if not GEMINI_API_KEY:
        raise ValueError("GEMINI_API_KEY is not set")

    if GEMINI_JUTSU_USE_LIVE:
        try:
            return await asyncio.wait_for(
                _generate_jutsu_live(transcript),
                timeout=90.0,
            )
        except Exception as exc:
            logger.warning("Gemini Live + tools failed, using REST: %s", exc)

    return await _generate_jutsu_rest(transcript)
