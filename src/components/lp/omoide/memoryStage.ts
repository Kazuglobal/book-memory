import * as T from "three";
import { SimplexNoise } from "three/addons/math/SimplexNoise.js";
import { sceneUrl } from "./sceneUrl";
import scenes from "./layers.json";

export type MemoryStage = {
  draw: (index: number, fraction: number) => void;
  dispose: () => void;
};

const ease = T.MathUtils.smoothstep;
const mix = T.MathUtils.lerp;
const ratio = 16 / 9;

function fibre() {
  const noise = new SimplexNoise();
  const pixels = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    const v = noise.noise(((i / 4) % 256) * 0.13, Math.floor(i / 1024) * 0.7) * 7;
    pixels.set([248 + v, 239 + v, 217 + v, 255], i);
  }
  const paper = new T.DataTexture(pixels, 256, 256);
  paper.colorSpace = T.SRGBColorSpace;
  paper.needsUpdate = true;
  return paper;
}

// One continuous sheet. Its centre travels to the right board while its free
// edge curls upwards. The image has the same crop as the camera at handoff.
function leafMaterial(paper: T.Texture) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      photo: { value: paper },
      paper: { value: paper },
      curl: { value: 0 },
      margin: { value: 0 },
      crop: { value: new T.Vector2() },
      focus: { value: 0.5 },
    },
    vertexShader: `
      varying vec2 coord;
      varying float shade;
      uniform float curl;
      void main(){
        coord = uv;
        vec3 p = position;
        float phase = 3.14159*uv.x;
        float wave = sin(phase);
        float corner = uv.x*uv.x*(1.-uv.y);
        p.z += curl * (.32*wave + .23*corner);
        p.x -= curl * (.045*wave + .082*corner);
        p.y += curl * (.08*wave + .115*corner);
        shade = 1. - curl*(.14 + .22*cos(phase) + .06*corner);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying float shade;
      uniform sampler2D photo, paper;
      uniform vec2 crop;
      uniform float margin, focus;
      void main(){
        // As the photograph lands, show the entire frame inside an ivory mount.
        vec2 p = (coord-.5)/(1.-margin*vec2(.13,.65))+.5;
        vec2 uv = p*crop + (1.-crop)*vec2(focus,.5);
        vec3 color = texture2D(photo,uv).rgb;
        float edge = min(min(p.x,p.y),min(1.-p.x,1.-p.y));
        vec3 stock = texture2D(paper,coord).rgb;
        color = mix(stock, color, smoothstep(-.02*margin-.0001, .10*margin+.0001, edge));
        gl_FragColor = vec4(color*shade*(1.-.19*margin*exp(-coord.x*22.)),1.);
        #include <colorspace_fragment>
      }`,
  });
}

// The curved surface is projected back into the same 480 x 270 photograph.
// Only the central opaque part of the cutout receives this extra relief.
function relief(index: number) {
  const shapes: Record<number, number[][]> = {
    0: [[349, 199, 12, 132, 1.38]],
    2: [[350, 170, 30, 69, 0]],
    5: [[341, 177, 45, 37, 0]],
    6: [
      [196, 101, 37, 162, -0.15],
      [297, 126, 38, 164, 0.13],
    ],
  };
  return (shapes[index] || []).map(([x, y, r, h, angle]) => {
    const geo = new T.CylinderGeometry(r, r, h, 36, 1, true, -Math.PI / 2, Math.PI);
    geo.rotateZ(-angle);
    geo.translate(x, 270 - y, 0);
    const { position, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i) / 480,
        v = position.getY(i) / 270;
      uv.setXY(i, u, v);
      position.setXYZ(i, u - 0.5, v - 0.5, position.getZ(i) / 3500);
    }
    return geo;
  });
}

export function createStage(host: HTMLElement, request: () => void, fail: () => void): MemoryStage {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  renderer.autoClear = false;
  const camera = new T.PerspectiveCamera((2 * Math.atan(0.25) * 180) / Math.PI, 1, 0.1, 6);
  const photoScene = new T.Scene();
  const sun = new T.DirectionalLight(0xffffff, 0.28);
  photoScene.add(new T.AmbientLight(0xffffff, 2.98), sun);
  const sheet = new T.PlaneGeometry(1, 1, 60, 36);
  const slab = new T.BoxGeometry(1, 1, 1, 48, 24, 1);
  const layers = [0, 1, 2].map((i) => {
    const mesh = new T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>(
      sheet,
      new T.MeshLambertMaterial({ transparent: true, depthWrite: false }),
    );
    mesh.renderOrder = i;
    photoScene.add(mesh);
    return mesh;
  });
  const proxies = scenes.map((_, i) =>
    relief(i).map((geo) => {
      const mesh = new T.Mesh(geo, layers[2].material);
      mesh.renderOrder = 3;
      photoScene.add(mesh);
      return mesh;
    }),
  );

  const stage = new T.Scene();
  const flat = new T.OrthographicCamera(-1, 1, 0.5, -0.5, 0.1, 6);
  flat.position.z = 3;
  const paper = fibre();
  const shadow = new T.Mesh(
    sheet,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        "varying vec2 p; void main(){ p=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader:
        "varying vec2 p; void main(){ float d=length(max(abs(p)-vec2(.32,.29),0.)); gl_FragColor=vec4(.05,.025,.01,.52*(1.-smoothstep(0.,.19,d))); }",
    }),
  );
  const binding = new T.Group();
  stage.add(binding);
  const cloth = new T.MeshStandardMaterial({ color: 0x122c3d, roughness: 1 });
  const edge = new T.MeshStandardMaterial({ map: paper, roughness: 0.96 });
  const block = new T.BoxGeometry();
  const boards = [-1, 1].map((sign) => {
    const pivot = new T.Group();
    const cover = new T.Mesh(block, cloth);
    const pages = new T.Mesh(block, edge);
    const print = new T.Mesh(sheet, leafMaterial(paper));
    pivot.add(cover, pages, print);
    binding.add(pivot);
    return { sign, pivot, cover, pages, print };
  });
  const key = sun.clone();
  stage.add(new T.AmbientLight(0xfff9ee, 2.2), key);
  stage.add(shadow);
  const flying = new T.Mesh(sheet, leafMaterial(paper));
  stage.add(flying);

  let dead = false,
    lost = false;
  let width = 0,
    height = 0;
  let dpr = Math.min(1.5, window.devicePixelRatio || 1);
  let slow = 0;
  const loader = new T.TextureLoader();
  const cache = new Map<string, T.Texture>();
  function texture(i: number, suffix = "") {
    if (i < 0 || i >= scenes.length) return paper;
    const id = String(i + 1) + suffix;
    if (!cache.has(id)) {
      const t = loader.load(
        sceneUrl(id),
        () => {
          if (!dead && cache.has(id)) request();
        },
        undefined,
        () => {
          if (!dead && cache.has(id)) fail();
        },
      );
      if (suffix !== "-depth") t.colorSpace = T.SRGBColorSpace;
      cache.set(id, t);
    }
    return cache.get(id)!;
  }
  function onLost(e: Event) {
    e.preventDefault();
    lost = true;
    host.dataset.static = "true";
    canvas.hidden = true;
  }
  function onRestore() {
    lost = false;
    host.dataset.static = "false";
    request();
  }
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestore);

  function draw(index: number, t: number) {
    if (lost || dead) return;
    const start = performance.now();
    if (width !== host.clientWidth || height !== host.clientHeight) {
      width = host.clientWidth;
      height = host.clientHeight;
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
    }
    if (!height || !width) return;
    const aspect = width / height;
    const mobile = aspect < 0.95;
    const last = index === scenes.length - 1;
    const meta = scenes[index];
    const progress = last ? 0 : ease(t, 0.52, 0.91);
    const depth = 1 - ease(t, 0.34, 0.52);
    const move = ease(t, 0, 0.38) * depth;
    const close = last ? ease(t, 0.32, 0.85) : 0;
    const reveal = last ? ease(t, 0.02, 0.36) : 0;
    const maps = ["-0", "-1", "-2", "-depth"].map((s) => texture(index, s));
    const full = texture(index);
    const next = texture(index + 1);
    if (index + 1 < scenes.length) for (const s of ["-0", "-1", "-2", "-depth"]) texture(index + 1, s);
    for (const [id, item] of cache) {
      const offset = Number(id.split("-")[0]) - 1 - index;
      if (offset > 1 || offset < (id.includes("-") ? 0 : -2)) {
        item.dispose();
        cache.delete(id);
      }
    }
    const ready = maps.every((m) => m.image) && full.image;
    canvas.hidden = !ready;
    host.dataset.static = String(!ready && last);
    if (!ready) return;

    renderer.clear();
    const [dx, dy, dz] = meta.light.direction;
    sun.position.set(dx, dy, dz);
    key.position.copy(sun.position);
    key.color.copy(sun.color.setRGB(1, meta.light.color_temp_k / 5500, meta.light.color_temp_k / 6500));
    // Use the incoming still beneath the falling leaf.
    const behind = !last && t >= 0.52 && next.image;
    const focus = behind ? scenes[index + 1].focus : meta.focus;
    const w = Math.max(ratio, aspect);
    const h = w / ratio;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const centre = (focus - 0.5) * (w - aspect);
    camera.position.set(centre + move * 0.018, move * 0.005, 2 - 0.125 * move);
    layers.forEach((mesh, i) => {
      mesh.visible = !behind || i === 0;
      const spec = meta.layers[i];
      const box = spec.proxy3d === "box";
      mesh.geometry = box ? slab : sheet;
      const z = (1 - spec.depth) * depth * 0.145;
      const scale = 1 - z / 2;
      mesh.scale.set(w * scale, h * scale, box ? 0.001 + move * 0.004 : 1);
      // Compensate for the off-centre mobile crop before the camera moves.
      mesh.position.set(centre * (1 - scale), 0, z);
      const mat = mesh.material;
      mat.map = behind ? next : maps[i];
      mat.displacementMap = maps[3];
      mat.displacementScale = move * 0.007;
    });
    proxies.forEach((group, i) =>
      group.forEach((mesh) => {
        mesh.visible = index === i && move > 0;
        mesh.position.copy(layers[2].position);
        mesh.scale.copy(layers[2].scale);
        mesh.scale.z = move;
      }),
    );
    renderer.render(photoScene, camera);
    renderer.clearDepth();

    flat.left = -aspect / 2;
    flat.right = aspect / 2;
    flat.updateProjectionMatrix();
    const size = Math.min(aspect * (mobile ? 0.63 + close * 0.15 : 0.31 + 0.16 * close), mix(0.164, mobile ? 0.39 : 0.535, reveal));
    const bw = size / 1.4;
    const x = mix(mobile ? 0 : -aspect * 0.14, mobile ? 0 : aspect * 0.235, reveal) - bw * 0.5 * close;
    const y = mix(-0.235, mobile ? -0.06 : 0, reveal);
    const thickness = 0.004 + (index + progress) * 0.002;
    binding.position.set(x, y, 0);
    binding.rotation.x = -0.38 * (1 - close);
    binding.visible = index > 0 || t > 0.52;
    shadow.visible = binding.visible;
    shadow.position.set(x + bw * 0.5 * close, y - 0.014, -0.09);
    shadow.scale.set(bw * (2.6 - close * 1.2), size * 1.35, 1);
    for (const { sign, pivot, cover, pages, print } of boards) {
      pivot.rotation.y = sign < 0 ? close * Math.PI : 0;
      cover.position.set((sign * bw) / 2, 0, -thickness - 0.004);
      cover.scale.set(bw * 1.03, size * 1.03, 0.008);
      pages.position.set((sign * bw) / 2, 0, -thickness * 0.5);
      pages.scale.set(bw, size, thickness);
      print.position.set((sign * bw) / 2, 0, 0.001);
      print.scale.set(bw, size, 1);
      const page = index - (sign < 0 ? (progress > 0.72 ? 1 : 2) : 1);
      const u = print.material.uniforms;
      const photo = texture(page);
      u.photo.value = photo.image ? photo : paper;
      u.margin.value = 1;
      u.crop.value.set(1, 1);
      u.focus.value = scenes[page]?.focus ?? 0.5;
    }
    flying.visible = !!behind;
    if (behind) {
      const bend = Math.sin(progress * Math.PI);
      const fw = mix(aspect, bw, progress),
        fh = mix(1, size, progress);
      flying.position.set((x + bw / 2) * progress, y * progress, 0.003 + 0.25 * (1 - progress));
      flying.scale.set(fw, fh, 0.28);
      flying.rotation.set(binding.rotation.x * progress, -0.37 * bend, 0.06 * bend);
      const u = flying.material.uniforms;
      u.photo.value = full;
      u.margin.value = progress;
      u.curl.value = bend;
      u.focus.value = meta.focus;
      u.crop.value.set(mix(Math.min(1, aspect / ratio), 1, progress), mix(Math.min(1, ratio / aspect), 1, progress));
    }
    renderer.render(stage, flat);
    // Keep the title accessible to HTML typography during the final turn.
    const board = host.querySelector<HTMLElement>(".memory-board");
    if (board) {
      board.style.width = bw * height * 1.04 + "px";
      board.style.left = width / 2 + x * height + "px";
      board.style.top = height * (0.5 - y - size * 0.52) + "px";
      board.style.transform = `rotateX(${-binding.rotation.x}rad) rotateY(${(1 - close) * Math.PI}rad)`;
      board.style.visibility = close > 0.5 ? "visible" : "hidden";
    }
    if (performance.now() - start > 24 && ++slow >= 6 && dpr > 1) {
      dpr = 1;
      width = 0;
      request();
    }
  }

  return {
    draw,
    dispose() {
      dead = true;
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestore);
      canvas.remove();
      cache.forEach((t) => t.dispose());
      for (const item of [sheet, slab, block, cloth, edge, paper, flying.material, shadow.material])
        item.dispose();
      boards.forEach((b) => b.print.material.dispose());
      layers.forEach((l) => l.material.dispose());
      proxies.flat().forEach((m) => m.geometry.dispose());
      renderer.dispose();
      host.querySelector(".memory-board")?.removeAttribute("style");
    },
  };
}
