# Aircraft GLB models (optional)

AEROVEX builds every aircraft procedurally by default. To use real models, place
a GLB file here named after the type code, for example:

    assets/models/A320.glb
    assets/models/B738.glb
    assets/models/B789.glb
    assets/models/A388.glb
    assets/models/C208.glb

Rules the loader expects:

- Nose towards **+Z**, wheels touching **y = 0**, real-world metres.
- One scene, 3-5 MB or less per file, with textures in 1024 px or 2048 px.
- Use Draco or meshopt compression if you like; the loader accepts plain GLB.
- The loader is stateless: a missing file falls back to the procedural model
  without an error on the page (the browser console still logs the 404).

Only use models whose licence allows redistribution in your project.
