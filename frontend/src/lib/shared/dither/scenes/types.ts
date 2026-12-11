/** The eased pointer light of a lantern canvas. */
export interface Light {
  /** 0..1 across the canvas. */
  x: number;
  /** 0..1 down the canvas. */
  y: number;
  /** 0..1: how much the light is on (pointer inside or focus inside), eased. */
  on: number;
}

/**
 * A scene returns a brightness for the point (x, y), both 0..1, at time `t` seconds.
 * `aspect` is width / height, so circles stay round. Above 1 clips to gold; below 0
 * means transparent (nothing is painted).
 */
export type Scene = (x: number, y: number, t: number, light: Light, aspect: number) => number;
