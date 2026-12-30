// Work that closing the app would cut off, such as a game being copied in. An update
// waits for it before it installs.
export const work = $state({ running: 0 });
