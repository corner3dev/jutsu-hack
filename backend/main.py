import asyncio
import base64
import json
import os
import re
import tempfile
import time
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from inference_sdk import InferenceHTTPClient
from pydantic import BaseModel, Field
from fishjam import FishjamClient, RoomOptions, PeerOptions

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")

FRONTEND_DIR = ROOT_DIR / "frontend" / "dist"

ROBOFLOW_API_URL = os.getenv("ROBOFLOW_API_URL", "https://serverless.roboflow.com")
ROBOFLOW_API_KEY = os.getenv("ROBOFLOW_API_KEY", "")
ROBOFLOW_MODEL_ID = os.getenv("ROBOFLOW_MODEL_ID", "naruto-handsigns-nb6j7/4")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
GEMINI_LIVE_MODEL = os.getenv("GEMINI_LIVE_MODEL", "gemini-3.1-flash-live-preview")

FISHJAM_URL = os.getenv("FISHJAM_URL", "http://localhost:5002")
FISHJAM_BEARER_TOKEN = os.getenv("FISHJAM_BEARER_TOKEN", "development")

try:
    fishjam_client = FishjamClient(fishjam_id=FISHJAM_URL, management_token=FISHJAM_BEARER_TOKEN)
except Exception as e:
    print(f"Warning: Failed to initialize Fishjam client: {e}")
    fishjam_client = None

from .gemini_jutsu import generate_jutsu, GEMINI_SYSTEM_PROMPT, DECLARE_JUTSU_DICT, CHAKRA_RECOVERY_DICT, SPELL_ANIMATIONS
from .signs import VALID_SIGNS, coerce_hand_signs, normalize_sign

roboflow_client = InferenceHTTPClient(api_url=ROBOFLOW_API_URL, api_key=ROBOFLOW_API_KEY)

app = FastAPI(title="Naruto Hand Sign Battle")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@dataclass
class PlayerState:
    hp: int = 100
    chakra: int = 100


@dataclass
class PendingJutsu:
    jutsu_name: str
    hand_signs: list[str]
    creativity_score: int
    description: str
    started_at: float
    animation: str = "fire"
    validated_count: int = 0


@dataclass
class GameState:
    id: str
    players: dict[int, PlayerState] = field(default_factory=lambda: {1: PlayerState(), 2: PlayerState()})
    phase: str = "waiting"
    pending: dict[int, PendingJutsu] = field(default_factory=dict)


games: dict[str, GameState] = {}
fishjam_rooms: dict[str, str] = {}

STATE_FILE = ROOT_DIR / "games_state.json"

def save_games() -> None:
    data = {}
    for gid, g in games.items():
        data[gid] = asdict(g)
    try:
        with open(STATE_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f)
    except Exception as e:
        print(f"Failed to save games state: {e}")

def load_games() -> None:
    if not STATE_FILE.exists():
        return
    try:
        with open(STATE_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        for gid, gdata in data.items():
            players = {
                int(k): PlayerState(**v) for k, v in gdata.get("players", {}).items()
            }
            pending_data = gdata.get("pending", {})
            if isinstance(pending_data, dict) and pending_data and "jutsu_name" not in pending_data:
                pending = {int(k): PendingJutsu(**v) for k, v in pending_data.items()}
            elif pending_data:
                pending = {gdata.get("current_turn", 1): PendingJutsu(**pending_data)}
            else:
                pending = {}
            games[gid] = GameState(
                id=gdata["id"],
                players=players,
                phase=gdata.get("phase", "waiting"),
                pending=pending
            )
    except Exception as e:
        print(f"Failed to load games state: {e}")

load_games()

class ConnectionManager:
    def __init__(self) -> None:
        # Track game websockets: game_id -> {player_id: list[WebSocket]}
        self._by_game: dict[str, dict[int, list[WebSocket]]] = {}

    async def connect(self, game_id: str, player_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        if game_id not in self._by_game:
            self._by_game[game_id] = {}
        if player_id not in self._by_game[game_id]:
            self._by_game[game_id][player_id] = []
        self._by_game[game_id][player_id].append(websocket)
        await self.broadcast_game(game_id)

    def disconnect(self, game_id: str, player_id: int, websocket: WebSocket) -> None:
        conns = self._by_game.get(game_id, {}).get(player_id, [])
        if websocket in conns:
            conns.remove(websocket)
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self.broadcast_game(game_id))
        except RuntimeError:
            pass

    def get_connected_players(self, game_id: str) -> set[int]:
        # Consider a player connected if they have a game websocket
        game_conns = self._by_game.get(game_id, {})
        return {pid for pid, websockets in game_conns.items() if websockets}

    async def broadcast_game(self, game_id: str) -> None:
        payload = game_public_state(game_id)
        if payload is None:
            return
        message = json.dumps({"type": "game_state", "payload": payload})
        for pid_websockets in self._by_game.get(game_id, {}).values():
            for ws in list(pid_websockets):
                try:
                    await ws.send_text(message)
                except Exception:
                    pass

manager = ConnectionManager()


_last_seen: dict[str, dict[int, float]] = {}

def game_public_state(game_id: str) -> dict[str, Any] | None:
    g = games.get(game_id)
    if not g:
        return None
    p1, p2 = g.players[1], g.players[2]
    
    def format_pending(p: PendingJutsu | None) -> dict[str, Any] | None:
        if not p:
            return None
        return {
            "jutsu_name": p.jutsu_name,
            "hand_signs": p.hand_signs,
            "creativity_score": p.creativity_score,
            "description": p.description,
            "started_at": p.started_at,
            "validated_count": p.validated_count,
            "total_signs": len(p.hand_signs),
            "animation": p.animation,
        }

    now = time.time()
    seen = _last_seen.get(game_id, {})
    # Combine websocket connections and recent polling
    ws_connected = manager.get_connected_players(game_id)
    poll_connected = {pid for pid, ts in seen.items() if now - ts < 2.0}
    connected = list(ws_connected | poll_connected)

    # Auto-start game when both players are connected
    if g.phase == "waiting" and 1 in connected and 2 in connected:
        g.phase = "active"
        save_games()

    return {
        "game_id": game_id,
        "phase": g.phase,
        "player1": {"hp": p1.hp, "chakra": p1.chakra},
        "player2": {"hp": p2.hp, "chakra": p2.chakra},
        "winner": _winner_id(g),
        "player1_pending": format_pending(g.pending.get(1)),
        "player2_pending": format_pending(g.pending.get(2)),
        "connected_players": connected,
    }


def _winner_id(g: GameState) -> int | None:
    if g.players[1].hp <= 0:
        return 2
    if g.players[2].hp <= 0:
        return 1
    return None


class TranscribeAudioRequest(BaseModel):
    audio_base64: str
    mime_type: str = "audio/webm"


@app.post("/api/transcribe-audio")
async def transcribe_audio(req: TranscribeAudioRequest) -> dict[str, str]:
    """Speech-to-text via Gemini when Live API is unavailable (browser sends recorded audio)."""
    if not GEMINI_API_KEY:
        raise HTTPException(
            status_code=500,
            detail="Set GEMINI_API_KEY environment variable for transcription.",
        )
    raw = req.audio_base64.split(",", 1)[1] if "," in req.audio_base64 else req.audio_base64
    try:
        audio_bytes = base64.b64decode(raw)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Invalid audio base64.") from exc
    b64 = base64.b64encode(audio_bytes).decode("ascii")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
    body = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"inlineData": {"mimeType": req.mime_type, "data": b64}},
                    {
                        "text": (
                            "Transcribe the user's speech. Return ONLY the spoken words in English, "
                            "no quotes or preamble."
                        ),
                    },
                ],
            }
        ],
    }
    async with httpx.AsyncClient(timeout=120.0) as client:
        r = await client.post(url, params={"key": GEMINI_API_KEY}, json=body)
    if r.status_code != 200:
        raise HTTPException(status_code=502, detail=f"Gemini transcription error: {r.text[:500]}")
    data = r.json()
    try:
        text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
    except (KeyError, IndexError) as exc:
        raise HTTPException(status_code=502, detail="Invalid transcription response.") from exc
    return {"transcript": text}


class FrameRequest(BaseModel):
    image: str


def _decode_base64_image(payload: str) -> bytes:
    image_data = payload.split(",", 1)[1] if "," in payload else payload
    try:
        return base64.b64decode(image_data)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Invalid base64 image data.") from exc


def _extract_prediction(inference_result: Any) -> dict[str, Any]:
    if not isinstance(inference_result, dict):
        return {"label": "unknown", "confidence": None}

    predictions = inference_result.get("predictions")
    if isinstance(predictions, list) and predictions:
        top = max(predictions, key=lambda item: item.get("confidence", 0))
        return {
            "label": top.get("class") or top.get("label") or "unknown",
            "confidence": top.get("confidence"),
        }

    if isinstance(predictions, dict):
        return {
            "label": predictions.get("class")
            or predictions.get("label")
            or predictions.get("top")
            or "unknown",
            "confidence": predictions.get("confidence"),
        }

    if "class" in inference_result or "label" in inference_result:
        return {
            "label": inference_result.get("class") or inference_result.get("label"),
            "confidence": inference_result.get("confidence"),
        }

    return {"label": "unknown", "confidence": None}


def _run_roboflow_infer(image_bytes: bytes) -> dict[str, Any]:
    with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as temp_image:
        temp_image.write(image_bytes)
        temp_path = temp_image.name
    try:
        result = roboflow_client.infer(temp_path, model_id=ROBOFLOW_MODEL_ID)
    finally:
        try:
            os.remove(temp_path)
        except OSError:
            pass
    prediction = _extract_prediction(result)
    return {"prediction": prediction, "raw_result": result}


@app.post("/api/game/create")
async def create_game() -> dict[str, str]:
    gid = str(uuid.uuid4())
    games[gid] = GameState(id=gid)
    save_games()
    
    # Also create a room in Fishjam if available
    if fishjam_client:
        try:
            import requests
            # The python SDK has a bug with parsing the response, so we'll use raw HTTP requests
            resp = requests.post(
                f"{FISHJAM_URL}/room",
                headers={"Authorization": f"Bearer {FISHJAM_BEARER_TOKEN}"},
                json={"videoCodec": "h264"}
            )
            if resp.status_code == 201:
                room_id = resp.json()["data"]["room"]["id"]
                fishjam_rooms[gid] = room_id
            else:
                print(f"Failed to create Fishjam room: {resp.text}")
        except Exception as e:
            print(f"Failed to create Fishjam room: {e}")

    await manager.broadcast_game(gid)
    return {"game_id": gid}

class JoinGameRequest(BaseModel):
    game_id: str
    player_id: int

@app.post("/api/game/join")
async def join_game(req: JoinGameRequest) -> dict[str, Any]:
    if req.game_id not in games:
        raise HTTPException(status_code=404, detail="Game not found")
    
    response = {"game_id": req.game_id}
    
    if fishjam_client:
        try:
            import requests
            room_id = fishjam_rooms.get(req.game_id, req.game_id)
            resp = requests.post(
                f"{FISHJAM_URL}/room/{room_id}/peer",
                headers={"Authorization": f"Bearer {FISHJAM_BEARER_TOKEN}"},
                json={"type": "webrtc", "options": {"subscribeMode": "auto"}}
            )
            if resp.status_code != 201 and "does not exist" in resp.text:
                room_resp = requests.post(
                    f"{FISHJAM_URL}/room",
                    headers={"Authorization": f"Bearer {FISHJAM_BEARER_TOKEN}"},
                    json={"videoCodec": "h264"}
                )
                if room_resp.status_code == 201:
                    room_id = room_resp.json()["data"]["room"]["id"]
                    fishjam_rooms[req.game_id] = room_id
                    resp = requests.post(
                        f"{FISHJAM_URL}/room/{room_id}/peer",
                        headers={"Authorization": f"Bearer {FISHJAM_BEARER_TOKEN}"},
                        json={"type": "webrtc", "options": {"subscribeMode": "auto"}}
                    )
                else:
                    print(f"Failed to create Fishjam room: {room_resp.text}")
            if resp.status_code == 201:
                data = resp.json()["data"]
                response["fishjam"] = {
                    "peer_id": data["peer"]["id"],
                    "token": data["token"],
                    "url": FISHJAM_URL
                }
            else:
                print(f"Failed to create Fishjam peer: {resp.text}")
        except Exception as e:
            print(f"Failed to create Fishjam peer: {e}")
            
    return response


class GeminiTokenRequest(BaseModel):
    game_id: str
    player_id: int = Field(ge=1, le=2)


@app.post("/api/gemini-token")
async def gemini_token(req: GeminiTokenRequest) -> dict[str, Any]:
    """Issue an ephemeral Gemini token for the frontend to open a Live session."""
    if not GEMINI_API_KEY:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured.")

    g = games.get(req.game_id)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found.")
    if _winner_id(g) is not None:
        raise HTTPException(status_code=400, detail="Game already ended.")
    if g.phase != "active":
        raise HTTPException(status_code=400, detail="Game not active.")
    if req.player_id in g.pending:
        raise HTTPException(status_code=400, detail="Already casting.")

    from datetime import datetime, timedelta, timezone
    from google import genai as genai_sdk

    now = datetime.now(tz=timezone.utc)

    try:
        client = genai_sdk.Client(
            api_key=GEMINI_API_KEY,
            http_options={"api_version": "v1alpha"},
        )
        token = client.auth_tokens.create(
            config={
                "uses": 1,
                "expire_time": now + timedelta(minutes=30),
                "new_session_expire_time": now + timedelta(minutes=2),
                "http_options": {"api_version": "v1alpha"},
            }
        )
        print(f"[gemini-token] token created: {token.name[:20]}...")
    except Exception as e:
        print(f"[gemini-token] error: {e}")
        raise HTTPException(status_code=502, detail=f"Ephemeral token error: {e}") from e

    return {
        "token": token.name,
        "model": GEMINI_LIVE_MODEL,
        "system_prompt": GEMINI_SYSTEM_PROMPT,
        "tools": [DECLARE_JUTSU_DICT, CHAKRA_RECOVERY_DICT],
    }


@app.get("/api/game/{game_id}")
async def get_game(game_id: str) -> dict[str, Any]:
    g = games.get(game_id)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found.")
    return {
        "game_id": game_id,
        "finished": _winner_id(g) is not None,
        "winner": _winner_id(g),
    }


@app.get("/api/game/{game_id}/state")
async def get_game_state(game_id: str, player_id: int = 0) -> dict[str, Any]:
    g = games.get(game_id)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found.")
    if player_id > 0:
        if game_id not in _last_seen:
            _last_seen[game_id] = {}
        _last_seen[game_id][player_id] = time.time()
    state = game_public_state(game_id)
    if state is None:
        raise HTTPException(status_code=404, detail="Game not found.")
    return state


class ChakraRecoveryRequest(BaseModel):
    game_id: str
    player_id: int = Field(ge=1, le=2)

@app.post("/api/chakra-recovery")
async def chakra_recovery(req: ChakraRecoveryRequest) -> dict[str, Any]:
    g = games.get(req.game_id)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found.")
    if _winner_id(g) is not None:
        raise HTTPException(status_code=400, detail="Game already ended.")
    if g.phase != "active":
        raise HTTPException(status_code=400, detail="Game not active.")

    p = g.players[req.player_id]
    p.chakra = min(100, p.chakra + 20)
    
    save_games()
    await manager.broadcast_game(req.game_id)

    return {
        "result": "success",
        "narration": "Chakra recovered! +20 CP.",
        "state": game_public_state(req.game_id),
    }

class StartTurnRequest(BaseModel):
    game_id: str
    player_id: int = Field(ge=1, le=2)
    transcript: str = ""
    # Optional pre-generated jutsu from frontend Gemini Live session
    jutsu_name: str | None = None
    hand_signs: list[str] | None = None
    creativity_score: int | None = None
    description: str | None = None
    animation: str | None = None


@app.post("/api/start-turn")
async def start_turn(req: StartTurnRequest) -> dict[str, Any]:
    g = games.get(req.game_id)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found.")
    if _winner_id(g) is not None:
        raise HTTPException(status_code=400, detail="Game already ended.")
    if g.phase != "active":
        raise HTTPException(status_code=400, detail="Game not active.")
    if req.player_id in g.pending:
        raise HTTPException(status_code=400, detail="Already casting.")

    # Use pre-generated jutsu from frontend if all fields provided
    if req.jutsu_name and req.hand_signs and req.creativity_score is not None and req.description:
        jutsu = {
            "jutsu_name": req.jutsu_name,
            "hand_signs": req.hand_signs,
            "creativity_score": max(1, min(10, req.creativity_score)),
            "description": req.description,
            "animation": req.animation or "fire",
        }
    else:
        try:
            jutsu = await generate_jutsu(req.transcript)
            if jutsu.get("_tool_name") == "chakra_recovery":
                # Handle fallback chakra recovery if they used the transcript route
                me = g.players[req.player_id]
                me.chakra = min(100, me.chakra + 20)
                save_games()
                await manager.broadcast_game(req.game_id)
                return {
                    "jutsu_name": "Chakra Recovery",
                    "hand_signs": [],
                    "creativity_score": 0,
                    "description": "Recovered 20 Chakra!",
                    "dm_audio_base64": jutsu.get("dm_audio_base64")
                }
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Jutsu generation failed: {exc}") from exc

    creativity = int(jutsu.get("creativity_score", 5))
    signs = jutsu.get("hand_signs") or []
    if not isinstance(signs, list):
        signs = []
    signs = coerce_hand_signs([str(s) for s in signs])
    if not signs:
        signs = ["tiger"]

    estimated_cost = len(signs) * 5

    me = g.players[req.player_id]
    if me.chakra < estimated_cost:
        raise HTTPException(
            status_code=400,
            detail=f"Not enough chakra (need ~{estimated_cost}, have {me.chakra}).",
        )

    animation = str(jutsu.get("animation", "fire")).lower()
    if animation not in SPELL_ANIMATIONS:
        animation = "fire"

    g.pending[req.player_id] = PendingJutsu(
        jutsu_name=str(jutsu.get("jutsu_name", "Mystery Jutsu")),
        hand_signs=signs,
        creativity_score=creativity,
        description=str(jutsu.get("description", "")),
        started_at=time.time(),
        animation=animation,
        validated_count=0,
    )
    save_games()
    await manager.broadcast_game(req.game_id)

    return {
        "jutsu_name": g.pending[req.player_id].jutsu_name,
        "hand_signs": g.pending[req.player_id].hand_signs,
        "creativity_score": g.pending[req.player_id].creativity_score,
        "description": g.pending[req.player_id].description,
        "dm_audio_base64": jutsu.get("dm_audio_base64")
    }


class ValidateSignRequest(BaseModel):
    game_id: str
    player_id: int = Field(ge=1, le=2)
    image: str


@app.post("/api/validate-sign")
async def validate_sign(req: ValidateSignRequest) -> dict[str, Any]:
    g = games.get(req.game_id)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found.")
    if req.player_id not in g.pending:
        raise HTTPException(status_code=400, detail="No active casting phase.")

    if not ROBOFLOW_API_KEY or ROBOFLOW_API_KEY == "API_KEY":
        raise HTTPException(
            status_code=500,
            detail="Set ROBOFLOW_API_KEY in .env or environment before inference.",
        )

    pending = g.pending[req.player_id]
    total = len(pending.hand_signs)
    if pending.validated_count >= total:
        return {
            "correct": True,
            "detected": None,
            "expected": None,
            "validated_count": pending.validated_count,
            "total_signs": total,
            "complete": True,
            "roboflow": {},
        }

    image_bytes = _decode_base64_image(req.image)
    loop = asyncio.get_event_loop()
    infer_result = await loop.run_in_executor(None, lambda: _run_roboflow_infer(image_bytes))
    pred = infer_result["prediction"]
    raw_result = infer_result.get("raw_result")
    label = normalize_sign(str(pred.get("label") or "unknown"))
    expected = pending.hand_signs[pending.validated_count]
    ok = label == expected

    roboflow_payload: dict[str, Any] = {
        "prediction": pred,
        "raw_result": raw_result,
    }

    if ok:
        pending.validated_count += 1
        total = len(pending.hand_signs)
        complete = pending.validated_count >= total
        save_games()
        await manager.broadcast_game(req.game_id)
        return {
            "correct": True,
            "detected": pred.get("label"),
            "expected": expected,
            "validated_count": pending.validated_count,
            "total_signs": total,
            "complete": complete,
            "roboflow": roboflow_payload,
        }

    await manager.broadcast_game(req.game_id)
    return {
        "correct": False,
        "detected": pred.get("label"),
        "expected": expected,
        "validated_count": pending.validated_count,
        "total_signs": len(pending.hand_signs),
        "complete": False,
        "roboflow": roboflow_payload,
    }


class ResolveTurnRequest(BaseModel):
    game_id: str
    player_id: int = Field(ge=1, le=2)
    success: bool


@app.post("/api/resolve-turn")
async def resolve_turn(req: ResolveTurnRequest) -> dict[str, Any]:
    g = games.get(req.game_id)
    if not g:
        raise HTTPException(status_code=404, detail="Game not found.")
    if _winner_id(g) is not None:
        raise HTTPException(status_code=400, detail="Game already ended.")
    if req.player_id not in g.pending:
        raise HTTPException(status_code=400, detail="Nothing to resolve.")

    p = g.players[req.player_id]
    enemy = g.players[2 if req.player_id == 1 else 1]
    pending = g.pending[req.player_id]
    total = len(pending.hand_signs)
    all_ok = pending.validated_count >= total

    duration = time.time() - pending.started_at
    expected_time = total * 5.0  # 5 seconds per sign max

    if req.success:
        if not all_ok:
            raise HTTPException(status_code=400, detail="Jutsu was not completed successfully.")
        
        # Calculate speed multiplier (faster = more damage)
        # Cap at 2.5x if they do it super fast, min 0.5x if they took all the time
        speed_multiplier = max(0.5, min(2.5, expected_time / max(0.1, duration)))

        damage = int(total * pending.creativity_score * speed_multiplier * 1.2)
        chakra_cost = total * 5

        enemy.hp = max(0, enemy.hp - damage)
        p.chakra = max(0, p.chakra - chakra_cost)
        result = "success"
        narration = f"{pending.jutsu_name} hits! {damage} damage. (Time: {duration:.1f}s, Speed Mult: {speed_multiplier:.1f}x)"
    else:
        cost_half = max(1, (total * 5) // 2)
        p.chakra = max(0, p.chakra - cost_half)
        result = "fail"
        narration = f"Jutsu failed. Lost {cost_half} chakra."

    del g.pending[req.player_id]

    save_games()
    await manager.broadcast_game(req.game_id)

    return {
        "result": result,
        "narration": narration,
        "state": game_public_state(req.game_id),
    }


@app.post("/api/infer-frame")
async def infer_frame(request: FrameRequest) -> dict[str, Any]:
    if not ROBOFLOW_API_KEY or ROBOFLOW_API_KEY == "API_KEY":
        raise HTTPException(
            status_code=500,
            detail="Set ROBOFLOW_API_KEY in .env or environment before inference.",
        )

    image_bytes = _decode_base64_image(request.image)
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, lambda: _run_roboflow_infer(image_bytes))


@app.websocket("/ws/game/{game_id}/{player_id}")
async def game_websocket_with_player(websocket: WebSocket, game_id: str, player_id: int) -> None:
    await _handle_game_ws(websocket, game_id, player_id)


@app.websocket("/ws/game/{game_id}")
async def game_websocket(websocket: WebSocket, game_id: str) -> None:
    await _handle_game_ws(websocket, game_id, 0)


async def _handle_game_ws(websocket: WebSocket, game_id: str, player_id: int) -> None:
    if game_id not in games:
        await websocket.accept()
        await websocket.close(code=4404)
        return
    await manager.connect(game_id, player_id, websocket)
    try:
        await websocket.send_text(
            json.dumps({"type": "game_state", "payload": game_public_state(game_id)})
        )
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(game_id, player_id, websocket)


class VideoRelayManager:
    """Relays video frames between two players in a game via WebSocket."""

    def __init__(self) -> None:
        # game_id -> {player_id: WebSocket}
        self._conns: dict[str, dict[int, WebSocket]] = {}

    async def connect(self, game_id: str, player_id: int, ws: WebSocket) -> None:
        await ws.accept()
        if game_id not in self._conns:
            self._conns[game_id] = {}
        self._conns[game_id][player_id] = ws

    def disconnect(self, game_id: str, player_id: int) -> None:
        conns = self._conns.get(game_id, {})
        conns.pop(player_id, None)
        if not conns:
            self._conns.pop(game_id, None)

    def get_opponent_ws(self, game_id: str, player_id: int) -> WebSocket | None:
        conns = self._conns.get(game_id, {})
        opponent_id = 2 if player_id == 1 else 1
        return conns.get(opponent_id)


video_relay = VideoRelayManager()


@app.websocket("/ws/video/{game_id}/{player_id}")
async def video_websocket(websocket: WebSocket, game_id: str, player_id: int) -> None:
    await video_relay.connect(game_id, player_id, websocket)
    try:
        while True:
            data = await websocket.receive_text()
            opponent_ws = video_relay.get_opponent_ws(game_id, player_id)
            if opponent_ws:
                try:
                    await opponent_ws.send_text(data)
                except Exception:
                    pass
    except WebSocketDisconnect:
        video_relay.disconnect(game_id, player_id)

if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
