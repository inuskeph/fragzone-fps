# FRAGZONE - 3D Multiplayer FPS

A browser-based 3D first-person shooter built with **Three.js** and **native WebSockets**. No npm dependencies required!

![Game Type](https://img.shields.io/badge/Game-FPS%20Multiplayer-red)
![Tech](https://img.shields.io/badge/3D%20Engine-Three.js-blue)
![Dependencies](https://img.shields.io/badge/Dependencies-Zero-green)

## Features

- **3D First-Person Shooter** — Full FPS camera with mouse look
- **Real-time Multiplayer** — WebSocket-based networking
- **Zero Dependencies** — Runs on pure Node.js (no npm install needed!)
- **Arena Combat** — Walls, crates, and platforms for cover
- **Shooting Mechanics** — Raycasting, bullet trails, muzzle flash, hit markers
- **Game Systems** — Health, ammo, reload, respawn, kill feed, scoreboard
- **Damage Feedback** — Red screen overlay, hit markers, death screen

## Quick Start

```bash
# No npm install needed!
node server.js
```

Open `http://localhost:3000` in your browser. Share the URL with friends on your network!

## Controls

| Key | Action |
|-----|--------|
| WASD | Move |
| Mouse | Look around |
| Left Click | Shoot (hold for auto-fire) |
| Space | Jump |
| R | Reload |
| TAB | Scoreboard |

## Tech Stack

| Layer | Technology |
|-------|-----------|
| 3D Engine | Three.js (loaded from CDN) |
| Networking | Native WebSocket (RFC 6455) |
| Server | Node.js built-in `http` module |
| Physics | Custom collision detection |

## Architecture

```
fps-game/
├── server.js          # HTTP + WebSocket server (zero deps)
├── package.json       # Project metadata
└── public/
    ├── index.html     # UI, HUD, menus, CSS
    └── game.js        # 3D engine, controls, networking
```

### Server (`server.js`)
- Serves static files using Node.js `http` + `fs`
- Implements WebSocket protocol (RFC 6455) from scratch
- Manages game state: players, positions, health, scores
- Handles hit registration and kill tracking
- Broadcasts player movements to all connected clients

### Client (`public/game.js`)
- Three.js 3D scene with lighting, shadows, fog
- First-person camera with pointer lock API
- WASD movement with gravity, jumping, and collision detection
- Raycasting-based shooting with visual effects
- Smooth interpolation of other players' movements

## Deployment

Since there are zero dependencies, you can deploy anywhere that runs Node.js:

- **Render** — Free tier available
- **Railway** — Free tier available
- **Glitch** — Free, instant deploy
- **Any VPS** — Just run `node server.js`

Set the `PORT` environment variable if needed:
```bash
PORT=8080 node server.js
```

## License

MIT
