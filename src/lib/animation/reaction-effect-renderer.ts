import type { ReactionId } from "@/lib/battle";
import { resolveCanvasBackingScale } from "./canvas-lifecycle";
import {
  BLUR_FRAGMENT,
  COMPOSITE_FRAGMENT,
  FULLSCREEN_VERTEX,
  REACTION_EFFECT_SHADERS,
  REACTION_PORTRAIT_HEIGHT,
  REACTION_SCENE_HEIGHT,
  REACTION_SCENE_MARGIN,
} from "./reaction-effect-shaders";
import { createWebGLProgram } from "./webgl-program";

const GLOW_LEVELS = 5;
/** Simultaneous reactions follow the same beat as their names. */
const STAGGER_MS = 320;
const WARM_STEP_MS = 50;

interface Target {
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
  width: number;
  height: number;
}

interface Show {
  id: ReactionId;
  startedAt: number;
  seed: number;
}

export interface ReactionEffectRenderer {
  play: (ids: readonly ReactionId[], portrait: { width: number; height: number }) => void;
  dispose: () => void;
}

export function hasReactionEffect(id: ReactionId): boolean {
  return REACTION_EFFECT_SHADERS[id] !== undefined;
}

/**
 * These shaders would stall the battle on a CPU, so the keyword rings stay there instead.
 * Chromium grants SwiftShader contexts even with `failIfMajorPerformanceCaveat`.
 */
function rendersInSoftware(gl: WebGL2RenderingContext): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

/** One transparent canvas per enemy portrait. Idle cost is zero: frames run only while a reaction plays. */
export function createReactionEffectRenderer(canvas: HTMLCanvasElement): ReactionEffectRenderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
  });
  if (!gl?.getExtension("EXT_color_buffer_float") || rendersInSoftware(gl)) return null;
  const context = gl;
  const programs = new Map<string, { program: WebGLProgram; uniforms: Map<string, WebGLUniformLocation | null> }>();
  let targets: Target[] = [];
  let shows: Show[] = [];
  let frame: number | null = null;
  let portrait = { width: 1, height: 1 };
  let plays = 0;

  function bindProgram(fragment: string) {
    let entry = programs.get(fragment);
    if (!entry) {
      const program = createWebGLProgram(context, FULLSCREEN_VERTEX, fragment);
      if (!program) return null;
      entry = { program, uniforms: new Map() };
      programs.set(fragment, entry);
    }
    const { program, uniforms } = entry;
    context.useProgram(program);
    return (name: string) => {
      if (!uniforms.has(name)) uniforms.set(name, context.getUniformLocation(program, name));
      return uniforms.get(name) ?? null;
    };
  }

  function releaseTargets() {
    for (const target of targets) {
      context.deleteTexture(target.texture);
      context.deleteFramebuffer(target.framebuffer);
    }
    targets = [];
  }

  function createTarget(width: number, height: number): Target {
    const texture = context.createTexture();
    const framebuffer = context.createFramebuffer();
    context.bindTexture(context.TEXTURE_2D, texture);
    context.texStorage2D(context.TEXTURE_2D, 1, context.RGBA16F, width, height);
    for (const key of [context.TEXTURE_MIN_FILTER, context.TEXTURE_MAG_FILTER])
      context.texParameteri(context.TEXTURE_2D, key, context.LINEAR);
    for (const key of [context.TEXTURE_WRAP_S, context.TEXTURE_WRAP_T])
      context.texParameteri(context.TEXTURE_2D, key, context.CLAMP_TO_EDGE);
    context.bindFramebuffer(context.FRAMEBUFFER, framebuffer);
    context.framebufferTexture2D(context.FRAMEBUFFER, context.COLOR_ATTACHMENT0, context.TEXTURE_2D, texture, 0);
    return { texture, framebuffer, width, height };
  }

  function resize() {
    const unit = portrait.height / REACTION_PORTRAIT_HEIGHT;
    const width = portrait.width + REACTION_SCENE_MARGIN * 2 * unit;
    const height = REACTION_SCENE_HEIGHT * unit;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const scale = resolveCanvasBackingScale(width, height, { maxScale: 1.5, maxPixels: 1_200_000 });
    const pixelWidth = Math.max(1, Math.round(width * scale));
    const pixelHeight = Math.max(1, Math.round(height * scale));
    if (targets.length > 0 && canvas.width === pixelWidth && canvas.height === pixelHeight) return;
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    releaseTargets();
    for (let level = 0; level <= GLOW_LEVELS; level++)
      targets.push(createTarget(Math.max(1, pixelWidth >> level), Math.max(1, pixelHeight >> level)));
  }

  function pass(target: Target | null) {
    context.bindFramebuffer(context.FRAMEBUFFER, target?.framebuffer ?? null);
    context.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height);
  }

  function drawScene(now: number) {
    const unitsPerPixel = REACTION_SCENE_HEIGHT / canvas.height;
    pass(targets[0]!);
    context.clearColor(0, 0, 0, 0);
    context.clear(context.COLOR_BUFFER_BIT);
    context.enable(context.BLEND);
    context.blendFunc(context.ONE, context.ONE);
    for (const show of shows) {
      if (now < show.startedAt) continue;
      const uniform = bindProgram(REACTION_EFFECT_SHADERS[show.id]!.fragment);
      if (!uniform) continue;
      context.uniform1f(uniform("uTime"), (now - show.startedAt) / 1000);
      context.uniform1f(uniform("uSeed"), show.seed);
      context.uniform1f(uniform("uUnitsPerPixel"), unitsPerPixel);
      context.uniform2f(uniform("uCenter"), (canvas.width * unitsPerPixel) / 2, REACTION_SCENE_HEIGHT / 2);
      context.uniform2f(
        uniform("uHalf"),
        (REACTION_PORTRAIT_HEIGHT * portrait.width) / portrait.height / 2,
        REACTION_PORTRAIT_HEIGHT / 2,
      );
      context.drawArrays(context.TRIANGLES, 0, 3);
    }
    context.disable(context.BLEND);
  }

  function drawGlow() {
    const uniform = bindProgram(BLUR_FRAGMENT);
    if (!uniform) return;
    context.activeTexture(context.TEXTURE0);
    context.uniform1i(uniform("uSource"), 0);
    for (let level = 1; level <= GLOW_LEVELS; level++) {
      const target = targets[level]!;
      pass(target);
      context.bindTexture(context.TEXTURE_2D, targets[level - 1]!.texture);
      context.uniform2f(uniform("uTexel"), 1 / target.width, 1 / target.height);
      context.uniform1f(uniform("uThreshold"), level === 1 ? 1 : 0);
      context.drawArrays(context.TRIANGLES, 0, 3);
    }
  }

  function composite() {
    const uniform = bindProgram(COMPOSITE_FRAGMENT);
    if (!uniform) return;
    pass(null);
    targets.forEach((target, unit) => {
      context.activeTexture(context.TEXTURE0 + unit);
      context.bindTexture(context.TEXTURE_2D, target.texture);
      context.uniform1i(uniform(unit === 0 ? "uSource" : `uGlow${unit - 1}`), unit);
    });
    context.uniform2f(uniform("uTexel"), 1 / canvas.width, 1 / canvas.height);
    context.drawArrays(context.TRIANGLES, 0, 3);
  }

  function tick(now: number) {
    frame = null;
    shows = shows.filter((show) => now - show.startedAt < REACTION_EFFECT_SHADERS[show.id]!.seconds * 1000);
    if (shows.length === 0 || context.isContextLost()) {
      shows = [];
      canvas.style.visibility = "hidden";
      return;
    }
    drawScene(now);
    drawGlow();
    composite();
    canvas.style.visibility = "visible";
    frame = requestAnimationFrame(tick);
  }

  /**
   * Drivers finish building a shader on its first draw, which can stall for over 100 ms.
   * Draw each effect once at thumbnail size before a reaction needs it, one per step.
   */
  const pending = Object.keys(REACTION_EFFECT_SHADERS) as ReactionId[];
  let warmTimer: ReturnType<typeof setTimeout> | null = null;
  function stopWarming() {
    if (warmTimer !== null) clearTimeout(warmTimer);
    warmTimer = null;
  }
  function warmNext() {
    warmTimer = null;
    const id = pending.shift();
    if (!id || context.isContextLost()) return;
    portrait = { width: 4, height: 3 };
    resize();
    const now = performance.now();
    shows = [{ id, startedAt: now, seed: 1 }];
    drawScene(now);
    drawGlow();
    composite();
    shows = [];
    warmTimer = setTimeout(warmNext, WARM_STEP_MS);
  }
  warmTimer = setTimeout(warmNext, 0);

  // A restored context starts empty, so every cached object must be rebuilt.
  const onRestored = () => {
    programs.clear();
    targets = [];
  };
  canvas.addEventListener("webglcontextrestored", onRestored);
  const onLost = (event: Event) => event.preventDefault();
  canvas.addEventListener("webglcontextlost", onLost);

  return {
    play(ids, nextPortrait) {
      if (nextPortrait.width <= 0 || nextPortrait.height <= 0 || context.isContextLost()) return;
      stopWarming();
      portrait = nextPortrait;
      resize();
      const now = performance.now();
      ids.filter(hasReactionEffect).forEach((id, index) => {
        shows.push({ id, startedAt: now + index * STAGGER_MS, seed: 3.7 + (plays++ % 7) * 1.3 });
      });
      if (frame === null && shows.length > 0) frame = requestAnimationFrame(tick);
    },
    dispose() {
      stopWarming();
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      shows = [];
      canvas.removeEventListener("webglcontextrestored", onRestored);
      canvas.removeEventListener("webglcontextlost", onLost);
      releaseTargets();
      for (const { program } of programs.values()) context.deleteProgram(program);
      programs.clear();
    },
  };
}
