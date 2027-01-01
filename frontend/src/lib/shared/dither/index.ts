// Public API of the live dither engine: the Bayer matrix, the tone rule, the palette,
// the cell layout, the night's measures (nightStage), the shared loop, the scenes, the ink of rasterised letters (pageText), the logo's part map (logo),
// poster-to-cover conversion (convert, lightmap) and the DitherCanvas component.
export * from './bayer';
export * from './palette';
export * from './cells';
export * from './nightStage';
export * from './engine';
export * from './threshold';
export * from './wipe';
export * from './scenes';
export * from './convert';
export * from './lightmap';
export * from './numeral';
export * from './pageText';
export * from './logo';
export { default as DitherCanvas } from './DitherCanvas.svelte';
