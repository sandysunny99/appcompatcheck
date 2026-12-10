import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { measureFrames, summarizeFrames, webglRenderer, type RenderMeasurement } from '../lib/perf';
import { pixelRatioFor, QUALITY, type Quality } from '../lib/prefs';
import { planTwinScene, TONE_COLOR, type TwinLayer, type TwinPerspective, type TwinSegment } from '../lib/twin';

const ACCENT = '#e69b65';
const LINE = '#2d3339';
const BOARD = '#1c2024';
/** Camera moves (500–800 ms in DESIGN_SYSTEM.md) and the exploded view (450–750 ms). */
const CAMERA_MS = 650;
const EXPLODE_MS = 600;

export interface TwinHandle {
  /** Frame everything from the current viewing direction. */
  fit: () => void;
  /** Return to the starting viewpoint. */
  reset: () => void;
  /** Turn the camera once around the model and time every frame. */
  measure: () => Promise<RenderMeasurement | null>;
}

const ease = (k: number) => 1 - Math.pow(1 - k, 3);

interface SceneApi {
  select: (id: string | null) => void;
  explode: (on: boolean) => void;
  fit: () => void;
  reset: () => void;
  measure: () => Promise<RenderMeasurement | null>;
}
const IDLE: SceneApi = {
  select: () => undefined,
  explode: () => undefined,
  fit: () => undefined,
  reset: () => undefined,
  measure: () => Promise.resolve(null),
};

/** WebGL view of the endpoint. Loaded on demand.
 * It draws only when something changes: there is no permanent animation loop.
 * Short camera and explode animations run frame by frame and stop when done;
 * they jump to the end under reduced motion or when the page is hidden, and
 * a drag interrupts them. Names are React text placed over the canvas, never
 * HTML inside it. */
export default function Twin3D({
  layers,
  perspective,
  exploded,
  selectedId,
  onSelect,
  onHover,
  reducedMotion,
  quality,
  ref,
}: {
  layers: TwinLayer[];
  perspective: TwinPerspective;
  exploded: boolean;
  selectedId: string | null;
  onSelect: (segment: TwinSegment | null) => void;
  onHover: (segment: TwinSegment | null) => void;
  reducedMotion: boolean;
  quality: Quality;
  ref?: Ref<TwinHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const api = useRef<SceneApi>(IDLE);
  const plan = useMemo(() => planTwinScene(layers, perspective), [layers, perspective]);
  // Keep the latest values without rebuilding the scene.
  const latest = useRef({ onSelect, onHover, reducedMotion, exploded });
  useEffect(() => {
    latest.current = { onSelect, onHover, reducedMotion, exploded };
  });

  useImperativeHandle(ref, () => ({
    fit: () => {
      api.current.fit();
    },
    reset: () => {
      api.current.reset();
    },
    measure: () => api.current.measure(),
  }));

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: QUALITY[quality].antialias });
    renderer.setPixelRatio(pixelRatioFor(quality, window.devicePixelRatio));
    renderer.setClearColor('#0d0f11');
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden', 'true');

    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight('#ffffff', 1.3));
    const key = new THREE.DirectionalLight('#ffffff', 1.5);
    key.position.set(6, 12, 8);
    const rim = new THREE.DirectionalLight('#82a5c9', 0.35);
    rim.position.set(-8, 4, -10);
    scene.add(key, rim);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 300);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.minDistance = 3;
    controls.maxDistance = 60;
    controls.maxPolarAngle = Math.PI * 0.49;

    const disposables: { dispose: () => void }[] = [];
    const meshes: THREE.Mesh[] = [];
    const bySegment = new Map<string, { mesh: THREE.Mesh; edges: THREE.LineSegments; segment: TwinSegment }>();
    const groups = new Map<number, THREE.Group>();
    const groupFor = (layerIndex: number) => {
      let g = groups.get(layerIndex);
      if (!g) {
        g = new THREE.Group();
        groups.set(layerIndex, g);
        scene.add(g);
      }
      return g;
    };

    if (plan.board) {
      const geometry = new THREE.BoxGeometry(...plan.board.size);
      const material = new THREE.MeshStandardMaterial({ color: BOARD, roughness: 0.6, metalness: 0.35 });
      const board = new THREE.Mesh(geometry, material);
      board.position.set(...plan.board.position);
      const edgeGeometry = new THREE.EdgesGeometry(geometry);
      const edgeMaterial = new THREE.LineBasicMaterial({ color: LINE });
      const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
      edges.position.copy(board.position);
      scene.add(board, edges);
      disposables.push(geometry, material, edgeGeometry, edgeMaterial);
    }

    for (const outline of plan.outlines) {
      // Not collected: an empty outline, so the gap in knowledge stays visible.
      const box3 = new THREE.BoxGeometry(...outline.size);
      const g = new THREE.EdgesGeometry(box3);
      const m = new THREE.LineBasicMaterial({ color: outline.failing ? TONE_COLOR.error : LINE });
      const line = new THREE.LineSegments(g, m);
      line.position.set(...outline.position);
      groupFor(outline.layerIndex).add(line);
      disposables.push(box3, g, m);
    }

    for (const block of plan.blocks) {
      const geometry = new THREE.BoxGeometry(...block.size);
      const material = new THREE.MeshStandardMaterial({
        color: TONE_COLOR[block.segment.tone],
        roughness: perspective === 'hardware' ? 0.45 : 0.8,
        metalness: perspective === 'hardware' ? 0.4 : 0.05,
        transparent: true,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...block.position);
      mesh.userData = { segmentId: block.segment.id };
      const edgeGeometry = new THREE.EdgesGeometry(geometry);
      const edgeMaterial = new THREE.LineBasicMaterial({ color: block.failing ? TONE_COLOR.error : LINE });
      const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
      edges.position.copy(mesh.position);
      groupFor(block.layerIndex).add(mesh, edges);
      meshes.push(mesh);
      bySegment.set(block.segment.id, { mesh, edges, segment: block.segment });
      disposables.push(geometry, material, edgeGeometry, edgeMaterial);
    }

    // Layer spacing: stacked layers sit close together, the exploded view pulls them apart.
    const home = new THREE.Vector3(...plan.viewDirection).normalize();
    let gap = latest.current.exploded ? plan.explodedGap : plan.collapsedGap;
    const placeGroups = () => {
      for (const [li, g] of groups) g.position.y = li < 0 ? 0 : li * (plan.layerHeight + gap);
    };
    placeGroups();

    const size = { w: 1, h: 1 };
    const projected = new THREE.Vector3();
    const anchorWorld = new THREE.Vector3();
    const render = () => {
      renderer.render(scene, camera);
      plan.labels.forEach((label, i) => {
        const node = labels.current[i];
        if (!node) return;
        anchorWorld.set(...label.anchor);
        if (label.layerIndex >= 0) anchorWorld.y += groups.get(label.layerIndex)?.position.y ?? 0;
        projected.copy(anchorWorld).project(camera);
        const px = ((projected.x + 1) / 2) * size.w;
        const py = ((1 - projected.y) / 2) * size.h;
        const shift = label.align === 'left' ? 'translate(-100%, -50%)' : 'translate(-50%, -100%)';
        node.style.transform = `translate(${String(Math.round(px))}px, ${String(Math.round(py))}px) ${shift}`;
      });
    };

    // Two independent animation channels, so a camera move and the exploded
    // view can run together. Each stops itself when done.
    const frames: Record<'camera' | 'explode', number | null> = { camera: null, explode: null };
    const stop = (channel: 'camera' | 'explode') => {
      const f = frames[channel];
      if (f !== null) cancelAnimationFrame(f);
      frames[channel] = null;
    };
    const tween = (channel: 'camera' | 'explode', ms: number, step: (k: number) => void) => {
      stop(channel);
      if (latest.current.reducedMotion || document.hidden) {
        step(1);
        render();
        return;
      }
      const start = performance.now();
      const tick = (now: number) => {
        const k = Math.min(1, (now - start) / ms);
        step(ease(k));
        render();
        frames[channel] = k < 1 ? requestAnimationFrame(tick) : null;
      };
      frames[channel] = requestAnimationFrame(tick);
    };
    // A drag takes over from any camera move in progress.
    const stopCamera = () => {
      stop('camera');
    };
    controls.addEventListener('start', stopCamera);

    const moveCamera = (target: THREE.Vector3, position: THREE.Vector3) => {
      const fromTarget = controls.target.clone();
      const fromPosition = camera.position.clone();
      tween('camera', CAMERA_MS, (k) => {
        controls.target.lerpVectors(fromTarget, target, k);
        camera.position.lerpVectors(fromPosition, position, k);
        controls.update();
      });
    };
    /** Bounding sphere framing, measured with the layers at `atGap` (where an
     * explode is heading) so the camera aims at the end state. */
    const framing = (atGap = gap) => {
      const current = gap;
      gap = atGap;
      placeGroups();
      const bounds = new THREE.Box3().setFromObject(scene);
      gap = current;
      placeGroups();
      const sphere = bounds.getBoundingSphere(new THREE.Sphere());
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const fitHeight = sphere.radius / Math.sin(fov / 2);
      const fitWidth = fitHeight / Math.max(camera.aspect, 0.5);
      return { center: sphere.center, distance: Math.max(fitHeight, fitWidth) * 0.9 };
    };
    const fit = (direction?: THREE.Vector3, atGap?: number) => {
      const { center, distance } = framing(atGap);
      const dir = direction ?? camera.position.clone().sub(controls.target).normalize();
      moveCamera(center, center.clone().addScaledVector(dir, distance));
    };

    let selected: string | null = null;
    let hovered: string | null = null;
    const paint = () => {
      const focus = selected ? bySegment.get(selected) : undefined;
      for (const { mesh, edges, segment } of bySegment.values()) {
        const material = mesh.material as THREE.MeshStandardMaterial;
        const isFocus = focus?.segment.id === segment.id;
        const isHover = !isFocus && hovered === segment.id;
        material.emissive.set(isFocus || isHover ? ACCENT : '#000000').multiplyScalar(isFocus ? 0.35 : 0.15);
        // Isolation: everything else steps back while a block is in focus.
        material.opacity = focus && !isFocus && !isHover ? 0.2 : 1;
        (edges.material as THREE.LineBasicMaterial).color.set(isFocus ? ACCENT : LINE);
      }
    };
    const select = (id: string | null) => {
      if (selected === id) return;
      selected = id;
      paint();
      const focus = id ? bySegment.get(id) : undefined;
      if (!focus) {
        render();
        return;
      }
      // Camera push-in towards the selected block, keeping the viewing direction.
      const target = focus.mesh.getWorldPosition(new THREE.Vector3());
      const dir = camera.position.clone().sub(controls.target).normalize();
      const radius = new THREE.Box3().setFromObject(focus.mesh).getBoundingSphere(new THREE.Sphere()).radius;
      moveCamera(target, target.clone().addScaledVector(dir, Math.max(9, radius * 5)));
    };

    const explode = (on: boolean) => {
      const from = gap;
      const to = on ? plan.explodedGap : plan.collapsedGap;
      if (from === to) return;
      // Keep the whole model in view unless a block is in focus.
      if (!selected) fit(undefined, to);
      tween('explode', EXPLODE_MS, (k) => {
        gap = from + (to - from) * k;
        placeGroups();
      });
    };

    let disposed = false;
    const measure = async (): Promise<RenderMeasurement | null> => {
      stop('camera');
      const target = controls.target.clone();
      const offset = camera.position.clone().sub(target);
      const up = new THREE.Vector3(0, 1, 0);
      const intervals = await measureFrames((k) => {
        if (disposed) return;
        camera.position.copy(target).add(offset.clone().applyAxisAngle(up, k * Math.PI * 2));
        camera.lookAt(target);
        render();
      });
      if (disposed) return null;
      camera.position.copy(target).add(offset);
      controls.update();
      render();
      const stats = intervals ? summarizeFrames(intervals) : null;
      if (!stats) return null;
      return {
        view: 'twin',
        at: new Date().toISOString(),
        quality,
        pixelRatio: renderer.getPixelRatio(),
        width: size.w,
        height: size.h,
        objects: meshes.length,
        gpu: webglRenderer(renderer.getContext()),
        stats,
      };
    };

    api.current = {
      measure,
      select,
      explode,
      fit: () => {
        fit(undefined, latest.current.exploded ? plan.explodedGap : plan.collapsedGap);
      },
      reset: () => {
        fit(home, plan.collapsedGap);
      },
    };

    const resize = () => {
      size.w = Math.max(1, el.clientWidth);
      size.h = Math.max(1, el.clientHeight);
      renderer.setSize(size.w, size.h);
      camera.aspect = size.w / size.h;
      camera.updateProjectionMatrix();
      render();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    controls.addEventListener('change', render);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const pick = (e: PointerEvent): TwinSegment | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(meshes, false)[0];
      const id = hit?.object.userData['segmentId'] as string | undefined;
      return id ? (bySegment.get(id)?.segment ?? null) : null;
    };
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      // A drag rotates the view; only a click selects.
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) latest.current.onSelect(pick(e));
      down = null;
    };
    const onMove = (e: PointerEvent) => {
      if (down) return;
      const seg = pick(e);
      if ((seg?.id ?? null) === hovered) return;
      hovered = seg?.id ?? null;
      renderer.domElement.style.cursor = seg ? 'pointer' : 'grab';
      paint();
      render();
      latest.current.onHover(seg);
    };
    const onLeave = () => {
      if (hovered === null) return;
      hovered = null;
      paint();
      render();
      latest.current.onHover(null);
    };
    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);

    resize();
    const start = framing();
    controls.target.copy(start.center);
    camera.position.copy(start.center).addScaledVector(home, start.distance);
    controls.update();
    render();

    return () => {
      disposed = true;
      stop('camera');
      stop('explode');
      ro.disconnect();
      controls.removeEventListener('change', render);
      controls.removeEventListener('start', stopCamera);
      controls.dispose();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      canvas.remove();
      api.current = IDLE;
    };
  }, [plan, perspective, quality]);

  useEffect(() => {
    api.current.select(selectedId);
  }, [selectedId, plan]);

  useEffect(() => {
    api.current.explode(exploded);
  }, [exploded, plan]);

  return (
    <div ref={box} className="twin-canvas">
      {plan.labels.map((label, i) => (
        <div
          key={label.key}
          ref={(node) => {
            labels.current[i] = node;
          }}
          className={`twin-label ${label.className}`}
        >
          {label.text}
        </div>
      ))}
    </div>
  );
}
