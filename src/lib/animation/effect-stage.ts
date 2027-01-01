import { resolveCanvasBackingScale } from "./canvas-lifecycle";
import { FULLSCREEN_VERTEX } from "./reaction-effect-shaders";
import { STAGE_BLUR, STAGE_COMPOSITE } from "./card-effect-shaders";
import { createWebGLProgram } from "./webgl-program";

const GLOW_LEVELS = 5;
const MAX_PIXELS = 2_000_000;
const WARM_DELAY_MS = 60;

export type EffectUniforms = Readonly<Record<string, number | readonly number[]>>;

export interface EffectStage {
  /** Lengths are in the canvas's own CSS pixels, measured from its top left. */
  draw: (uniforms: EffectUniforms) => void;
  dispose: () => void;
}

interface Target {
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
  width: number;
  height: number;
}

/** These shaders would stall the page on a CPU, so callers go straight to the result there. */
function rendersInSoftware(gl: WebGL2RenderingContext): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

const warmed = new Map<string, Promise<void>>();

/**
 * Builds a shader ahead of its first use. The browser keeps the result, so the real stage then starts within a
 * frame; without this the first play would freeze the page for up to a second.
 */
export function warmEffect(fragment: string): Promise<void> {
  let ready = warmed.get(fragment);
  if (!ready) {
    ready = buildShader(fragment);
    warmed.set(fragment, ready);
  }
  return ready;
}

async function buildShader(fragment: string) {
  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  // Let the screen paint first.
  await pause(WARM_DELAY_MS);
  const gl = document.createElement("canvas").getContext("webgl2");
  const parallel = gl?.getExtension("KHR_parallel_shader_compile");
  if (gl && parallel) {
    // Link off the main thread; asking for anything but completion would block on it.
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, FULLSCREEN_VERTEX],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) continue;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    while (!gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))
      await pause(WARM_DELAY_MS);
  }
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  const stage = createEffectStage(document.createElement("canvas"), { fragment, width: 8, height: 8 });
  stage?.draw({});
  await pause(WARM_DELAY_MS);
  stage?.dispose();
}

/** One shader over a transparent canvas, with real glow around everything brighter than white. */
export function createEffectStage(
  canvas: HTMLCanvasElement,
  { fragment, width, height }: { fragment: string; width: number; height: number },
  artwork: Readonly<Record<string, HTMLImageElement>> = {},
): EffectStage | null {
  const context = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
  });
  if (!context?.getExtension("EXT_color_buffer_float") || rendersInSoftware(context)) return null;
  const gl = context;
  const scene = createWebGLProgram(gl, FULLSCREEN_VERTEX, fragment);
  const blur = createWebGLProgram(gl, FULLSCREEN_VERTEX, STAGE_BLUR);
  const composite = createWebGLProgram(gl, FULLSCREEN_VERTEX, STAGE_COMPOSITE);
  if (!scene || !blur || !composite) return null;
  const scale = resolveCanvasBackingScale(width, height, { maxPixels: MAX_PIXELS });
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));

  function createTarget(targetWidth: number, targetHeight: number): Target {
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, targetWidth, targetHeight);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, framebuffer, width: targetWidth, height: targetHeight };
  }
  const targets = Array.from({ length: GLOW_LEVELS + 1 }, (_, level) =>
    createTarget(Math.max(1, canvas.width >> level), Math.max(1, canvas.height >> level)),
  );

  const pictures = Object.entries(artwork).map(([name, image]) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    return { name, texture };
  });

  function pass(program: WebGLProgram, target: Target | null) {
    gl.useProgram(program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null);
    gl.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height);
  }
  function bind(program: WebGLProgram, name: string, texture: WebGLTexture, unit: number) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(gl.getUniformLocation(program, name), unit);
  }

  return {
    draw(uniforms) {
      if (gl.isContextLost()) return;
      pass(scene, targets[0]!);
      pictures.forEach(({ name, texture }, unit) => bind(scene, name, texture, unit));
      gl.uniform2f(gl.getUniformLocation(scene, "uCanvas"), canvas.width, canvas.height);
      gl.uniform1f(gl.getUniformLocation(scene, "uScale"), scale);
      for (const [name, value] of Object.entries(uniforms)) {
        const location = gl.getUniformLocation(scene, name);
        if (typeof value === "number") gl.uniform1f(location, value);
        else if (value.length === 2) gl.uniform2fv(location, value);
        else if (value.length === 3) gl.uniform3fv(location, value);
        else gl.uniform4fv(location, value);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (let level = 1; level <= GLOW_LEVELS; level++) {
        const target = targets[level]!;
        pass(blur, target);
        bind(blur, "uSource", targets[level - 1]!.texture, 0);
        gl.uniform2f(gl.getUniformLocation(blur, "uTexel"), 1 / target.width, 1 / target.height);
        gl.uniform1f(gl.getUniformLocation(blur, "uFirst"), level === 1 ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      pass(composite, null);
      targets.forEach((target, unit) => bind(composite, `uLevel${unit}`, target.texture, unit));
      gl.uniform2f(gl.getUniformLocation(composite, "uTexel"), 1 / canvas.width, 1 / canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      // Each stage owns its canvas; browsers only allow a handful of live contexts.
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
