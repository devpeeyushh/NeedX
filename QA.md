# Production verification

Chrome passed all five routes at 320, 390, 768, 1024, 1440 and 1920 CSS pixels. The 30 checks reported zero horizontal page overflow and zero axe violations. Additional tests verified text resizing, reduced motion, the English description reveal, 3D chapter navigation, intro replay, hospital deep links, WebGL fallback, HTTP errors and retry, keyboard focus, blocked storage, offline navigation, inventory conservation, resets and paired simulations.

The local run measured less than 0.001 initial layout shift on /home. Combined gzip size for JavaScript, CSS and sample data was 3,32,227 bytes including the lazy Three.js module. See artifacts/performance.json for local timings. Results are from Chrome viewport emulation. Physical devices, screen readers, GPU-specific frame rates and public hosting were not tested.
