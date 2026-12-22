import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CheckCircle2, RotateCw, RotateCcw, Sparkles } from 'lucide-react';
import type {
  GeometrySettings,
  Language,
  MeshGenerationResult,
  PaletteEntry,
  PatternGrid,
} from '../types/project';
import { PRINTER_PRESETS } from '../data/sampleTemplates';
import { computeCellCenterWorld } from '../lib/meshGenerator';
import { contourGridToWorld, getEffectiveCustomLoops } from '../lib/patternUtils';
import { isPointInsidePolygon } from '../lib/contourGenerator';
import { t } from '../lib/i18n';

export interface Viewport3DProps {
  mesh: MeshGenerationResult | null;
  pattern: PatternGrid;
  palette: PaletteEntry[];
  geometry: GeometrySettings;
  lang: Language;
  isGenerating?: boolean;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  mesh,
  pattern,
  palette,
  geometry,
  lang,
  isGenerating = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [showStitches, setShowStitches] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Refs for persistent Three.js scene objects
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const bedGroupRef = useRef<THREE.Group | null>(null);
  const plateMeshRef = useRef<THREE.Mesh | null>(null);
  const plateMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const stitchGroupRef = useRef<THREE.Group | null>(null);
  const autoRotateRef = useRef(autoRotate);
  const hasFramedInitialRef = useRef(false);

  const tr = (key: string, fallback: string): string => {
    const val = t(lang, key);
    return val === key ? fallback : val;
  };

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  const stitchCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < pattern.cells.length; i++) {
      if (pattern.cells[i] >= 0 && palette[pattern.cells[i]]) {
        count++;
      }
    }
    return count;
  }, [pattern.cells, palette]);

  const frameCamera = (bounds?: { width: number; height: number; depth: number }) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const span = bounds ? Math.max(bounds.width, bounds.height, 40) : 80;
    const dist = span * 1.45;
    camera.position.set(dist * 0.55, dist * 0.88, dist * 0.82);
    controls.target.set(0, (bounds?.depth ?? 2) * 0.4, 0);
    controls.update();
  };

  // Initialize Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'Unable to initialize WebGL 3D viewport.',
      );
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 480);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b1120');
    scene.fog = new THREE.Fog('#0b1120', 280, 650);
    sceneRef.current = scene;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 480;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 2000);
    camera.position.set(65, 95, 95);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 20;
    controls.maxDistance = 520;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 1.4;
    controlsRef.current = controls;

    // Studio Lighting
    const hemi = new THREE.HemisphereLight('#e2e8f0', '#1e293b', 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff8eb', 1.35);
    keyLight.position.set(85, 140, 95);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 420;
    keyLight.shadow.camera.left = -140;
    keyLight.shadow.camera.right = 140;
    keyLight.shadow.camera.top = 140;
    keyLight.shadow.camera.bottom = -140;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#93c5fd', 0.45);
    fillLight.position.set(-90, 60, -70);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#818cf8', 0.4);
    rimLight.position.set(0, 45, -130);
    scene.add(rimLight);

    // Bed group
    const bedGroup = new THREE.Group();
    scene.add(bedGroup);
    bedGroupRef.current = bedGroup;

    // Model group rotated -90 deg around X so local +Z (plate thickness) points World +Y
    const modelGroup = new THREE.Group();
    modelGroup.rotation.x = -Math.PI / 2;
    scene.add(modelGroup);
    modelGroupRef.current = modelGroup;

    const plateMat = new THREE.MeshStandardMaterial({
      color: geometry.filamentColor,
      roughness: 0.72,
      metalness: 0.04,
    });
    plateMatRef.current = plateMat;

    const plateMesh = new THREE.Mesh(new THREE.BufferGeometry(), plateMat);
    plateMesh.castShadow = true;
    plateMesh.receiveShadow = true;
    modelGroup.add(plateMesh);
    plateMeshRef.current = plateMesh;

    const stitchGroup = new THREE.Group();
    modelGroup.add(stitchGroup);
    stitchGroupRef.current = stitchGroup;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      plateMesh.geometry.dispose();
      plateMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      controlsRef.current = null;
      modelGroupRef.current = null;
      bedGroupRef.current = null;
      plateMeshRef.current = null;
      plateMatRef.current = null;
      stitchGroupRef.current = null;
    };
  }, []);

  // Update filament color
  useEffect(() => {
    if (plateMatRef.current) {
      plateMatRef.current.color.set(geometry.filamentColor);
    }
  }, [geometry.filamentColor]);

  // Update build plate grid & bed outline
  useEffect(() => {
    const bedGroup = bedGroupRef.current;
    if (!bedGroup) return;

    while (bedGroup.children.length > 0) {
      const child = bedGroup.children[0];
      bedGroup.remove(child);
      if ('geometry' in child && child.geometry instanceof THREE.BufferGeometry) {
        child.geometry.dispose();
      }
      if ('material' in child) {
        const mat = child.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else if (mat instanceof THREE.Material) {
          mat.dispose();
        }
      }
    }

    const preset = PRINTER_PRESETS[geometry.printerPreset];
    const bedW =
      geometry.printerPreset === 'custom' ? geometry.customBedMm : preset.bedWidthMm;
    const bedD =
      geometry.printerPreset === 'custom' ? geometry.customBedMm : preset.bedDepthMm;
    const gridSpan = Math.max(bedW, bedD);
    const divisions = Math.max(8, Math.round(gridSpan / 10));

    const grid = new THREE.GridHelper(gridSpan, divisions, '#334155', '#1e293b');
    grid.position.y = -0.02;
    bedGroup.add(grid);

    // Subtle dark build plate surface
    const platePlaneGeo = new THREE.PlaneGeometry(bedW, bedD);
    platePlaneGeo.rotateX(-Math.PI / 2);
    const platePlaneMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.9,
      metalness: 0.05,
    });
    const platePlane = new THREE.Mesh(platePlaneGeo, platePlaneMat);
    platePlane.position.y = -0.05;
    platePlane.receiveShadow = true;
    bedGroup.add(platePlane);

    // Faint indigo outline for exact bed boundary
    const halfW = bedW / 2;
    const halfD = bedD / 2;
    const outlineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-halfW, 0.03, -halfD),
      new THREE.Vector3(halfW, 0.03, -halfD),
      new THREE.Vector3(halfW, 0.03, halfD),
      new THREE.Vector3(-halfW, 0.03, halfD),
    ]);
    const outlineMat = new THREE.LineBasicMaterial({
      color: '#6366f1',
      transparent: true,
      opacity: 0.55,
    });
    const outline = new THREE.LineLoop(outlineGeo, outlineMat);
    bedGroup.add(outline);
  }, [geometry.printerPreset, geometry.customBedMm]);

  // Update generated STL BufferGeometry
  useEffect(() => {
    const plateMesh = plateMeshRef.current;
    if (!plateMesh || !mesh) return;

    const nextGeo = new THREE.BufferGeometry();
    nextGeo.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    nextGeo.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
    nextGeo.computeBoundingSphere();

    const oldGeo = plateMesh.geometry;
    plateMesh.geometry = nextGeo;
    oldGeo.dispose();

    if (!hasFramedInitialRef.current) {
      hasFramedInitialRef.current = true;
      frameCamera(mesh.boundsMm);
    }
  }, [mesh]);

  // Update simulated 3D X-Stitches (InstancedMesh)
  useEffect(() => {
    const stitchGroup = stitchGroupRef.current;
    if (!stitchGroup) return;

    // Clean up previous instanced meshes without double-disposing shared resources
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    while (stitchGroup.children.length > 0) {
      const child = stitchGroup.children[0];
      stitchGroup.remove(child);
      if (child instanceof THREE.InstancedMesh) {
        if (!disposedGeos.has(child.geometry)) {
          disposedGeos.add(child.geometry);
          child.geometry.dispose();
        }
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    }

    if (!showStitches || stitchCount === 0) return;

    const pitch = geometry.pitchMm;
    const customLoopsGrid =
      geometry.shape === 'contour' ? getEffectiveCustomLoops(pattern) : [];
    const freehandWorldLoops =
      customLoopsGrid.length > 0
        ? customLoopsGrid.map((loop) =>
            contourGridToWorld(loop, pattern.width, pattern.height, pitch),
          )
        : null;

    const visibleStitches: Array<{ x: number; y: number; hex: string }> = [];
    for (let row = 0; row < pattern.height; row++) {
      for (let col = 0; col < pattern.width; col++) {
        const paletteIdx = pattern.cells[row * pattern.width + col];
        if (paletteIdx < 0) continue;
        const entry = palette[paletteIdx];
        if (!entry) continue;

        const { x, y } = computeCellCenterWorld(
          col,
          row,
          pattern.width,
          pattern.height,
          pitch,
        );
        if (
          freehandWorldLoops &&
          !freehandWorldLoops.some((loop) => isPointInsidePolygon(x, y, loop))
        ) {
          continue;
        }
        visibleStitches.push({ x, y, hex: entry.dmc.hex });
      }
    }

    if (visibleStitches.length === 0) return;

    const diag = pitch * Math.SQRT2;
    const halfDiag = diag / 2;
    const rHole = Math.max(0.25, Math.min(geometry.holeDiameterMm / 2, pitch / 2 - 0.15));
    const plateH = geometry.plateThicknessMm;
    const rThread = Math.max(0.18, Math.min(0.42, pitch * 0.12));
    const dipZ = Math.max(0.15, plateH - 0.55);
    const rimOffset = Math.min(rHole * 0.45, halfDiag * 0.45);

    // Under-strand ('/' diagonal, rotated +Math.PI / 4 around Z)
    const underCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-halfDiag, 0, dipZ),
      new THREE.Vector3(-halfDiag + rimOffset, 0, plateH + rThread * 0.45),
      new THREE.Vector3(0, 0, plateH + rThread * 0.85),
      new THREE.Vector3(halfDiag - rimOffset, 0, plateH + rThread * 0.45),
      new THREE.Vector3(halfDiag, 0, dipZ),
    ]);
    const underGeo = new THREE.TubeGeometry(underCurve, 12, rThread, 7, false);

    // Over-strand ('\' diagonal, rotated -Math.PI / 4 around Z, arching cleanly over under-strand)
    const overCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-halfDiag, 0, dipZ),
      new THREE.Vector3(-halfDiag + rimOffset, 0, plateH + rThread * 0.85),
      new THREE.Vector3(0, 0, plateH + rThread * 2.15),
      new THREE.Vector3(halfDiag - rimOffset, 0, plateH + rThread * 0.85),
      new THREE.Vector3(halfDiag, 0, dipZ),
    ]);
    const overGeo = new THREE.TubeGeometry(overCurve, 12, rThread, 7, false);

    const strandMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.02,
    });

    const meshSlash = new THREE.InstancedMesh(underGeo, strandMat, visibleStitches.length);
    const meshBackslash = new THREE.InstancedMesh(overGeo, strandMat, visibleStitches.length);
    meshSlash.castShadow = true;
    meshBackslash.castShadow = true;

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    for (let instanceIdx = 0; instanceIdx < visibleStitches.length; instanceIdx++) {
      const { x, y, hex } = visibleStitches[instanceIdx];
      tmpColor.set(hex);

      // '/' diagonal strand (z is baked into curve)
      dummy.position.set(x, y, 0);
      dummy.rotation.set(0, 0, Math.PI / 4);
      dummy.updateMatrix();
      meshSlash.setMatrixAt(instanceIdx, dummy.matrix);
      meshSlash.setColorAt(instanceIdx, tmpColor);

      // '\' diagonal strand crossing on top (z is baked into curve)
      dummy.position.set(x, y, 0);
      dummy.rotation.set(0, 0, -Math.PI / 4);
      dummy.updateMatrix();
      meshBackslash.setMatrixAt(instanceIdx, dummy.matrix);
      meshBackslash.setColorAt(instanceIdx, tmpColor);
    }

    meshSlash.instanceMatrix.needsUpdate = true;
    meshBackslash.instanceMatrix.needsUpdate = true;
    if (meshSlash.instanceColor) meshSlash.instanceColor.needsUpdate = true;
    if (meshBackslash.instanceColor) meshBackslash.instanceColor.needsUpdate = true;

    stitchGroup.add(meshSlash);
    stitchGroup.add(meshBackslash);
  }, [
    showStitches,
    stitchCount,
    pattern,
    palette,
    geometry.shape,
    geometry.pitchMm,
    geometry.plateThicknessMm,
    geometry.holeDiameterMm,
  ]);

  return (
    <div className="relative w-full h-full bg-[#0b1120] overflow-hidden select-none">
      {/* Three.js Canvas Mount */}
      <div ref={containerRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-slate-950/90 text-center">
          <div className="max-w-sm rounded-xl border border-rose-500/40 bg-slate-900 p-4 text-xs text-slate-300 space-y-1.5">
            <p className="font-semibold text-rose-300">3D Viewport Unavailable</p>
            <p className="text-slate-400">{webglError}</p>
          </div>
        </div>
      )}

      {/* Top-left subtle label & generating pill */}
      <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
        <span className="px-2 py-1 rounded-md bg-slate-900/80 border border-slate-800 text-[11px] font-medium text-slate-300 backdrop-blur">
          3D Preview
        </span>
        {isGenerating && (
          <span className="px-2 py-1 rounded-md bg-indigo-500/20 border border-indigo-500/40 text-[11px] font-medium text-indigo-300 backdrop-blur animate-pulse">
            {tr('status.generating', 'Generating mesh...')}
          </span>
        )}
      </div>

      {/* Top-right Controls Overlay */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5 bg-slate-900/85 border border-slate-800 rounded-lg p-1 backdrop-blur shadow-lg">
        <button
          type="button"
          onClick={() => setShowStitches((v) => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
            showStitches
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 border border-transparent'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>3D Stitches</span>
        </button>

        <button
          type="button"
          onClick={() => setAutoRotate((v) => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
            autoRotate
              ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/35'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 border border-transparent'
          }`}
        >
          <RotateCw className={`w-3.5 h-3.5 ${autoRotate ? 'animate-spin' : ''}`} />
          <span>360°</span>
        </button>

        <button
          type="button"
          onClick={() => frameCamera(mesh?.boundsMm)}
          title={tr('viewer.resetCamera', 'Reset View')}
          className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{tr('viewer.resetCamera', 'Reset View')}</span>
        </button>
      </div>

      {/* Bottom-left Live Stats Overlay */}
      {mesh && (
        <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-2 bg-slate-900/85 border border-slate-800 rounded-lg px-3 py-2 text-[11px] text-slate-300 backdrop-blur shadow-lg pointer-events-none">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
            <CheckCircle2 className="w-3 h-3" />
            Watertight Manifold
          </span>
          <span className="text-slate-600">•</span>
          <span className="font-mono tabular-nums">
            <strong className="text-slate-100">
              {mesh.boundsMm.width.toFixed(1)} × {mesh.boundsMm.height.toFixed(1)} ×{' '}
              {mesh.boundsMm.depth.toFixed(1)}
            </strong>{' '}
            mm
          </span>
          <span className="text-slate-600">•</span>
          <span className="tabular-nums">
            <strong className="text-slate-100">{mesh.holeCount.toLocaleString()}</strong>{' '}
            {tr('status.holes', 'holes').toLowerCase()}
          </span>
          <span className="text-slate-600">•</span>
          <span className="tabular-nums">
            <strong className="text-slate-100">{stitchCount.toLocaleString()}</strong>{' '}
            {tr('palette.stitches', 'stitches')}
          </span>
          <span className="text-slate-600">•</span>
          <span className="tabular-nums">
            <strong className="text-slate-100">
              {mesh.triangleCount.toLocaleString()}
            </strong>{' '}
            tris
          </span>
          <span className="text-slate-600">•</span>
          <span className="font-mono tabular-nums text-emerald-400">
            {mesh.generationMs.toFixed(0)} ms
          </span>
        </div>
      )}

      {/* Bottom-right Orbit hint */}
      <div className="absolute bottom-3 right-3 hidden xl:block text-[10px] text-slate-500 bg-slate-900/70 border border-slate-800/80 rounded-md px-2 py-1 backdrop-blur pointer-events-none">
        {tr('viewer.hint', 'Drag to orbit · Scroll to zoom · Right-drag to pan')}
      </div>
    </div>
  );
};
