import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import type { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { computeCreaseNormalsBuffer } from '../engine/meshNormals';
import { evaluateDraggedDieStatus } from '../engine/mold/moldLayout';
import type {
  GeneratedDieResult,
  GeneratedMoldFrameResult,
  MeshBufferData,
  MoldFrameConfig,
  MoldLayoutSolution,
  MoldPreviewStage,
  PlacedMoldDie,
  Vec2,
} from '../types/dice';

function useMeshBufferGeometry(mesh: MeshBufferData | null): THREE.BufferGeometry | null {
  const geo = useMemo(() => {
    if (!mesh) return null;
    const { positions, normals } =
      mesh.displayPositions && mesh.displayNormals
        ? { positions: mesh.displayPositions, normals: mesh.displayNormals }
        : computeCreaseNormalsBuffer(mesh);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    g.computeBoundingSphere();
    return g;
  }, [mesh]);

  useEffect(() => {
    return () => {
      geo?.dispose();
    };
  }, [geo]);

  return geo;
}

function createRoundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const r = Math.min(radius, hw * 0.95, hd * 0.95);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hd - r);
  shape.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-hw + r, hd);
  shape.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hd + r);
  shape.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);
  shape.closePath();
  return shape;
}

function createHullExtrudeGeometry(hull: Vec2[], height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (hull.length >= 3) {
    shape.moveTo(hull[0][0], hull[0][1]);
    for (let i = 1; i < hull.length; i++) {
      shape.lineTo(hull[i][0], hull[i][1]);
    }
    shape.closePath();
  } else {
    shape.absarc(0, 0, 8, 0, Math.PI * 2, false);
  }
  return new THREE.ExtrudeGeometry(shape, { depth: Math.max(2, height), bevelEnabled: false });
}

function createHullOutlineGeometry(hull: Vec2[]): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (const [x, y] of hull) {
    pts.push(new THREE.Vector3(x, y, 0));
  }
  if (hull.length > 0) {
    pts.push(new THREE.Vector3(hull[0][0], hull[0][1], 0));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

interface PlacedDieMeshProps {
  die: PlacedMoldDie;
  statusOverride?: PlacedMoldDie['status'];
  cachedResult?: GeneratedDieResult;
  resinColor: string;
  resinRoughness: number;
  resinMetalness: number;
  isSelected: boolean;
  interactive: boolean;
  registerGroupRef?: (dieId: string, group: THREE.Group | null) => void;
  onStartDrag: (die: PlacedMoldDie, e: ThreeEvent<PointerEvent>) => void;
  onContextMenuDie?: (dieId: string, clientX: number, clientY: number) => void;
}

const PlacedDieMesh = memo(function PlacedDieMesh({
  die,
  statusOverride,
  cachedResult,
  resinColor,
  resinRoughness,
  resinMetalness,
  isSelected,
  interactive,
  registerGroupRef,
  onStartDrag,
  onContextMenuDie,
}: PlacedDieMeshProps) {
  const groupRef = useRef<THREE.Group | null>(null);
  const realGeo = useMeshBufferGeometry(cachedResult?.masterMesh ?? null);

  const fallbackGeo = useMemo(() => {
    if (realGeo) return null;
    return createHullExtrudeGeometry(die.localHull2D, die.seatedHeightMm);
  }, [realGeo, die.localHull2D, die.seatedHeightMm]);

  useEffect(() => {
    return () => {
      fallbackGeo?.dispose();
    };
  }, [fallbackGeo]);

  const outlineGeo = useMemo(() => createHullOutlineGeometry(die.localHull2D), [die.localHull2D]);
  useEffect(() => {
    return () => {
      outlineGeo.dispose();
    };
  }, [outlineGeo]);

  const seatMatrix = useMemo(() => {
    const m = new THREE.Matrix4();
    m.fromArray(die.seatingMat4);
    return m;
  }, [die.seatingMat4]);

  // Keep imperative GPU group position synced with React props whenever store commits (e.g. Auto-Pack / Undo)
  useEffect(() => {
    if (groupRef.current) {
      groupRef.current.position.set(die.xMm, die.yMm, 0);
    }
  }, [die.xMm, die.yMm]);

  const handleGroupRef = useCallback(
    (node: THREE.Group | null) => {
      groupRef.current = node;
      if (node) {
        node.position.set(die.xMm, die.yMm, 0);
      }
      registerGroupRef?.(die.dieId, node);
    },
    // Intentionally register on dieId/callback identity; position updates flow via useEffect above
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [die.dieId, registerGroupRef],
  );

  const effectiveStatus = statusOverride ?? die.status;
  const statusColor =
    effectiveStatus === 'collision'
      ? '#ef4444'
      : effectiveStatus === 'tight'
        ? '#f59e0b'
        : isSelected
          ? '#38bdf8'
          : '#94a3b8';

  const dieTint =
    effectiveStatus === 'collision'
      ? '#f87171'
      : effectiveStatus === 'tight' && statusOverride !== undefined
        ? '#fbbf24'
        : isSelected
          ? '#60a5fa'
          : resinColor;

  return (
    <group
      ref={handleGroupRef}
      rotation={[0, 0, (die.rotationDeg * Math.PI) / 180]}
    >
      {realGeo ? (
        <group matrixAutoUpdate={false} matrix={seatMatrix}>
          <mesh
            geometry={realGeo}
            castShadow
            receiveShadow
            onClick={interactive ? (e) => e.stopPropagation() : undefined}
            onContextMenu={
              interactive && onContextMenuDie
                ? (e) => {
                    e.stopPropagation();
                    e.nativeEvent.preventDefault();
                    onContextMenuDie(die.dieId, e.nativeEvent.clientX, e.nativeEvent.clientY);
                  }
                : undefined
            }
            onPointerDown={
              interactive
                ? (e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    onStartDrag(die, e);
                  }
                : undefined
            }
          >
            <meshStandardMaterial
              color={dieTint}
              roughness={resinRoughness}
              metalness={resinMetalness}
            />
          </mesh>
        </group>
      ) : fallbackGeo ? (
        <mesh
          geometry={fallbackGeo}
          castShadow
          receiveShadow
          onClick={interactive ? (e) => e.stopPropagation() : undefined}
          onContextMenu={
            interactive && onContextMenuDie
              ? (e) => {
                  e.stopPropagation();
                  e.nativeEvent.preventDefault();
                  onContextMenuDie(die.dieId, e.nativeEvent.clientX, e.nativeEvent.clientY);
                }
              : undefined
          }
          onPointerDown={
            interactive
              ? (e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  onStartDrag(die, e);
                }
              : undefined
          }
        >
          <meshStandardMaterial color={dieTint} roughness={0.45} metalness={0.1} />
        </mesh>
      ) : null}

      {interactive && (isSelected || effectiveStatus !== 'ok') && (
        <lineLoop geometry={outlineGeo} position={[0, 0, 0.12]}>
          <lineBasicMaterial color={statusColor} />
        </lineLoop>
      )}
    </group>
  );
});

interface MoldViewportSceneProps {
  moldResult: GeneratedMoldFrameResult | null;
  layout: MoldLayoutSolution;
  moldConfig: MoldFrameConfig;
  stage: MoldPreviewStage;
  showDice: boolean;
  showSilicone: boolean;
  selectedDieId: string | null;
  trayResults: Partial<Record<string, GeneratedDieResult>>;
  resinColor: string;
  resinRoughness: number;
  resinMetalness: number;
  controlsRef: React.RefObject<ComponentRef<typeof OrbitControls> | null>;
  onSelectDie: (dieId: string | null) => void;
  onMoveDie: (dieId: string, xMm: number, yMm: number, rotationDeg: number, commit: boolean) => void;
  onContextMenuDie?: (dieId: string, clientX: number, clientY: number) => void;
  onContextMenuFrame?: (clientX: number, clientY: number) => void;
  onContextMenuBed?: (clientX: number, clientY: number) => void;
}

export function MoldViewportScene({
  moldResult,
  layout,
  moldConfig,
  stage,
  showDice,
  showSilicone,
  selectedDieId,
  trayResults,
  resinColor,
  resinRoughness,
  resinMetalness,
  controlsRef,
  onSelectDie,
  onMoveDie,
  onContextMenuDie,
  onContextMenuFrame,
  onContextMenuBed,
}: MoldViewportSceneProps) {
  const { camera, gl } = useThree();
  const frameGeo = useMeshBufferGeometry(moldResult?.frameMesh ?? null);

  // Imperative Three.js group refs so dragging moves the die directly on the GPU with ZERO React re-renders!
  const dieGroupRefs = useRef<Map<string, THREE.Group>>(new Map());
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const moldConfigRef = useRef(moldConfig);
  moldConfigRef.current = moldConfig;

  const [liveDragStatus, setLiveDragStatus] = useState<{
    dieId: string;
    status: PlacedMoldDie['status'];
  } | null>(null);

  const dragStateRef = useRef<{
    dieId: string;
    offsetX: number;
    offsetY: number;
    rotationDeg: number;
    lastX: number;
    lastY: number;
    lastStatus: PlacedMoldDie['status'];
    moved: boolean;
    rafId: number | null;
  } | null>(null);
  const suppressTapeClickUntilRef = useRef(0);

  const registerGroupRef = useCallback((dieId: string, group: THREE.Group | null) => {
    if (group) {
      dieGroupRefs.current.set(dieId, group);
    } else {
      dieGroupRefs.current.delete(dieId);
    }
  }, []);

  const isRound =
    layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';

  // Virtual tape sheet geometry at Z = -0.15
  const tapeGeo = useMemo(() => {
    if (isRound) {
      const r = layout.outerDiameterMm * 0.5 + 10;
      const g = new THREE.CylinderGeometry(r, r, 0.25, 64);
      g.rotateX(Math.PI / 2);
      return g;
    }
    const shape = createRoundedRectShape(
      layout.outerWidthMm + 20,
      layout.outerDepthMm + 20,
      layout.cornerRadiusMm + 6,
    );
    return new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false });
  }, [isRound, layout.outerDiameterMm, layout.outerWidthMm, layout.outerDepthMm, layout.cornerRadiusMm]);

  useEffect(() => () => tapeGeo.dispose(), [tapeGeo]);

  // Translucent silicone volumes for Base Pour & Cap Pour previews
  const baseSiliconeHeight = Math.max(
    4,
    Math.min(layout.basePourHeightMm, layout.totalHeightMm - 0.5),
  );
  const capStageCuredHeight = Math.max(
    8,
    Math.min(layout.basePourHeightMm, Math.max(8, layout.totalHeightMm - layout.capThicknessMm)),
  );
  const capStagePourHeight = Math.max(
    2,
    Math.min(layout.capThicknessMm, Math.max(2, layout.totalHeightMm - capStageCuredHeight - 0.3)),
  );

  const baseSiliconeGeo = useMemo(() => {
    const h = stage === 'cap_pour' ? capStageCuredHeight : baseSiliconeHeight;
    if (isRound) {
      const r = Math.max(6, layout.innerDiameterMm * 0.5 - 0.25);
      const g = new THREE.CylinderGeometry(r, r, h, 64);
      g.rotateX(Math.PI / 2);
      g.translate(0, 0, h * 0.5);
      return g;
    }
    const shape = createRoundedRectShape(
      Math.max(10, layout.innerWidthMm - 0.5),
      Math.max(10, layout.innerDepthMm - 0.5),
      Math.max(1, layout.cornerRadiusMm - layout.wallThicknessMm - 0.25),
    );
    return new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  }, [
    isRound,
    stage,
    baseSiliconeHeight,
    capStageCuredHeight,
    layout.innerDiameterMm,
    layout.innerWidthMm,
    layout.innerDepthMm,
    layout.cornerRadiusMm,
    layout.wallThicknessMm,
  ]);

  const capSiliconeGeo = useMemo(() => {
    if (isRound) {
      const r = Math.max(6, layout.innerDiameterMm * 0.5 - 0.25);
      const g = new THREE.CylinderGeometry(r, r, capStagePourHeight, 64);
      g.rotateX(Math.PI / 2);
      g.translate(0, 0, capStagePourHeight * 0.5);
      return g;
    }
    const shape = createRoundedRectShape(
      Math.max(10, layout.innerWidthMm - 0.5),
      Math.max(10, layout.innerDepthMm - 0.5),
      Math.max(1, layout.cornerRadiusMm - layout.wallThicknessMm - 0.25),
    );
    return new THREE.ExtrudeGeometry(shape, { depth: capStagePourHeight, bevelEnabled: false });
  }, [
    isRound,
    capStagePourHeight,
    layout.innerDiameterMm,
    layout.innerWidthMm,
    layout.innerDepthMm,
    layout.cornerRadiusMm,
    layout.wallThicknessMm,
  ]);

  useEffect(() => () => baseSiliconeGeo.dispose(), [baseSiliconeGeo]);
  useEffect(() => () => capSiliconeGeo.dispose(), [capSiliconeGeo]);

  // Global imperative pointer drag on horizontal Y = 0 tape plane (zero store churn while dragging!)
  useEffect(() => {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();

    const projectToCadXY = (clientX: number, clientY: number): [number, number] | null => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(plane, hit)) return null;
      // Three.js (x, y=0, z) maps back to CAD (x, -z) under group rotation [-PI/2, 0, 0]
      return [hit.x, -hit.z];
    };

    const onPointerMove = (ev: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const cad = projectToCadXY(ev.clientX, ev.clientY);
      if (!cad) return;
      const nx = cad[0] - ds.offsetX;
      const ny = cad[1] - ds.offsetY;
      ds.lastX = nx;
      ds.lastY = ny;
      ds.moved = true;

      // Move the dragged die directly on the Three.js scene graph (0 React re-renders!)
      const group = dieGroupRefs.current.get(ds.dieId);
      if (group) {
        group.position.set(nx, ny, 0);
      }

      // Evaluate live clearance at most once per animation frame, re-rendering ONLY if status flips!
      if (ds.rafId === null) {
        ds.rafId = requestAnimationFrame(() => {
          const cur = dragStateRef.current;
          if (!cur) return;
          cur.rafId = null;
          const nextStatus = evaluateDraggedDieStatus(
            cur.dieId,
            cur.lastX,
            cur.lastY,
            cur.rotationDeg,
            layoutRef.current,
            moldConfigRef.current,
          );
          if (nextStatus !== cur.lastStatus) {
            cur.lastStatus = nextStatus;
            setLiveDragStatus({ dieId: cur.dieId, status: nextStatus });
          }
        });
      }
    };

    const finishDrag = () => {
      const ds = dragStateRef.current;
      if (!ds) return;
      if (ds.rafId !== null) {
        cancelAnimationFrame(ds.rafId);
      }
      dragStateRef.current = null;
      setLiveDragStatus(null);
      if (controlsRef.current) {
        controlsRef.current.enabled = true;
      }
      if (ds.moved) {
        suppressTapeClickUntilRef.current = performance.now() + 250;
        onMoveDie(ds.dieId, ds.lastX, ds.lastY, ds.rotationDeg, true);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      if (dragStateRef.current) {
        if (dragStateRef.current.rafId !== null) {
          cancelAnimationFrame(dragStateRef.current.rafId);
        }
        if (controlsRef.current) {
          controlsRef.current.enabled = true;
        }
        dragStateRef.current = null;
      }
    };
  }, [camera, gl, controlsRef, onMoveDie]);

  const handleStartDrag = useCallback(
    (die: PlacedMoldDie, e: ThreeEvent<PointerEvent>) => {
      if (e.button !== 0 || stageRef.current !== 'base_pour') return;
      onSelectDie(die.dieId);
      const hitX = e.point.x;
      const hitY = -e.point.z;
      dragStateRef.current = {
        dieId: die.dieId,
        offsetX: hitX - die.xMm,
        offsetY: hitY - die.yMm,
        rotationDeg: die.rotationDeg,
        lastX: die.xMm,
        lastY: die.yMm,
        lastStatus: die.status,
        moved: false,
        rafId: null,
      };
      if (controlsRef.current) {
        controlsRef.current.enabled = false;
      }
    },
    [onSelectDie, controlsRef],
  );

  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      {/* Virtual Transfer Tape Sheet (Stage 1: Base Pour) */}
      {stage === 'base_pour' && (
        <mesh
          geometry={tapeGeo}
          position={[0, 0, -0.2]}
          receiveShadow
          onClick={() => {
            if (performance.now() < suppressTapeClickUntilRef.current) return;
            onSelectDie(null);
          }}
          onContextMenu={
            onContextMenuBed
              ? (e) => {
                  e.stopPropagation();
                  e.nativeEvent.preventDefault();
                  onContextMenuBed(e.nativeEvent.clientX, e.nativeEvent.clientY);
                }
              : undefined
          }
        >
          <meshPhysicalMaterial
            color="#e2e8f0"
            transparent
            opacity={0.28}
            roughness={0.18}
            metalness={0.05}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Watertight Mold Frame Housing (crimson-coral matte filament finish) */}
      {frameGeo && (
        <group
          position={stage === 'cap_pour' ? [0, 0, layout.totalHeightMm] : [0, 0, 0]}
          rotation={stage === 'cap_pour' ? [Math.PI, 0, 0] : [0, 0, 0]}
        >
          <mesh
            geometry={frameGeo}
            castShadow
            receiveShadow
            onContextMenu={
              onContextMenuFrame
                ? (e) => {
                    e.stopPropagation();
                    e.nativeEvent.preventDefault();
                    onContextMenuFrame(e.nativeEvent.clientX, e.nativeEvent.clientY);
                  }
                : undefined
            }
          >
            <meshStandardMaterial
              color="#dc2626"
              roughness={0.38}
              metalness={0.08}
            />
          </mesh>
        </group>
      )}

      {/* Stage 1: Base Pour — Dice seated face-down on virtual tape bed + translucent base silicone */}
      {stage === 'base_pour' && showDice && (
        <group>
          {layout.placedDice.map((die) => (
            <PlacedDieMesh
              key={die.dieId}
              die={die}
              statusOverride={
                liveDragStatus && liveDragStatus.dieId === die.dieId
                  ? liveDragStatus.status
                  : undefined
              }
              cachedResult={trayResults[die.dieId]}
              resinColor={resinColor}
              resinRoughness={resinRoughness}
              resinMetalness={resinMetalness}
              isSelected={selectedDieId === die.dieId}
              interactive
              registerGroupRef={registerGroupRef}
              onStartDrag={handleStartDrag}
              onContextMenuDie={onContextMenuDie}
            />
          ))}
        </group>
      )}

      {stage === 'base_pour' && showSilicone && (
        <mesh geometry={baseSiliconeGeo} position={[0, 0, 0.05]}>
          <meshPhysicalMaterial
            color="#38bdf8"
            transparent
            opacity={0.22}
            roughness={0.12}
            metalness={0.02}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Stage 2: Flip & Push-Through Cap Pour — Cured silicone base pushed down, tape faces exposed UP + liquid cap pour */}
      {stage === 'cap_pour' && (
        <group>
          {showDice && (
            <group position={[0, 0, capStageCuredHeight]} rotation={[Math.PI, 0, 0]}>
              {layout.placedDice.map((die) => (
                <PlacedDieMesh
                  key={die.dieId}
                  die={die}
                  cachedResult={trayResults[die.dieId]}
                  resinColor={resinColor}
                  resinRoughness={resinRoughness}
                  resinMetalness={resinMetalness}
                  isSelected={false}
                  interactive={false}
                  onStartDrag={handleStartDrag}
                />
              ))}
            </group>
          )}

          {showSilicone && (
            <>
              <mesh geometry={baseSiliconeGeo} position={[0, 0, 0.05]}>
                <meshPhysicalMaterial
                  color="#0ea5e9"
                  transparent
                  opacity={0.32}
                  roughness={0.2}
                  metalness={0.04}
                  depthWrite={false}
                />
              </mesh>
              <mesh geometry={capSiliconeGeo} position={[0, 0, capStageCuredHeight + 0.15]}>
                <meshPhysicalMaterial
                  color="#10b981"
                  transparent
                  opacity={0.28}
                  roughness={0.12}
                  metalness={0.04}
                  depthWrite={false}
                />
              </mesh>
            </>
          )}
        </group>
      )}
    </group>
  );
}
