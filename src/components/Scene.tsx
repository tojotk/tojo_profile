import { useEffect, useRef } from "react";
import * as THREE from "three";

/**
 * Fixed full-screen 3D background — deliberately quiet: a slowly turning
 * fine-line crystal with a smaller crystal inside, one thin orbit ring and a
 * little dust. It drifts between sections as the visitor scrolls and leans
 * gently toward the cursor.
 */

type Props = { activeIndex: number };

type Target = { x: number; y: number; s: number; op: number };

const LINE_A = new THREE.Color("#5b8fe8"); // soft sapphire
const LINE_B = new THREE.Color("#8cc4f0"); // pale ice

function makeSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.3, "rgba(255,255,255,0.7)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function Scene({ activeIndex }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef(activeIndex);

  useEffect(() => {
    indexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      return; // no WebGL: the page still looks fine on the plain gradient
    }

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(pixelRatio);
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 9);

    const sprite = makeSprite();
    const disposables: { dispose: () => void }[] = [sprite];

    const root = new THREE.Group(); // moves between sections
    const body = new THREE.Group(); // rotates
    root.add(body);
    scene.add(root);

    const lineMat = (color: THREE.Color, opacity: number) =>
      new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });

    /* ---------- outer crystal: fine edges + vertex dots ---------- */
    const outerGeo = new THREE.IcosahedronGeometry(2.15, 1);
    const outerEdges = new THREE.EdgesGeometry(outerGeo);
    const outerMat = lineMat(LINE_A, 0.3);
    body.add(new THREE.LineSegments(outerEdges, outerMat));

    const dotsMat = new THREE.PointsMaterial({ map: sprite, color: LINE_B, size: 0.1, transparent: true, opacity: 0.5, depthWrite: false });
    body.add(new THREE.Points(outerGeo, dotsMat));
    disposables.push(outerGeo, outerEdges, outerMat, dotsMat);

    /* ---------- inner crystal, turning the other way ---------- */
    const innerGeo = new THREE.OctahedronGeometry(1.05, 0);
    const innerEdges = new THREE.EdgesGeometry(innerGeo);
    const innerMat = lineMat(LINE_B, 0.4);
    const inner = new THREE.LineSegments(innerEdges, innerMat);
    body.add(inner);
    disposables.push(innerGeo, innerEdges, innerMat);

    /* ---------- one thin orbit ring with a tiny satellite ---------- */
    const ringGeo = new THREE.TorusGeometry(3.05, 0.005, 6, 200);
    const ringMat = new THREE.MeshBasicMaterial({ color: LINE_A, transparent: true, opacity: 0.25, depthWrite: false });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.set(1.15, 0.25, 0);
    const satMat = new THREE.SpriteMaterial({ map: sprite, color: LINE_B, transparent: true, opacity: 0.6, depthWrite: false });
    const sat = new THREE.Sprite(satMat);
    sat.scale.set(0.22, 0.22, 1);
    ring.add(sat);
    body.add(ring);
    disposables.push(ringGeo, ringMat, satMat);

    /* ---------- sparse dust ---------- */
    const DUST = 180;
    const dPos = new Float32Array(DUST * 3);
    for (let i = 0; i < DUST; i++) {
      dPos[i * 3] = (Math.random() - 0.5) * 28;
      dPos[i * 3 + 1] = (Math.random() - 0.5) * 18;
      dPos[i * 3 + 2] = -Math.random() * 14 - 1;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dPos, 3));
    const dustMat = new THREE.PointsMaterial({ map: sprite, size: 0.07, color: 0x8fa8d0, transparent: true, opacity: 0.28, depthWrite: false });
    const dust = new THREE.Points(dustGeo, dustMat);
    scene.add(dust);
    disposables.push(dustGeo, dustMat);

    /* ---------- layout / interaction ---------- */
    let aspect = 1;
    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      aspect = w / h;
      renderer.setSize(w, h);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    const onMove = (e: PointerEvent) => {
      mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const targetFor = (i: number): Target => {
      const vh = 2 * 9 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const W = vh * aspect;
      if (aspect < 0.95) {
        return { x: 0, y: i === 0 ? 3.0 : 3.2, s: i === 0 ? 0.55 : 0.5, op: i === 0 ? 0.55 : 0.2 };
      }
      return (
        [
          { x: 0, y: 0.2, s: 1.1, op: 0.85 },
          { x: -W * 0.43, y: 0.4, s: 0.55, op: 0.35 },
          { x: W * 0.45, y: 0.2, s: 0.55, op: 0.32 },
          { x: -W * 0.46, y: -0.3, s: 0.52, op: 0.3 },
          { x: W * 0.45, y: 0.1, s: 0.55, op: 0.32 },
          { x: 0, y: -1.2, s: 1.0, op: 0.2 },
        ][i] ?? { x: 0, y: 0, s: 1, op: 0.25 }
      );
    };

    const cur: Target = { ...targetFor(indexRef.current) };
    root.position.set(cur.x, cur.y, 0);
    root.scale.setScalar(cur.s);

    const clock = new THREE.Clock();
    let time = 0;
    let raf = 0;

    // adaptive quality: if frames are slow, step the render resolution down
    const levels = [pixelRatio, Math.min(pixelRatio, 1), 0.75];
    let level = 0;
    let acc = 0;
    let frames = 0;

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const raw = clock.getDelta();
      const dt = Math.min(raw, 0.05);
      if (!document.hidden && raw < 0.5) {
        acc += raw;
        frames++;
        if (frames === 40) {
          if (acc / frames > 0.026 && level < levels.length - 1) {
            level++;
            renderer.setPixelRatio(levels[level]);
            renderer.setSize(window.innerWidth, window.innerHeight);
          }
          acc = 0;
          frames = 0;
        }
      }
      const motion = reduced ? 0 : 1;
      time += dt * motion;

      const k = 1 - Math.exp(-dt * 2.6);
      const t = targetFor(indexRef.current);
      cur.x += (t.x - cur.x) * k;
      cur.y += (t.y - cur.y) * k;
      cur.s += (t.s - cur.s) * k;
      cur.op += (t.op - cur.op) * k;

      const m = 1 - Math.exp(-dt * 4);
      mouse.x += (mouse.tx - mouse.x) * m;
      mouse.y += (mouse.ty - mouse.y) * m;

      const scrollY = window.scrollY;
      root.position.set(cur.x + mouse.x * 0.2, cur.y - mouse.y * 0.15 - scrollY * 0.0004, 0);
      root.scale.setScalar(cur.s);

      camera.position.z = 9 - Math.min(scrollY / 6000, 1) * 1;
      camera.lookAt(0, 0, 0);

      body.rotation.y = time * 0.09 + scrollY * 0.0008 + mouse.x * 0.25;
      body.rotation.x = Math.sin(time * 0.15) * 0.12 + mouse.y * 0.15;
      inner.rotation.y = -time * 0.22;
      inner.rotation.x = time * 0.14;
      ring.rotation.z += 0.0015 * motion;
      const a = time * 0.4;
      sat.position.set(Math.cos(a) * 3.05, Math.sin(a) * 3.05, 0);

      outerMat.opacity = 0.3 * cur.op;
      dotsMat.opacity = 0.5 * cur.op;
      innerMat.opacity = 0.4 * cur.op;
      ringMat.opacity = 0.25 * cur.op;
      satMat.opacity = 0.6 * cur.op;

      dust.position.y = scrollY * 0.0014;
      dust.rotation.y = time * 0.008;

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 opacity-[0.8]" />;
}
