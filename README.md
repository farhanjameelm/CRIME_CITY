# CRIME CITY

An open-world third-person crime action game set in an Indian-inspired city, built with Three.js.

## Run

Serve the folder with any static server and open `index.html`:

```
python -m http.server 8000
# or
npx serve .
```

Then open http://localhost:8000

## Controls

- **WASD** — Move / Drive
- **Mouse** — Camera
- **Left Mouse Button** — Shoot (when armed)
- **E** — Enter / Exit vehicle
- **F** — Punch / Attack
- **1 / 2 / 3** — Select Pistol / Shotgun / Rifle
- **Q** — Cycle weapons / Holster
- **Space** — Jump / Handbrake
- **Shift** — Sprint
- **C** — Crouch
- **M / Tab** — Map
- **Esc** — Pause

## Features

- Procedurally generated Indian city: downtown, residential, slums, market, industrial, beach
- Day/night cycle, rain, traffic AI, pedestrians
- Third-person player controller: walk, sprint, jump, crouch, swim
- Vehicles: enter/exit, drive, damage, run over NPCs
- Police wanted system: patrols, chases, foot officers, bust/death
- Combat: punches, firearms (pistol, shotgun, rifle), armed NPCs that shoot back
- Weapon pickups with glowing beacons, ammo, tracers, muzzle flash
- Mission system with story objectives and cash rewards
- Minimap + full map, money, health/stamina/armor HUD

## Tech

- Three.js (ES modules via import map)
- No build step — plain JavaScript modules
- Modules: `city.js`, `player.js`, `vehicles.js`, `peds.js`, `police.js`, `weapons.js`, `missions.js`, `hud.js`, `input.js`, `utils.js`
