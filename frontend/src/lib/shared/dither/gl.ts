/**
 * The few things the app needs from WebGL2: programs, pictures, and a count of the
 * memory they take. Only for a large picture that moves, like the Library's book; small
 * art stays on `DitherCanvas` (ADR-0042).
 */
import { BAYER8 } from './bayer';

export interface Program {
  program: WebGLProgram;
  /** Where its inputs are, by name. */
  at: Record<string, WebGLUniformLocation>;
}

export interface Picture {
  texture: WebGLTexture;
  bytes: number;
}

export type Gl = ReturnType<typeof startGl> & object;

/** Null without WebGL2, or when its programs do not compile. */
export function startGl(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl || gl.isContextLost()) return null;
  let bytes = 0;

  function program(vertex: string, fragment: string): Program {
    const p = gl!.createProgram();
    for (const [kind, source] of [
      [gl!.VERTEX_SHADER, vertex],
      [gl!.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl!.createShader(kind)!;
      gl!.shaderSource(shader, `#version 300 es\nprecision highp float;\n${source}`);
      gl!.compileShader(shader);
      gl!.attachShader(p, shader);
      gl!.deleteShader(shader);
    }
    gl!.bindAttribLocation(p, 0, 'a');
    gl!.linkProgram(p);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) throw new Error(gl!.getProgramInfoLog(p) ?? 'WebGL program');
    const at: Program['at'] = {};
    for (let i = 0; i < gl!.getProgramParameter(p, gl!.ACTIVE_UNIFORMS); i++) {
      const { name } = gl!.getActiveUniform(p, i)!;
      at[name] = gl!.getUniformLocation(p, name)!;
    }
    return { program: p, at };
  }

  /** A picture of one or two bytes a cell. Without data it is one to draw into, of four. */
  function picture(w: number, h: number, data: Uint8Array | null, smooth = false): Picture {
    const texture = gl!.createTexture()!;
    gl!.bindTexture(gl!.TEXTURE_2D, texture);
    const filter = smooth ? gl!.LINEAR : gl!.NEAREST;
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, filter);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, filter);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    const each = data ? data.length / (w * h) : 4;
    const [inside, outside] =
      each === 1 ? [gl!.R8, gl!.RED] : each === 2 ? [gl!.RG8, gl!.RG] : [gl!.RGBA8, gl!.RGBA];
    gl!.pixelStorei(gl!.UNPACK_ALIGNMENT, 1);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, inside, w, h, 0, outside, gl!.UNSIGNED_BYTE, data);
    bytes += w * h * each;
    return { texture, bytes: w * h * each };
  }

  return {
    gl,
    program,
    picture,
    /** Sends a part of a two-byte picture again. `data` is the whole of it, `w` cells wide. */
    patch(to: Picture, data: Uint8Array, w: number, part: { x: number; y: number; w: number; h: number }) {
      gl.bindTexture(gl.TEXTURE_2D, to.texture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, w);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, part.x);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, part.y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, part.x, part.y, part.w, part.h, gl.RG, gl.UNSIGNED_BYTE, data);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    },
    free(p: Picture) {
      gl.deleteTexture(p.texture);
      bytes -= p.bytes;
    },
    /** The 8×8 pattern, as ranks 0..63. */
    pattern: () => picture(8, 8, Uint8Array.from(BAYER8.flat(), (t) => t * 64 - 0.5)),
    /** The memory of the pictures it holds. */
    bytes: () => bytes,
  };
}
