// Optional WebGL2 pass for the three transparent layers inside the dial.
// All coordinates use the CSS artwork's local space, before stage projection.
const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D terrain;
uniform vec3 survey;
uniform vec3 reflection;
uniform float diameter;
out vec4 color;

vec4 premultiply(vec3 rgb, float a) {
  return vec4(rgb * a, a);
}
void main() {
  vec2 p = uv - 0.5;
  float r = length(p);
  float edge = max(fwidth(r), 0.00001);
  vec2 mapUV = (p - survey.xy) / survey.z + 0.5;
  vec4 contours = texture(terrain, mapUV) * 0.15;
  if (r > 0.5 + edge) {
    color = vec4(0.0);
    return;
  }

  // The reflection's original CSS box is 150% of the face, angled at 118°.
  vec2 q = (p - reflection.xy) / 1.5;
  float t = 0.5 + dot(q, vec2(0.88294759, 0.46947156)) / 1.35241915;
  vec4 warm = premultiply(vec3(255., 242., 216.) / 255., 16. / 255.);
  vec4 cool = premultiply(vec3(241., 246., 255.) / 255., 22. / 255.);
  vec4 light = mix(warm, cool, clamp((t - 0.43) / 0.01, 0., 1.));
  light *= clamp(min((t - 0.30) / 0.13, (0.62 - t) / 0.18), 0., 1.);
  light *= reflection.z * step(max(abs(q.x), abs(q.y)), 0.5);
  color = light + contours * (1.0 - light.a);

  // 34px radial pattern, clipped by the 4% inset of the original pseudo-element.
  vec2 cell = mod(p * diameter + 17.0, 34.0) - 17.0;
  float dots = 0.2 * 0.36 * clamp((1.6 - length(cell)) / 0.6, 0., 1.);
  dots *= 1.0 - smoothstep(0.46 - edge * 0.5, 0.46 + edge * 0.5, r);
  color = mix(color, vec4(1.0), dots);
  color *= 1.0 - smoothstep(0.5 - edge * 0.5, 0.5 + edge * 0.5, r);
}`;

function pipeline(gl: WebGL2RenderingContext, image: HTMLImageElement, diameter: number) {
  const program = gl.createProgram();
  const texture = gl.createTexture();
  function dispose() {
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL program binding.
    gl.useProgram(null);
    gl.deleteProgram(program);
    gl.deleteTexture(texture);
  }
  try {
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw Error("Shader unavailable");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(program) ?? "Dial shader failed");
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL API, not a React hook.
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.uniform1f(gl.getUniformLocation(program, "diameter"), diameter);
    const survey = gl.getUniformLocation(program, "survey");
    const reflection = gl.getUniformLocation(program, "reflection");
    if (gl.getError() !== gl.NO_ERROR) throw Error("Dial texture unavailable");
    return {
      dispose,
      draw(matrix: DOMMatrixReadOnly, x: number, y: number, enabled: boolean) {
        gl.uniform3f(survey, matrix.e / diameter, matrix.f / diameter, matrix.a);
        gl.uniform3f(reflection, x / diameter, y / diameter, Number(enabled));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

// Rasterize the existing inline SVG once at display resolution. There is no
// per-frame DOM snapshot, readPixels, texture upload or offscreen framebuffer.
async function contours(svg: SVGSVGElement, size: number) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("width", String(size));
  copy.setAttribute("height", String(size));
  copy.setAttribute("color", getComputedStyle(svg).color);
  const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" });
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  try {
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export function mountDial(
  face: HTMLElement,
  canvas: HTMLCanvasElement,
  scale: number,
  signal: AbortSignal,
) {
  const hud = face.closest<HTMLElement>(".hud");
  const terrain = face.querySelector<SVGSVGElement>(".terrain");
  const glint = face.querySelector<HTMLElement>(".glint");
  if (!hud || !terrain || !glint || signal.aborted) return;
  const diameter = face.clientWidth;
  const size = Math.ceil(diameter * scale);
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false, stencil: false });
  if (!gl || !size || size > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return;
  canvas.width = canvas.height = size;
  if (gl.drawingBufferWidth !== size || gl.drawingBufferHeight !== size) return;
  face.append(canvas);

  let frame = 0;
  let pass: ReturnType<typeof pipeline> | undefined;
  const reset = () => {
    cancelAnimationFrame(frame);
    delete face.dataset.renderer;
    pass?.dispose();
    pass = undefined;
  };
  const draw = () => {
    if (!pass || document.hidden) return;
    // Keep the CSS animation as the single source of phase and easing.
    const transform = getComputedStyle(terrain).transform;
    const matrix =
      transform === "none" ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform);
    const [x, y] = glint.style.translate.split(" ");
    pass.draw(
      matrix,
      parseFloat(x ?? "") || 0,
      parseFloat(y ?? "") || 0,
      hud.dataset.reflections === "true",
    );
    if (!face.dataset.renderer) {
      if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) return reset();
      face.dataset.renderer = "webgl2";
    }
    frame = requestAnimationFrame(draw);
  };
  const image = contours(terrain, size);
  const start = async () => {
    try {
      const source = await image;
      if (signal.aborted || gl.isContextLost() || pass) return;
      gl.viewport(0, 0, size, size);
      pass = pipeline(gl, source, diameter);
      draw();
    } catch (error) {
      if (signal.aborted) return;
      reset();
      console.warn("Keeping CSS dial", error);
    }
  };
  canvas.addEventListener(
    "webglcontextlost",
    (event) => {
      event.preventDefault();
      reset();
    },
    { signal },
  );
  canvas.addEventListener("webglcontextrestored", start, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(draw);
    },
    { signal },
  );
  signal.addEventListener(
    "abort",
    () => {
      reset();
      canvas.remove();
    },
    { once: true },
  );
  void start();
}
