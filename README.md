# Outpost

A complete, original 3D tower defense game built with TypeScript, Three.js, React, and Vite.

## Gameplay

- **4 themed maps** (Greenwood Trail, Dune Sands, Frost Reach, Ember Ruins) unlocked in sequence
- **7 towers** with branching level-3 upgrades (precision vs. rapid paths, splash, chains, slows, buffing)
- **10 enemy archetypes** including flyers, armored, magic-resist, shielded, support, summoner, and a boss
- **2 heroes** (Kael, Lyra) with cooldown abilities and dedicated deploy spots
- **3 difficulties** (Recruit / Normal / Veteran) per level, stacking with map HP scaling
- Enemy codex, first-run tutorial, per-tower end-of-run damage/kill report, procedural WebAudio music and SFX
- Progression, settings, and per-level difficulty persist via localStorage

## Run it

```sh
bun install
bun run dev      # local dev server
bun run build    # typecheck + production build to dist/
bun test         # engine unit tests (bun test runner)
```

The build uses relative asset paths and is GitHub Pages compatible (serve `dist/` from the `main` branch or a `gh-pages` deploy).

## Controls

- Click a tower card, then click the map to place. Right-click or Escape cancels.
- Drag to orbit the camera; scroll to zoom.
- Pause with P or the button; speed cycles 1x → 2x → 3x.
- Waves 2+ auto-start after a short countdown; wave 1 waits for you.