# Rider assets

- `rider-ride.png`: transparent version of the user-supplied `bike1.png`, four riding frames.
- `rider-wheelie.png`: transparent version of the user-supplied `bike2.png`, three wheelie poses.
- Prepared with the built-in ImageGen tool. Originals on the Desktop were not modified.
- Frame rectangles, wheel alignment and scale are defined in `src/game/bikeSprite.ts`.

## Preparation prompt

The following prompt was run once per sheet, replacing `{pose}` with `ride` or `wheelie`:

> Use case: background-extraction. Edit target: attached {pose} motorcycle game sprite sheet. Remove ONLY the white background and replace it with actual transparent alpha, including empty holes around the limbs, spokes and between motorcycle parts. Preserve every sprite, exact pixel artwork, colors, proportions, poses, arrangement, number of frames and their positions. Do not redraw, restyle, add, remove or duplicate sprites. Preserve white highlights that belong to the bike or visor. Output transparent PNG sprite sheet for an existing game.
