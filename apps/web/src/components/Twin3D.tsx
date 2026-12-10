import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { segmentWidths, TONE_COLOR, type TwinLayer, type TwinSegment } from '../lib/twin';

const WIDTH = 12;
const DEPTH = 3.2;
const HEIGHT = 0.55;
const LAYER_GAP = 1.1;
const SEGMENT_GAP = 0.12;
const ACCENT = '#e69b65';
const LINE = '#2d3339';

/** WebGL view of the endpoint as stacked layers. Loaded on demand.
 * It draws only when something changes (no animation loop), and names are
 * React text placed over the canvas, never HTML inside it. */
export default function Twin3D({
  layers,
  selectedId,
  onSelect,
  onHover,
  height = 520,
}: {
  layers: TwinLayer[];
  selectedId: string | null;
  onSelect: (segment: TwinSegment | null) => void;
  onHover: (segment: TwinSegment | null) => void;
  height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const select = useRef<(id: string | null) => void>(() => undefined);
  // Keep the latest callbacks without rebuilding the scene.
  const handlers = useRef({ onSelect, onHover });
  useEffect(() => {
    handlers.current = { onSelect, onHover };
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor('#0d0f11');
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden', 'true');

    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight('#ffffff', 1.4));
    const sun = new THREE.DirectionalLight('#ffffff', 1.6);
    sun.position.set(6, 12, 8);
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    const stackHeight = layers.length * (HEIGHT + LAYER_GAP);
    camera.position.set(11, stackHeight / 2 + 7, 21);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, stackHeight / 2 - LAYER_GAP / 2, 0);
    controls.enableDamping = false;
    controls.minDistance = 8;
    controls.maxDistance = 45;
    controls.maxPolarAngle = Math.PI * 0.49;

    const meshes: THREE.Mesh[] = [];
    const disposables: { dispose: () => void }[] = [];
    const bySegment = new Map<string, { mesh: THREE.Mesh; edges: THREE.LineSegments; segment: TwinSegment }>();
    const anchors: THREE.Vector3[] = [];

    layers.forEach((layer, li) => {
      const y = li * (HEIGHT + LAYER_GAP);
      anchors.push(new THREE.Vector3(-WIDTH / 2 - 0.4, y, DEPTH / 2));
      if (layer.segments.length === 0) {
        // Not collected: an empty outline, so the gap in knowledge stays visible.
        const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(WIDTH, HEIGHT, DEPTH));
        const m = new THREE.LineBasicMaterial({ color: layer.state === 'failing' ? TONE_COLOR.error : LINE });
        const outline = new THREE.LineSegments(g, m);
        outline.position.set(0, y, 0);
        scene.add(outline);
        disposables.push(g, m);
        return;
      }
      const widths = segmentWidths(layer.segments, WIDTH, SEGMENT_GAP);
      let x = -WIDTH / 2;
      layer.segments.forEach((segment, si) => {
        const w = widths[si] ?? 0;
        const geometry = new THREE.BoxGeometry(w, HEIGHT, DEPTH);
        const material = new THREE.MeshStandardMaterial({
          color: TONE_COLOR[segment.tone],
          roughness: 0.85,
          metalness: 0.05,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x + w / 2, y, 0);
        mesh.userData = { segmentId: segment.id };
        const edgeGeometry = new THREE.EdgesGeometry(geometry);
        const edgeMaterial = new THREE.LineBasicMaterial({
          color: layer.state === 'failing' ? TONE_COLOR.error : LINE,
        });
        const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
        edges.position.copy(mesh.position);
        scene.add(mesh, edges);
        meshes.push(mesh);
        bySegment.set(segment.id, { mesh, edges, segment });
        disposables.push(geometry, material, edgeGeometry, edgeMaterial);
        x += w + SEGMENT_GAP;
      });
    });

    const size = { w: 1, h: height };
    const projected = new THREE.Vector3();
    const render = () => {
      renderer.render(scene, camera);
      anchors.forEach((a, i) => {
        const label = labels.current[i];
        if (!label) return;
        projected.copy(a).project(camera);
        const px = ((projected.x + 1) / 2) * size.w;
        const py = ((1 - projected.y) / 2) * size.h;
        label.style.transform = `translate(${String(Math.round(px))}px, ${String(Math.round(py))}px) translate(-100%, -50%)`;
      });
    };

    let selected: string | null = null;
    select.current = (id) => {
      if (selected) {
        const old = bySegment.get(selected);
        if (old) {
          (old.mesh.material as THREE.MeshStandardMaterial).emissive.set('#000000');
          (old.edges.material as THREE.LineBasicMaterial).color.set(LINE);
        }
      }
      selected = id;
      const now = id ? bySegment.get(id) : undefined;
      if (now) {
        (now.mesh.material as THREE.MeshStandardMaterial).emissive.set(ACCENT).multiplyScalar(0.35);
        (now.edges.material as THREE.LineBasicMaterial).color.set(ACCENT);
      }
      render();
    };

    const resize = () => {
      size.w = Math.max(1, el.clientWidth);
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
    let hovered: string | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      // A drag rotates the view; only a click selects.
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) handlers.current.onSelect(pick(e));
      down = null;
    };
    const onMove = (e: PointerEvent) => {
      if (down) return;
      const seg = pick(e);
      if ((seg?.id ?? null) === hovered) return;
      hovered = seg?.id ?? null;
      renderer.domElement.style.cursor = seg ? 'pointer' : 'grab';
      handlers.current.onHover(seg);
    };
    const onLeave = () => {
      hovered = null;
      handlers.current.onHover(null);
    };
    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);
    resize();

    return () => {
      ro.disconnect();
      controls.removeEventListener('change', render);
      controls.dispose();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      canvas.remove();
      select.current = () => undefined;
    };
  }, [layers, height]);

  useEffect(() => {
    select.current(selectedId);
  }, [selectedId, layers]);

  return (
    <div ref={box} className="twin-canvas" style={{ height }}>
      {layers.map((layer, i) => (
        <div
          key={layer.id}
          ref={(node) => {
            labels.current[i] = node;
          }}
          className={`twin-label ${layer.state}`}
        >
          {layer.label}
        </div>
      ))}
    </div>
  );
}
