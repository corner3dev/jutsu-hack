# JustSu Frontend Spec

Complete rewrite of the POC into a full-fledged Naruto hand-sign battle app.

---

## Tech Stack

- **Framework**: React 18 + TypeScript
- **Build**: Vite 6
- **Routing**: React Router v6
- **Styling**: Tailwind CSS (Naruto-authentic dark palette: leaf green, Sharingan red, Rasengan blue)
- **State**: Zustand (single store with slices)
- **Animations**: Framer Motion
- **Toasts**: Sonner
- **Audio viz**: Web Audio API (AnalyserNode)

---

## File Structure (feature-based)

```
src/
  features/
    lobby/          # Home page, game creation, rejoin logic
    game/           # Game screen, video feeds, HP/chakra bars, headers
    casting/        # Spell overlay, sign grid, chakra burst animations
    audio/          # Waveform visualization, Gemini Live stub
  stores/           # Zustand store (single store, sliced)
  components/       # Shared: VideoFeed, toast setup
  hooks/            # Shared hooks (useMediaPermissions, etc.)
  types/            # Game state types, WebSocket message types
  lib/              # Headband module (separate, easily toggled)
  App.tsx
  main.tsx
  index.css         # Tailwind base + custom theme
```

---

## Screens

### Home Page (`/`)

- "Create Game" button -> POST `/api/game/create` -> navigate to `/game/{id}`
- If player has an active game (localStorage `game_id` + `player_id`, verified against backend), show "Return to Game" button instead
- Second player joins via shared `/game/{id}` link (auto-joins as player 2)

### Game Page (`/game/{id}`)

- On load: fetch game state. If game doesn't exist -> **instant redirect** to `/` with Sonner toast ("Game not found")
- Request camera + mic permissions **on page load**
- Desktop only (no mobile optimization for now)

#### Layout

```
+---------------------------+---+---------------------------+
|        YOU (left)         | W |      OPPONENT (right)     |
|                           | A |                           |
|  header:                  | V |  header:                  |
|    player name            | E |    player name             |
|    [jutsu name if casting]| F |    [jutsu name if casting] |
|                           | O |                           |
|  middle:                  | R |  middle:                  |
|    webcam video feed      | M |    opponent video feed    |
|                           |   |                           |
|  bottom:                  |   |  bottom:                  |
|    HP bar (dramatic)      |   |    HP bar (dramatic)      |
|    Chakra bar             |   |    Chakra bar             |
+---------------------------+---+---------------------------+
```

Center column: single microphone waveform visualization (real audio analysis, ~5-10 bars from AnalyserNode). Always active as voice activity indicator.

### Game Over (full-screen overlay)

- Big "VICTORY" or "DEFEAT" splash with final stats (damage dealt, signs completed, etc.)
- "Return Home" button

---

## Game Model (Real-Time, NOT Turn-Based)

The game is **fully real-time** with **simultaneous play**. Both players can act independently at any time.

### Player States (driven by backend, frontend only reads)

| State | Description | Visual |
|-------|-------------|--------|
| **idle** | Mic listening, no active spell | Normal view, waveform active |
| **casting** | Performing hand signs for a jutsu | Center overlay with sign grid (local player only) |
| **chakra_boost** | Regenerating chakra, mic blocked | Glowing pulsing aura overlay on player's video, waveform muted |

The frontend **never decides** game state. It reads the backend WebSocket state and renders accordingly.

---

## Casting Overlay

Shown **only for the local player** when their state is `casting`. Opponent's casting is shown as a badge/indicator on their side.

### Sign Grid

- **Translucent overlay** centered on screen (video feeds visible underneath)
- Grid of **2-12 squares**, auto-sized columns:
  - 2 signs -> 2 cols
  - 3-4 signs -> 2 cols x 2 rows
  - 5-6 signs -> 3 cols
  - 7-9 signs -> 3 cols x 3 rows
  - 10-12 signs -> 4 cols
- Centered, max 3 rows

### Square Content

Each square displays:
- **Icon** (emoji placeholder for now, real icons later)
- **Small text label** underneath (sign name: Tiger, Dragon, etc.)

### Square States

| State | Color | Meaning |
|-------|-------|---------|
| complete | green | Sign successfully performed |
| current | yellow | Active sign to perform now |
| not_done | red | Upcoming, not yet reached |

Order: greens first, then one yellow, then reds.

### Animation: Chakra Burst

When a sign transitions from current (yellow) to complete (green):
- Radial glow / particle burst effect emanating from the square
- Like chakra energy releasing
- Implemented with Framer Motion
- Visual only (no sound effects for now)

---

## Video Architecture

- **WebSocket relay** (same as POC) — server relays frames between players
- Architected for **future WebRTC swap**
- Single `<VideoFeed source={MediaStream | frameUrl} />` component
  - `MediaStream` -> renders `<video>` (local camera)
  - `frameUrl` (string) -> renders `<img>` (opponent frames from WebSocket)
- Frame capture for sign validation: frontend sends frames to `POST /api/validate-sign` during casting

### Headband Overlay

- Ported as a **separate module** in `src/lib/`
- Easily enabled/disabled/rewritten
- Uses MediaPipe face detection + SVG overlay (same as POC)

---

## Audio Architecture

### Gemini Live

- Persistent connection established on game entry, kept alive for entire game
- Gemini Live emits **tool calls** -> frontend sends them to backend
- **For now**: stub interface only (`useGeminiLive` hook with `connect`/`disconnect`/`onToolCall`, no-op implementation). Real implementation added later manually.

### Waveform Visualization

- **Real audio analysis** via Web Audio API `AnalyserNode`
- ~5-10 frequency bars
- Single element centered between the two player sides
- Shows local player's mic activity
- Goes muted/silent during `chakra_boost` state

---

## HP & Chakra Bars

### Dramatic Drain Effect

When HP changes (damage dealt):
1. Bar flashes white on hit
2. Main bar drops immediately to new value
3. "Ghost" trailing bar drains slowly behind it (like fighting game health bars)
4. Implemented with Framer Motion

Chakra bar: same dramatic style when chakra is consumed during casting.

---

## State Management (Zustand)

Single store with slices:

```
gameSlice:      game_id, player_id, gameState (from WebSocket), winner
playerSlice:    local player state (idle/casting/boost), opponent state
mediaSlice:     localStream, opponentFrame, micAnalyser, permissionsGranted
castingSlice:   pendingJutsu, handSigns[], validatedCount, totalSigns
connectionSlice: wsConnected, geminiConnected
```

---

## Session & Joining

- On game creation: store `game_id` + `player_id` in localStorage
- On home page load: check localStorage, then verify with backend that game is still active
- If stale (game ended or doesn't exist): clear localStorage, show "Create Game"
- Second player joins via shared link `/game/{id}` -> auto-assigned player 2

---

## WebSocket Messages (from backend)

```json
{
  "type": "game_state",
  "payload": {
    "game_id": "uuid",
    "phase": "active",
    "player1": { "hp": 100, "chakra": 100, "state": "idle|casting|chakra_boost" },
    "player2": { "hp": 80, "chakra": 60, "state": "casting" },
    "player1_pending": { "jutsu_name": "...", "hand_signs": [...], "validated_count": 3 } | null,
    "player2_pending": { "jutsu_name": "...", "hand_signs": [...], "validated_count": 1 } | null,
    "winner": null | 1 | 2,
    "connected_players": [1, 2]
  }
}
```

---

## Dependencies to Add

```
react-router-dom
tailwindcss postcss autoprefixer
zustand
framer-motion
sonner
typescript @types/react @types/react-dom
```

---

## Implementation Phases

### ~~Phase 0: Scaffolding~~ DONE

- [x] Convert project to TypeScript (tsconfig, rename files)
- [x] Install all dependencies (react-router-dom, tailwindcss, zustand, framer-motion, sonner)
- [x] Configure Tailwind with Naruto-authentic theme
- [x] Set up React Router in App.tsx with `/` and `/game/:id` routes
- [x] Set up Zustand store skeleton (all slices, empty actions)
- [x] Set up Sonner `<Toaster />` at root
- [x] Define shared types in `src/types/` (GameState, PlayerState, WebSocket messages)

### ~~Phase 1: Core Infrastructure~~ DONE

- [x] **1A**: WebSocket connection hook (`useGameWebSocket`), backend→frontend state mapper, Zustand store wiring
- [x] **1B**: `useMediaPermissions` hook — camera + mic request, AnalyserNode setup, store wiring
- [x] **1C**: `<VideoFeed source={MediaStream | string} />` — renders `<video>` or `<img>` based on source type
- [x] **1D**: `useGeminiLive` stub hook — `connect()`, `disconnect()`, `onToolCall` callback, no-op impl

### ~~Phase 2: Game Screen Components~~ DONE

- [x] **2A**: `<PlayerSide>` — header (name + jutsu name if casting), video feed, layout wrapper, state badges
- [x] **2B**: `<HealthBar>` / `<ChakraBar>` — Framer Motion dramatic drain (flash white, ghost trailing bar)
- [x] **2C**: `<WaveformVisualizer>` — Web Audio API AnalyserNode, 8 bars, muted during chakra_boost
- [x] **2D**: Headband module — ported `useFaceHeadband` to TypeScript as `src/lib/headband/` (useHeadband + HeadbandOverlay)

### ~~Phase 3: Game Screen Assembly~~ DONE

- [x] Compose `<GamePage>` from PlayerSide (x2), bars, waveform
- [x] Wire up WebSocket video relay (`useVideoRelay` hook — send local frames, receive opponent frames)
- [x] Frame capture loop for sign validation (`POST /api/validate-sign`) during casting state
- [x] Chakra boost visual: glowing radial aura overlay on player's video when state is `chakra_boost`
- [x] Game-not-found redirect with Sonner toast (WS close code 4404)
- [x] Waiting overlay when phase is "waiting" (share link to invite)
- [x] Updated `<VideoFeed>` to support `forwardRef` + `onReady` for headband integration

### ~~Phase 4: Casting Overlay~~ DONE

- [x] **4A**: `<SignGrid>` — auto-sized columns (2/3/4 cols based on sign count), emoji icons + text labels, green/yellow/red states
- [x] **4B**: Chakra burst animation — radial glow + expanding particle rings on sign completion (Framer Motion)
- [x] **4C**: `<CastingOverlay>` wired into GamePage — translucent backdrop-blur overlay, triggered by local `casting` state. Opponent casting shown as badge on their PlayerSide.

### Phase 5: Home Page + Session
> Depends on: Phase 0 (routing), Phase 1A (store)
> **Can run concurrently with Phases 2-4**

```
┌─────────────────────────────────────────────────┐
│  5: Home Page                                    │
│  - Create game button → POST /api/game/create    │
│  - localStorage + backend check for active game   │
│  - "Return to Game" button if active              │
│  - Navigate to /game/{id} on create/rejoin        │
└─────────────────────────────────────────────────┘
```

### Phase 6: Game Over
> Depends on: Phase 3 (game screen), Phase 1A (winner state from store)

- Full-screen VICTORY / DEFEAT splash overlay
- Final stats display
- "Return Home" button → navigate to `/`, clear localStorage

---

### Concurrency Summary

```
Phase 0 (scaffolding)
  │
  ├──► Phase 1A, 1B, 1C, 1D  (all concurrent)
  │       │
  │       ├──► Phase 2A, 2B, 2C, 2D  (all concurrent)
  │       │       │
  │       │       ├──► Phase 3  (game screen assembly)
  │       │       │       │
  │       │       │       ├──► Phase 4C  (wire overlay)
  │       │       │       └──► Phase 6   (game over)
  │       │       │
  │       │       └──► Phase 4A → 4B  (overlay components, concurrent with Phase 3)
  │       │
  │       └──► Phase 5  (home page, concurrent with Phases 2-4)
  │
```

**Maximum parallelism**: After Phase 0, up to 4 streams can run at once.
**Critical path**: Phase 0 → 1A/1B/1C → 2A/2B/2C → 3 → 4C → 6

---

## Out of Scope (for now)

- Mobile layout
- Voice communication between players
- Sound effects
- Dev panel / mock controls
- Actual Gemini Live implementation (stub only)
- WebRTC (WebSocket relay for now)
