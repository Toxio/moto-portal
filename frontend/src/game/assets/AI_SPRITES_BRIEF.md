# Sprite generation brief — La Moto Ride (16-bit game)

Use this brief to ask an AI image generator (ChatGPT / Midjourney / Flux) to
produce sprites for the game. All sprites MUST be delivered in the same format,
otherwise they will look semi-transparent / blurry in-game.

---

## MANDATORY FORMAT (paste into every prompt)

```
Format: PNG-24 with alpha channel (transparent background)
Background: fully transparent — RGBA (0, 0, 0, 0), NO white, NO checkerboard baked in
Style: 16-bit pixel art, SNES / Sega Genesis look
Rendering: sharp pixels, NO anti-aliasing, NO blur, NO drop shadows, NO glow
Edges: hard 1-pixel edges, fully opaque (alpha = 255) — no soft/feathered edges
View: strict side view (profile), orthographic, subject facing RIGHT
Composition: single isolated sprite, centered, no scenery / no ground / no shadow
Palette: limited (16–32 colors), saturated arcade colors
```

If the model outputs a JPG, or PNG with a white/checker background, or soft
edges — **reject and re-prompt**. Those cannot be used without manual cleanup.

---

## Sprites needed

Each row = one prompt. Copy the mandatory format block above into every prompt.

### 1. Motorcycle + rider — RUN cycle (4 frames)

- Size: `128 × 96` px each
- Prompt: `pixel art motorcycle with helmeted biker in black leather jacket
and blue jeans, red bike, side view facing right, running/cruising pose,
4-frame walk cycle showing wheel spin and slight body bob`

### 2. Motorcycle — WHEELIE (3 frames)

- Size: `128 × 128` px each
- Prompt: `same motorcycle and rider, wheelie pose — front wheel lifted high,
rider leaning back, 3 frames showing progressively higher wheelie`

### 3. Motorcycle — JUMP (3 frames)

- Size: `128 × 128` px each
- Prompt: `same motorcycle and rider mid-air jump, 3 frames: takeoff, peak,
landing — bike tilted forward at peak`

### 4. Police car (2 frames — lights on / off)

- Frames: `rr/police1.png` (dim) and `rr/police2.png` (lit), each 172 × 64 px.
- White Ukrainian patrol liftback facing right, blue and yellow side stripes, trident
  shield on the door, blue roof lightbar. Both frames share a tyre baseline and body
  silhouette. Keep the body panels free of lettering.

### 5. Civilian cars (5 variants)

- Size: `96 × 40` px each
- Prompt: `pixel art civilian car, side view facing right, sedan / hatchback / suv / pickup / coupe (make 5 variants in different colors: red, blue, yellow, green, silver)`

### 6. Truck / semi-truck (2 pieces)

- Sizes: cab `144 × 64` px, trailer `128 × 64` px
- Prompt: `pixel art American semi-truck cab (Peterbilt style) side view
facing right; separately, a matching box trailer side view`

### 7. Cones (3 variants)

- Size: `28 × 36` px each
- Prompt: `pixel art traffic cone, side view, standing upright / knocked
over / on its side — 3 sprites`

### 8. Potholes (3 variants)

- Size: `48 × 20` px each
- Prompt: `pixel art road pothole viewed from side/above at low angle,
dark hole in asphalt with jagged edges, 3 shape variants`

### 9. Pickups

- Coin: `24 × 24` — `pixel art spinning gold coin, front view, single frame`
- Star: `28 × 28` — `pixel art gold star bonus icon`
- Multiplier x2: `32 × 32` — `pixel art x2 multiplier badge, red circle
with white x2 text`
- Heart (life): `20 × 20` — `pixel art red heart icon`

### 10. Backgrounds — parallax city skyline (3 variants)

- Size: `640 × 160` px each
- Prompt: `pixel art city skyline background, 16-bit style,
seamlessly horizontally tileable (left edge matches right edge),
variant 1: bright daytime, blue sky, white clouds;
variant 2: sunset, orange/purple sky, sun on horizon;
variant 3: night, dark blue sky, moon, lit windows`
- **Important:** the left and right pixel columns MUST match exactly so
  they tile without a visible seam.

### 11. Decor (optional but nice)

- Trees: `40 × 60` — `pixel art green tree, side view, isolated`
- Street lamp: `20 × 80` — `pixel art street lamp post`
- Guardrail: `64 × 12` — `pixel art metal highway guardrail segment,
seamlessly tileable horizontally`
- Road signs (60 km/h / arrow / POLICE): `40 × 60` each

---

## Delivery

- One PNG file per sprite.
- Filename in kebab-case, e.g. `ride-1.png`, `wheelie-2.png`, `police-1.png`.
- All frames of an animation at the SAME canvas size (so anchor/pivot is stable).
- The sprite should sit at the bottom-center of its canvas (so its "feet" line
  up with the ground line when placed in game).

## What NOT to send

- ❌ JPG (no alpha)
- ❌ PNG with white / grey / checker background baked in
- ❌ Soft-edged / anti-aliased PNGs (semi-transparent halo around subject)
- ❌ WebP lossy
- ❌ Multiple sprites on one image without transparent gaps between them
- ❌ Isometric / 3/4 / front views — MUST be pure side profile
