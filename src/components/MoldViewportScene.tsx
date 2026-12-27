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
import { evaluateDraggedDiceStatuses } from '../engine/mold/moldLayout';
import type {
  GeneratedDieResult,
  GeneratedMoldFrameResult,
  MeshBufferData,
  MoldDiePlacementOverride,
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
  selectedDieIds: string[];
  multiSelectMode: boolean;
  boxSelectMode: boolean;
  trayResults: Partial<Record<string, GeneratedDieResult>>;
  resinColor: string;
  resinRoughness: number;
  resinMetalness: number;
  controlsRef: React.RefObject<ComponentRef<typeof OrbitControls> | null>;
  onSelectDice: (dieIds: string[]) => void;
  onMoveDice: (updates: Record<string, MoldDiePlacementOverride>, commit: boolean) => void;
  onMarqueeRectChange?: (
    rect: { left: number; top: number; width: number; height: number } | null,
  ) => void;
  onExitBoxSelectMode?: () => void;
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
  selectedDieIds,
  multiSelectMode,
  boxSelectMode,
  trayResults,
  resinColor,
  resinRoughness,
  resinMetalness,
  controlsRef,
  onSelectDice,
  onMoveDice,
  onMarqueeRectChange,
  onExitBoxSelectMode,
  onContextMenuDie,
  onContextMenuFrame,
  onContextMenuBed,
}: MoldViewportSceneProps) {
  const { camera, gl } = useThree();
  const frameGeo = useMeshBufferGeometry(moldResult?.frameMesh ?? null);

  // Imperative Three.js group refs so dragging moves 1 or N dice directly on the GPU with ZERO React re-renders!
  const dieGroupRefs = useRef<Map<string, THREE.Group>>(new Map());
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const moldConfigRef = useRef(moldConfig);
  moldConfigRef.current = moldConfig;
  const selectedDieIdsRef = useRef(selectedDieIds);
  selectedDieIdsRef.current = selectedDieIds;
  const multiSelectModeRef = useRef(multiSelectMode);
  multiSelectModeRef.current = multiSelectMode;
  const boxSelectModeRef = useRef(boxSelectMode);
  boxSelectModeRef.current = boxSelectMode;

  const selectedSet = useMemo(() => new Set(selectedDieIds), [selectedDieIds]);

  const [liveDragStatuses, setLiveDragStatuses] = useState<Record<
    string,
    PlacedMoldDie['status']
  > | null>(null);

  const dragStateRef = useRef<{
    anchorHitX: number;
    anchorHitY: number;
    collapseToSingleOnClick: string | null;
    items: Array<{
      dieId: string;
      startX: number;
      startY: number;
      rotationDeg: number;
      lastX: number;
      lastY: number;
    }>;
    lastStatuses: Record<string, PlacedMoldDie['status']>;
    moved: boolean;
    rafId: number | null;
  } | null>(null);

  const marqueeRef = useRef<{
    startClientX: number;
    startClientY: number;
    lastClientX: number;
    lastClientY: number;
    additive: boolean;
    fromBoxSelectMode: boolean;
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

  // Global imperative pointer drag (single or multi-die group) + screen-space marquee box selection
  useEffect(() => {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const projVec = new THREE.Vector3();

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

    const statusesEqual = (
      a: Record<string, PlacedMoldDie['status']>,
      b: Record<string, PlacedMoldDie['status']>,
    ): boolean => {
      const keysA = Object.keys(a);
      const keysB = Object.keys(b);
      if (keysA.length !== keysB.length) return false;
      for (const k of keysA) {
        if (a[k] !== b[k]) return false;
      }
      return true;
    };

    const updateMarqueeVisual = (
      startX: number,
      startY: number,
      curX: number,
      curY: number,
    ) => {
      if (!onMarqueeRectChange) return;
      const rect = gl.domElement.getBoundingClientRect();
      const x0 = Math.max(0, Math.min(startX, curX) - rect.left);
      const y0 = Math.max(0, Math.min(startY, curY) - rect.top);
      const x1 = Math.min(rect.width, Math.max(startX, curX) - rect.left);
      const y1 = Math.min(rect.height, Math.max(startY, curY) - rect.top);
      onMarqueeRectChange({
        left: x0,
        top: y0,
        width: Math.max(0, x1 - x0),
        height: Math.max(0, y1 - y0),
      });
    };

    const onCanvasPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0 || stageRef.current !== 'base_pour') return;
      if (!boxSelectModeRef.current) return;
      marqueeRef.current = {
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        lastClientX: ev.clientX,
        lastClientY: ev.clientY,
        additive: ev.shiftKey || ev.ctrlKey || ev.metaKey,
        fromBoxSelectMode: true,
      };
      if (controlsRef.current) {
        controlsRef.current.enabled = false;
      }
      updateMarqueeVisual(ev.clientX, ev.clientY, ev.clientX, ev.clientY);
    };

    const onPointerMove = (ev: PointerEvent) => {
      const mq = marqueeRef.current;
      if (mq) {
        mq.lastClientX = ev.clientX;
        mq.lastClientY = ev.clientY;
        updateMarqueeVisual(mq.startClientX, mq.startClientY, ev.clientX, ev.clientY);
        return;
      }

      const ds = dragStateRef.current;
      if (!ds) return;
      const cad = projectToCadXY(ev.clientX, ev.clientY);
      if (!cad) return;
      const dx = cad[0] - ds.anchorHitX;
      const dy = cad[1] - ds.anchorHitY;
      if (!ds.moved && Math.hypot(dx, dy) > 0.25) {
        ds.moved = true;
      }

      // Move every selected die directly on the Three.js scene graph (0 React re-renders!)
      for (const item of ds.items) {
        item.lastX = item.startX + dx;
        item.lastY = item.startY + dy;
        const group = dieGroupRefs.current.get(item.dieId);
        if (group) {
          group.position.set(item.lastX, item.lastY, 0);
        }
      }

      // Evaluate live group clearance at most once per animation frame, re-rendering ONLY if any status flips!
      if (ds.rafId === null) {
        ds.rafId = requestAnimationFrame(() => {
          const cur = dragStateRef.current;
          if (!cur) return;
          cur.rafId = null;
          const nextStatuses = evaluateDraggedDiceStatuses(
            cur.items.map((it) => ({
              dieId: it.dieId,
              xMm: it.lastX,
              yMm: it.lastY,
              rotationDeg: it.rotationDeg,
            })),
            layoutRef.current,
            moldConfigRef.current,
          );
          if (!statusesEqual(nextStatuses, cur.lastStatuses)) {
            cur.lastStatuses = nextStatuses;
            setLiveDragStatuses(nextStatuses);
          }
        });
      }
    };

    const finishInteraction = () => {
      const mq = marqueeRef.current;
      if (mq) {
        marqueeRef.current = null;
        onMarqueeRectChange?.(null);
        if (controlsRef.current) {
          controlsRef.current.enabled = true;
        }
        const dragDist = Math.hypot(
          mq.lastClientX - mq.startClientX,
          mq.lastClientY - mq.startClientY,
        );
        if (dragDist >= 5) {
          const rect = gl.domElement.getBoundingClientRect();
          const minX = Math.min(mq.startClientX, mq.lastClientX);
          const maxX = Math.max(mq.startClientX, mq.lastClientX);
          const minY = Math.min(mq.startClientY, mq.lastClientY);
          const maxY = Math.max(mq.startClientY, mq.lastClientY);

          const hits: string[] = [];
          for (const d of layoutRef.current.placedDice) {
            const samplePts: Array<[number, number, number]> = [
              [d.xMm, d.seatedHeightMm * 0.45, -d.yMm],
              ...d.worldHull2D.map(([vx, vy]) => [vx, 0, -vy] as [number, number, number]),
            ];
            let inside = false;
            for (const [wx, wy, wz] of samplePts) {
              projVec.set(wx, wy, wz).project(camera);
              if (projVec.z > 1) continue;
              const sx = rect.left + (projVec.x * 0.5 + 0.5) * rect.width;
              const sy = rect.top + (-projVec.y * 0.5 + 0.5) * rect.height;
              if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
                inside = true;
                break;
              }
            }
            if (inside) hits.push(d.dieId);
          }

          suppressTapeClickUntilRef.current = performance.now() + 250;
          if (mq.additive) {
            const merged = [...selectedDieIdsRef.current];
            for (const id of hits) {
              if (!merged.includes(id)) merged.push(id);
            }
            onSelectDice(merged);
          } else {
            onSelectDice(hits);
          }
          if (mq.fromBoxSelectMode) {
            onExitBoxSelectMode?.();
          }
        } else if (mq.fromBoxSelectMode) {
          onExitBoxSelectMode?.();
        }
        return;
      }

      const ds = dragStateRef.current;
      if (!ds) return;
      if (ds.rafId !== null) {
        cancelAnimationFrame(ds.rafId);
      }
      dragStateRef.current = null;
      setLiveDragStatuses(null);
      if (controlsRef.current) {
        controlsRef.current.enabled = true;
      }
      if (ds.moved) {
        suppressTapeClickUntilRef.current = performance.now() + 250;
        const updates: Record<string, MoldDiePlacementOverride> = {};
        for (const it of ds.items) {
          updates[it.dieId] = {
            xMm: it.lastX,
            yMm: it.lastY,
            rotationDeg: it.rotationDeg,
          };
        }
        onMoveDice(updates, true);
      } else if (ds.collapseToSingleOnClick) {
        suppressTapeClickUntilRef.current = performance.now() + 250;
        onSelectDice([ds.collapseToSingleOnClick]);
      }
    };

    const domEl = gl.domElement;
    domEl.addEventListener('pointerdown', onCanvasPointerDown, true);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishInteraction);
    window.addEventListener('pointercancel', finishInteraction);
    return () => {
      domEl.removeEventListener('pointerdown', onCanvasPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishInteraction);
      window.removeEventListener('pointercancel', finishInteraction);
      if (dragStateRef.current) {
        if (dragStateRef.current.rafId !== null) {
          cancelAnimationFrame(dragStateRef.current.rafId);
        }
        if (controlsRef.current) {
          controlsRef.current.enabled = true;
        }
        dragStateRef.current = null;
      }
      if (marqueeRef.current) {
        marqueeRef.current = null;
        onMarqueeRectChange?.(null);
        if (controlsRef.current) {
          controlsRef.current.enabled = true;
        }
      }
    };
  }, [camera, gl, controlsRef, onMoveDice, onSelectDice, onMarqueeRectChange, onExitBoxSelectMode]);

  const handleStartDrag = useCallback(
    (die: PlacedMoldDie, e: ThreeEvent<PointerEvent>) => {
      if (e.button !== 0 || stageRef.current !== 'base_pour' || boxSelectModeRef.current) return;
      const curSelected = selectedDieIdsRef.current;
      const isToggleMod =
        e.nativeEvent.ctrlKey ||
        e.nativeEvent.metaKey ||
        e.nativeEvent.shiftKey ||
        multiSelectModeRef.current;

      let dragIds: string[];
      let collapseToSingleOnClick: string | null = null;

      if (isToggleMod) {
        if (curSelected.includes(die.dieId)) {
          const next = curSelected.filter((id) => id !== die.dieId);
          suppressTapeClickUntilRef.current = performance.now() + 250;
          onSelectDice(next);
          return;
        }
        dragIds = [...curSelected, die.dieId];
        onSelectDice(dragIds);
      } else if (curSelected.includes(die.dieId)) {
        dragIds = [...curSelected];
        if (curSelected.length > 1) {
          collapseToSingleOnClick = die.dieId;
        }
      } else {
        dragIds = [die.dieId];
        onSelectDice(dragIds);
      }

      const placedById = new Map<string, PlacedMoldDie>();
      for (const p of layoutRef.current.placedDice) placedById.set(p.dieId, p);
      const items: Array<{
        dieId: string;
        startX: number;
        startY: number;
        rotationDeg: number;
        lastX: number;
        lastY: number;
      }> = [];
      const initialStatuses: Record<string, PlacedMoldDie['status']> = {};
      for (const id of dragIds) {
        const p = placedById.get(id);
        if (!p) continue;
        items.push({
          dieId: p.dieId,
          startX: p.xMm,
          startY: p.yMm,
          rotationDeg: p.rotationDeg,
          lastX: p.xMm,
          lastY: p.yMm,
        });
        initialStatuses[p.dieId] = p.status;
      }
      if (items.length === 0) return;

      dragStateRef.current = {
        anchorHitX: e.point.x,
        anchorHitY: -e.point.z,
        collapseToSingleOnClick,
        items,
        lastStatuses: initialStatuses,
        moved: false,
        rafId: null,
      };
      if (controlsRef.current) {
        controlsRef.current.enabled = false;
      }
    },
    [onSelectDice, controlsRef],
  );

  const handleTapePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (e.button !== 0 || stageRef.current !== 'base_pour') return;
      if (boxSelectModeRef.current || !e.nativeEvent.shiftKey) return;
      e.stopPropagation();
      marqueeRef.current = {
        startClientX: e.nativeEvent.clientX,
        startClientY: e.nativeEvent.clientY,
        lastClientX: e.nativeEvent.clientX,
        lastClientY: e.nativeEvent.clientY,
        additive: true,
        fromBoxSelectMode: false,
      };
      if (controlsRef.current) {
        controlsRef.current.enabled = false;
      }
      if (onMarqueeRectChange) {
        const rect = gl.domElement.getBoundingClientRect();
        onMarqueeRectChange({
          left: Math.max(0, e.nativeEvent.clientX - rect.left),
          top: Math.max(0, e.nativeEvent.clientY - rect.top),
          width: 0,
          height: 0,
        });
      }
    },
    [controlsRef, gl, onMarqueeRectChange],
  );

  return (
    <group rotation={[-Math.PI / 2, 0, 0]}>
      {/* Virtual Transfer Tape Sheet (Stage 1: Base Pour) */}
      {stage === 'base_pour' && (
        <mesh
          geometry={tapeGeo}
          position={[0, 0, -0.2]}
          receiveShadow
          onPointerDown={handleTapePointerDown}
          onClick={() => {
            if (performance.now() < suppressTapeClickUntilRef.current) return;
            onSelectDice([]);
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
              statusOverride={liveDragStatuses ? liveDragStatuses[die.dieId] : undefined}
              cachedResult={trayResults[die.dieId]}
              resinColor={resinColor}
              resinRoughness={resinRoughness}
              resinMetalness={resinMetalness}
              isSelected={selectedSet.has(die.dieId)}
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
