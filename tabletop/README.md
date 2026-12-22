# Tessera on the table

A photorealistic scene in one file: a position from [Tessera](../tessera) as painted miniatures on a walnut table, lit by a window or a candle.
Open `index.html`. It needs WebGL 2 and nothing else: no server, no network, no image or model files. Everything is generated in code.

Drag to look around, scroll or pinch to move closer, tap to focus, double-tap to go there. Right-drag, shift-drag or two fingers slide the view. Arrow keys and plus/minus also work.
**New match** has the game's AI play a new game and sets the table with it.

## How the picture is made

The renderer behaves like a camera with a slow shutter. Each frame takes one light sample per pixel and blends it into what is already known, following every surface as the camera moves.

- **Sun**: a point on the sun's disc, new each frame, so shadows sharpen near an object and soften away from it. The window frame and a swaying branch outside cast real shadows.
- **Window**: an area light, sampled directly.
- **Bounced light and reflections**: one ray each through the depth buffer, falling back to a model of the room.
- **Air**: sunbeams traced through the shadow map, with drifting dust.
- **Lens**: depth of field, bloom, a filmic tone curve and a little grain.

If the device cannot keep up, resolution drops first, then ray length. With reduced motion switched on, the scene holds still.

## Files

- `src/shaders.js`: lighting, accumulation, lens and surfaces
- `src/things.js`: the board, miniatures and objects
- `src/main.js`: renderer, camera and controls
- `build.js`: `node build.js` writes `index.html`; run it after changing `src/` or Tessera's models
- `test/check.js`: `node test/check.js` tries the controls and looks for broken pixels from random viewpoints
