# G1244: Ceramic Hypsometer

A single-screen HTML5 canvas game about carefully boiling and calibrating a kiln's ceramic hypsometer columns. No build step or external runtime dependencies are required.

## Run

Open `index.html` in a modern desktop browser. Sound is generated with the Web Audio API and starts after the first interaction.

## Controls

| Input | Action |
| --- | --- |
| Left / Right Arrow | Select a neighboring shaft |
| Up Arrow | Select a burner node in the current shaft |
| Hold Space or Left Mouse | Heat the selected burner |
| Release Space or Mouse | Lock a reading if the burner is in its gold boil window |
| S or Down Arrow | Vent steam and rapidly reduce temperature |
| Shift or Right Mouse | Damp / re-light the selected burner |
| R | Restart the current firing immediately |
| Enter | Start, continue to the next firing, or return to level select |
| Mouse | Select firing, pick a burner, and use the restart button |

## How to play

Heat a burner until its temperature reaches the gold band shown on the thermometer. Release to calibrate its shaft. Holding too long overheats and damages the chamber; venting cools it quickly, while dampening removes pressure and protects a node from thermal cracks. If the chamber loses all three integrity marks or fog fully obscures the kiln, the firing is lost.

Cobalt burners heat and cool quickly. Ochre burners take longer to heat but retain warmth. Fog gradually obscures the far-side target markers. Later firings introduce moving thermal cracks and cross-drafts. In the Master Kiln, intersecting cracks form short-lived heat pockets that warm nearby burners; its five shaft readings must be locked in ascending order.

## Firings

1. **The Firing Pit** — Two shafts, slow fog, and no cracks: a calibration introduction.
2. **Stress Fractures** — Three shafts and active thermal cracks.
3. **Cross-Draft** — Four shafts, mixed glazes, denser cracks, and periodic gusts.
4. **The Master Kiln** — Five shafts, fog advancing from both sides, ascending-order calibration, and the most active crack field.
