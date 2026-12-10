# Motion storyboard

Every motion in the dashboard, how long it takes, and what it does under
reduced motion. Motion explains a change of state; nothing moves on its own
while the page is idle.

## Rules

- **Purpose:** each motion answers "what changed, and where did it go". No
  decorative loops, pulses or idle rotation.
- **Interruptible:** a drag stops a camera move at once. A new selection or a
  new Fit starts from wherever the camera is.
- **Reduced motion:** with `prefers-reduced-motion: reduce`, CSS durations are
  0 ms (`styles.css`), and the 3D views jump straight to the end
  state.
- **Hidden page:** a 3D motion that starts while the tab is hidden jumps to its
  end. Browsers pause animation frames in hidden tabs, so a motion already
  running waits and then finishes.
- **No permanent loop:** the twin draws a frame only on input, resize, or while
  one of its short motions runs. The Knowledge network's force layout stops
  once it settles.

## Timings

| Motion | Target range | Used | Where | Easing |
| --- | --- | --- | --- | --- |
| Hover colour and border | 100–150 ms | 120 ms (`--dur-hover`) | buttons, rows, twin toolbar | `--ease` |
| Hover highlight in 3D | 100–150 ms | Next frame (no tween) | twin block glow; network caption | — |
| Selection | 150–200 ms | Token `--dur-select` (180 ms) is defined but no component uses it yet; selection changes are instant | — | — |
| Inspector and command palette | 200–300 ms | 240 ms (`--dur-panel`) | side panel, palette | `--ease` |
| Camera focus on a block | 500–800 ms | 650 ms | twin | ease-out cubic |
| Fit and Reset | 500–800 ms | 650 ms | twin | ease-out cubic |
| Camera fit on first view | 500–800 ms | 600 ms | Knowledge network | library default |
| Exploded view (open or close) | 450–750 ms | 600 ms, with a 650 ms camera refit | twin | ease-out cubic |
| Branch expansion | 300–500 ms | Not built yet | Knowledge network (next slice) | — |

## Twin sequences

1. **Focus:** click a block (or its name in the table). The block turns
   accent orange, the others fade to 20% opacity, the inspector opens, and the
   camera moves in 650 ms towards the block, keeping its viewing angle.
   Clicking empty space clears the focus.
2. **Explode:** the layers (stack view) or parts (hardware view) separate over
   600 ms. If nothing is focused, the camera refits to the exploded size at the
   same time, so nothing leaves the frame. Collapse runs the same motion back.
3. **Reset:** collapse, clear the focus, and move the camera back to the
   view's starting angle (650 ms).
4. **Switch view:** the scene is rebuilt and starts at its own angle without a
   transition, so the two views are never blended into something that is
   neither.

## Not measured

Frame rate and GPU load on the laptop have not been measured for these
motions. Headless renders with software WebGL show the end states only.
