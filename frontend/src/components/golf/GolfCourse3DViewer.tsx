"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  Compass,
  Eye,
  Flag,
  Layers,
  Maximize2,
  Minimize2,
  RotateCw,
  Sparkles,
  Wind,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";

export interface Sample3DHoleSpec {
  id: string;
  courseName: string;
  location: string;
  holeNumber: number;
  holeName: string;
  par: number;
  strokeIndex: number;
  elevationFt: string;
  windNote: string;
  architectNote: string;
  tees: {
    championship: number;
    member: number;
    forward: number;
  };
  theme: "sandhills" | "coastal_links" | "ocean_island";
  skyColor: number;
  fogColor: number;
  waterLevel: number | null;
  fairwayPoints: Array<[number, number, number]>; // [x, z, width]
  bunkers: Array<[number, number, number, number]>; // [x, z, rx, rz]
  greenPos: [number, number, number]; // [x, z, radius]
  teePositions: {
    championship: [number, number];
    member: [number, number];
    forward: [number, number];
  };
  shotTargets: Array<[number, number, number]>; // [x, z, apexHeight]
}

export const SAMPLE_3D_HOLES: Sample3DHoleSpec[] = [
  {
    id: "pinehurst-2-h5",
    courseName: "Pinehurst No. 2",
    location: "Pinehurst, NC",
    holeNumber: 5,
    holeName: "The Sandhills Dogleg",
    par: 5,
    strokeIndex: 3,
    elevationFt: "+18 ft uphill approach",
    windNote: "Prevailing SW · 7 mph",
    architectNote:
      "Classic Donald Ross sandhills par 5 sweeping left past native wiregrass waste bunkers to an elevated crowned turtleback green.",
    tees: { championship: 576, member: 538, forward: 472 },
    theme: "sandhills",
    skyColor: 0x0b1628,
    fogColor: 0x102238,
    waterLevel: null,
    fairwayPoints: [
      [0, 22, 4.5],
      [-2, 12, 5.4],
      [-5, 2, 5.8],
      [-4, -9, 5.2],
      [-1, -19, 4.6],
    ],
    bunkers: [
      [-9.5, 4, 3.2, 5.5],
      [6.5, -2, 2.8, 4.2],
      [-7.2, -16.5, 2.6, 2.8],
      [4.8, -20.5, 2.5, 3.0],
    ],
    greenPos: [-0.5, -22, 4.6],
    teePositions: {
      championship: [1, 26],
      member: [0.6, 22],
      forward: [-0.2, 17],
    },
    shotTargets: [
      [-4.2, 3.5, 9.5],
      [-2.2, -11.5, 7.2],
      [-0.5, -22, 6.0],
    ],
  },
  {
    id: "pacific-dunes-h13",
    courseName: "Pacific Dunes",
    location: "Bandon, OR",
    holeNumber: 13,
    holeName: "Cliffside Links",
    par: 4,
    strokeIndex: 1,
    elevationFt: "+24 ft coastal ridge",
    windNote: "Pacific NW · 16 mph crosswind",
    architectNote:
      "Dramatic oceanfront par 4 clinging to rugged coastal bluffs on the left with deep riveted pot bunkers guarding the right landing zone.",
    tees: { championship: 444, member: 408, forward: 356 },
    theme: "coastal_links",
    skyColor: 0x0d1b2c,
    fogColor: 0x152c3e,
    waterLevel: -2.2,
    fairwayPoints: [
      [4, 21, 4.4],
      [2.5, 10, 5.2],
      [1.5, -1, 5.0],
      [2.8, -12, 4.8],
      [3.5, -20, 4.4],
    ],
    bunkers: [
      [9.2, 6, 2.5, 3.8],
      [8.5, -5, 2.2, 3.2],
      [-3.5, -16, 2.0, 2.5],
      [9.0, -19, 2.4, 2.8],
    ],
    greenPos: [3.2, -21.5, 4.3],
    teePositions: {
      championship: [4.5, 25],
      member: [4.0, 21],
      forward: [3.2, 16],
    },
    shotTargets: [
      [2.0, 1.0, 8.8],
      [3.2, -21.5, 7.8],
    ],
  },
  {
    id: "kiawah-ocean-h17",
    courseName: "Kiawah Ocean Course",
    location: "Kiawah Island, SC",
    holeNumber: 17,
    holeName: "Atlantic Island Carry",
    par: 3,
    strokeIndex: 7,
    elevationFt: "Sea level · exposed lagoon",
    windNote: "Atlantic E · 14 mph",
    architectNote:
      "Iconic Pete Dye forced carry over shimmering coastal lagoon water to an angled peninsula green protected by deep white sand bunkers.",
    tees: { championship: 221, member: 192, forward: 158 },
    theme: "ocean_island",
    skyColor: 0x0b1a2a,
    fogColor: 0x122b3a,
    waterLevel: -0.75,
    fairwayPoints: [
      [-6, 18, 4.0],
      [-5, 13, 3.6],
      [2, -12, 4.2],
      [3, -18, 4.8],
    ],
    bunkers: [
      [-3.2, -16.5, 2.6, 3.2],
      [8.8, -19.5, 2.5, 3.0],
      [3.0, -23.5, 3.2, 2.0],
    ],
    greenPos: [3.0, -17.0, 4.8],
    teePositions: {
      championship: [-7.5, 20],
      member: [-6.0, 16.5],
      forward: [-4.2, 12.5],
    },
    shotTargets: [[3.0, -17.0, 10.2]],
  },
];

type CameraPreset = "aerial" | "tee" | "green";
type TeeChoice = "championship" | "member" | "forward";

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const c1 = vx * wx + vz * wz;
  if (c1 <= 0) return Math.hypot(px - ax, pz - az);
  const c2 = vx * vx + vz * vz;
  if (c2 <= c1) return Math.hypot(px - bx, pz - bz);
  const t = c1 / c2;
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

function getTerrainHeight(x: number, z: number, hole: Sample3DHoleSpec): number {
  const gentleUndulation =
    Math.sin(x * 0.14) * Math.cos(z * 0.11) * 0.65 +
    Math.sin((x + z) * 0.08) * 0.4;

  if (hole.theme === "coastal_links") {
    // Ocean cliff drop-off on the left (x < -5)
    if (x < -5.5) {
      const cliffDrop = Math.min(4.2, (-5.5 - x) * 0.52);
      return gentleUndulation - cliffDrop;
    }
    const duneRidge = x > 10 ? (x - 10) * 0.18 : 0;
    const greenDist = Math.hypot(x - hole.greenPos[0], z - hole.greenPos[1]);
    const greenCrown =
      greenDist < hole.greenPos[2] + 2
        ? Math.max(0, 1 - greenDist / (hole.greenPos[2] + 2)) * 1.1
        : 0;
    return gentleUndulation + duneRidge + greenCrown + (z < 0 ? -z * 0.035 : 0);
  }

  if (hole.theme === "ocean_island") {
    const teeDist = Math.hypot(x + 6, z - 16.5);
    const greenDist = Math.hypot(x - hole.greenPos[0], z - hole.greenPos[1]);
    const teeIsland = Math.max(0, 1 - teeDist / 11.5);
    const greenIsland = Math.max(0, 1 - greenDist / 13.5);
    const islandMask = Math.max(teeIsland, greenIsland);
    if (islandMask <= 0.12) {
      return -2.2 + gentleUndulation * 0.2;
    }
    const crown = greenDist < hole.greenPos[2] ? 0.55 : 0;
    return -1.8 + islandMask * 2.9 + crown + gentleUndulation * 0.25;
  }

  // Sandhills (Pinehurst No. 2) — gentle uphill with crowned turtleback green
  const greenDist = Math.hypot(x - hole.greenPos[0], z - hole.greenPos[1]);
  const turtleback =
    greenDist < hole.greenPos[2] + 2.5
      ? Math.pow(Math.max(0, 1 - greenDist / (hole.greenPos[2] + 2.5)), 1.4) * 1.65
      : 0;
  const uphill = (25 - z) * 0.032;
  const outerBerm = Math.max(0, Math.abs(x) - 14) * 0.14;
  return gentleUndulation * 0.7 + uphill + turtleback + outerBerm;
}

export function GolfCourse3DViewer({
  initialHoleId,
  compact = false,
}: {
  initialHoleId?: string;
  compact?: boolean;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedHoleId, setSelectedHoleId] = useState(
    initialHoleId || SAMPLE_3D_HOLES[0].id,
  );
  const [teeChoice, setTeeChoice] = useState<TeeChoice>("championship");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("aerial");
  const [showShotArc, setShowShotArc] = useState(true);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const hole =
    SAMPLE_3D_HOLES.find((h) => h.id === selectedHoleId) || SAMPLE_3D_HOLES[0];

  // Mutable camera rig refs for drag/wheel/preset transitions
  const rigRef = useRef({
    theta: 0.42,
    phi: 0.92,
    radius: 42,
    targetX: 0,
    targetY: 0.5,
    targetZ: -2,
    goalTheta: 0.42,
    goalPhi: 0.92,
    goalRadius: 42,
    goalTargetX: 0,
    goalTargetY: 0.5,
    goalTargetZ: -2,
    dragging: false,
    lastX: 0,
    lastY: 0,
    autoOrbit: true,
  });

  useEffect(() => {
    rigRef.current.autoOrbit = autoOrbit;
  }, [autoOrbit]);

  // Apply camera presets smoothly
  useEffect(() => {
    const rig = rigRef.current;
    if (cameraPreset === "aerial") {
      rig.goalTheta = 0.48;
      rig.goalPhi = 0.88;
      rig.goalRadius = 43;
      rig.goalTargetX = 0;
      rig.goalTargetY = 0.5;
      rig.goalTargetZ = -1;
    } else if (cameraPreset === "tee") {
      const tee = hole.teePositions[teeChoice];
      rig.goalTheta = 0.08;
      rig.goalPhi = 1.24;
      rig.goalRadius = 22;
      rig.goalTargetX = tee[0] * 0.4;
      rig.goalTargetY = 1.2;
      rig.goalTargetZ = tee[1] - 12;
      setAutoOrbit(false);
    } else if (cameraPreset === "green") {
      rig.goalTheta = -0.55;
      rig.goalPhi = 1.05;
      rig.goalRadius = 19;
      rig.goalTargetX = hole.greenPos[0];
      rig.goalTargetY = 1.4;
      rig.goalTargetZ = hole.greenPos[1];
      setAutoOrbit(false);
    }
  }, [cameraPreset, hole, teeChoice]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError(
        "WebGL 3D context is unavailable in this browser environment. Displaying architectural hole telemetry instead.",
      );
      return;
    }

    setWebglError(null);
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 460;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(hole.skyColor);
    scene.fog = new THREE.FogExp2(hole.fogColor, 0.011);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 220);

    // Lighting — warm golden-hour sunlight + deep forest sky fill
    const hemiLight = new THREE.HemisphereLight(0xf6eedf, 0x10281c, 0.78);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.45);
    sunLight.position.set(28, 38, 22);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 110;
    sunLight.shadow.camera.left = -35;
    sunLight.shadow.camera.right = 35;
    sunLight.shadow.camera.top = 35;
    sunLight.shadow.camera.bottom = -35;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x7aa4c9, 0.35);
    rimLight.position.set(-25, 16, -24);
    scene.add(rimLight);

    // 1. Procedural 3D Terrain Mesh with Vertex Colors
    const segs = 112;
    const terrainGeo = new THREE.PlaneGeometry(58, 66, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position;
    const colors: number[] = [];

    const cDeepRough = new THREE.Color(
      hole.theme === "sandhills"
        ? 0x1b3a27
        : hole.theme === "coastal_links"
          ? 0x203c2a
          : 0x1c4230,
    );
    const cFairwayLight = new THREE.Color(0x3f7b4b);
    const cFairwayDark = new THREE.Color(0x326a3f);
    const cGreen = new THREE.Color(0x529b59);
    const cCollar = new THREE.Color(0x3d8247);
    const cSand = new THREE.Color(
      hole.theme === "sandhills" ? 0xe5d5b3 : 0xefe6cf,
    );
    const cCliff = new THREE.Color(0x5d574b);

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      let y = getTerrainHeight(x, z, hole);

      // Check bunker depression
      let inBunker = false;
      for (const [bx, bz, rx, rz] of hole.bunkers) {
        const d = Math.hypot((x - bx) / rx, (z - bz) / rz);
        if (d < 1.0) {
          inBunker = true;
          y -= (1 - d * d) * 0.52;
        }
      }

      posAttr.setY(i, y);

      // Determine surface color
      const greenDist = Math.hypot(x - hole.greenPos[0], z - hole.greenPos[1]);
      let inFairway = false;
      for (let s = 0; s < hole.fairwayPoints.length - 1; s++) {
        const p1 = hole.fairwayPoints[s];
        const p2 = hole.fairwayPoints[s + 1];
        const avgWidth = (p1[2] + p2[2]) * 0.5;
        if (distToSegment(x, z, p1[0], p1[1], p2[0], p2[1]) < avgWidth) {
          inFairway = true;
          break;
        }
      }

      const color = new THREE.Color();
      if (inBunker) {
        color.copy(cSand);
      } else if (greenDist < hole.greenPos[2]) {
        color.copy(cGreen);
      } else if (greenDist < hole.greenPos[2] + 1.15) {
        color.copy(cCollar);
      } else if (inFairway && (hole.waterLevel === null || y > hole.waterLevel + 0.25)) {
        // Subtle mowed fairway stripes
        const stripe = Math.floor((z + 40) / 2.4) % 2 === 0;
        color.copy(stripe ? cFairwayLight : cFairwayDark);
      } else if (hole.theme === "coastal_links" && x < -6.8) {
        color.copy(cCliff);
      } else {
        const noiseTint = (Math.sin(x * 0.7) * Math.cos(z * 0.7)) * 0.04;
        color.copy(cDeepRough).offsetHSL(0, 0, noiseTint);
      }

      colors.push(color.r, color.g, color.b);
    }

    terrainGeo.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(colors, 3),
    );
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.03,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    // 2. Water Plane (Coastal Links / Ocean Island)
    let waterMesh: THREE.Mesh | null = null;
    if (hole.waterLevel !== null) {
      const waterGeo = new THREE.PlaneGeometry(76, 82, 24, 24);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({
        color: hole.theme === "coastal_links" ? 0x163d54 : 0x1a566b,
        roughness: 0.22,
        metalness: 0.35,
        transparent: true,
        opacity: 0.9,
      });
      waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.y = hole.waterLevel;
      scene.add(waterMesh);
    }

    // 3. Tee Boxes & Colored Markers
    const teePalette: Record<TeeChoice, number> = {
      championship: 0x0b1628,
      member: 0xfdfcf9,
      forward: 0xb89652,
    };
    (Object.keys(hole.teePositions) as TeeChoice[]).forEach((tKey) => {
      const [tx, tz] = hole.teePositions[tKey];
      const ty = getTerrainHeight(tx, tz, hole);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.16, 1.5),
        new THREE.MeshStandardMaterial({
          color: tKey === teeChoice ? 0x56a35e : 0x3b7245,
          roughness: 0.85,
        }),
      );
      pad.position.set(tx, ty + 0.08, tz);
      pad.receiveShadow = true;
      scene.add(pad);

      // Left & right markers
      const markerMat = new THREE.MeshStandardMaterial({
        color: teePalette[tKey],
        metalness: 0.25,
        roughness: 0.35,
      });
      [-0.85, 0.85].forEach((dx) => {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 12, 12),
          markerMat,
        );
        m.position.set(tx + dx, ty + 0.26, tz);
        m.castShadow = true;
        scene.add(m);
      });
    });

    // 4. Flagstick & Animated Gold Pennant on Green
    const [gx, gz] = hole.greenPos;
    const gy = getTerrainHeight(gx, gz, hole);

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16),
      new THREE.MeshBasicMaterial({ color: 0xfdfcf9 }),
    );
    cup.position.set(gx, gy + 0.03, gz);
    scene.add(cup);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 3.6, 8),
      new THREE.MeshStandardMaterial({ color: 0xfdfcf9, metalness: 0.3 }),
    );
    pole.position.set(gx, gy + 1.8, gz);
    pole.castShadow = true;
    scene.add(pole);

    const flagGeo = new THREE.PlaneGeometry(1.35, 0.78, 8, 2);
    flagGeo.translate(0.68, 0, 0);
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0xd4af63,
      emissive: 0x3d2c0b,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    const flagMesh = new THREE.Mesh(flagGeo, flagMat);
    flagMesh.position.set(gx, gy + 3.15, gz);
    scene.add(flagMesh);

    // 5. Stylized Perimeter Pines / Coastal Trees (deterministic placement)
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x4b3828,
      roughness: 0.95,
    });
    const foliageMat1 = new THREE.MeshStandardMaterial({
      color: 0x143322,
      roughness: 0.88,
    });
    const foliageMat2 = new THREE.MeshStandardMaterial({
      color: 0x1c4530,
      roughness: 0.88,
    });

    const treeGroup = new THREE.Group();
    for (let i = 0; i < 64; i++) {
      const seedA = Math.sin(i * 12.9898) * 43758.5453;
      const randX = (seedA - Math.floor(seedA)) * 52 - 26;
      const seedB = Math.sin(i * 78.233 + 1.7) * 43758.5453;
      const randZ = (seedB - Math.floor(seedB)) * 58 - 29;
      const ty = getTerrainHeight(randX, randZ, hole);

      if (hole.waterLevel !== null && ty < hole.waterLevel + 0.45) continue;
      if (Math.hypot(randX - gx, randZ - gz) < hole.greenPos[2] + 4.2) continue;

      let nearFairway = false;
      for (let s = 0; s < hole.fairwayPoints.length - 1; s++) {
        const p1 = hole.fairwayPoints[s];
        const p2 = hole.fairwayPoints[s + 1];
        if (distToSegment(randX, randZ, p1[0], p1[1], p2[0], p2[1]) < p1[2] + 3.8) {
          nearFairway = true;
          break;
        }
      }
      if (nearFairway) continue;

      const scale = 0.8 + ((i * 7) % 10) * 0.065;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16 * scale, 0.24 * scale, 1.5 * scale, 6),
        trunkMat,
      );
      trunk.position.set(randX, ty + 0.75 * scale, randZ);
      trunk.castShadow = true;
      treeGroup.add(trunk);

      const cone1 = new THREE.Mesh(
        new THREE.ConeGeometry(1.15 * scale, 2.5 * scale, 7),
        i % 2 === 0 ? foliageMat1 : foliageMat2,
      );
      cone1.position.set(randX, ty + 2.2 * scale, randZ);
      cone1.castShadow = true;
      treeGroup.add(cone1);

      const cone2 = new THREE.Mesh(
        new THREE.ConeGeometry(0.82 * scale, 1.9 * scale, 7),
        foliageMat2,
      );
      cone2.position.set(randX, ty + 3.3 * scale, randZ);
      cone2.castShadow = true;
      treeGroup.add(cone2);
    }
    scene.add(treeGroup);

    // 6. Optional 3D Golden Shot-Strategy Arcs
    const arcGroup = new THREE.Group();
    if (showShotArc) {
      let startPos = hole.teePositions[teeChoice];
      const arcMat = new THREE.MeshStandardMaterial({
        color: 0xe5c98b,
        emissive: 0x8a6922,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.4,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xe5c98b,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      });

      hole.shotTargets.forEach(([tx, tz, apex]) => {
        const y0 = getTerrainHeight(startPos[0], startPos[1], hole) + 0.35;
        const y1 = getTerrainHeight(tx, tz, hole) + 0.22;
        const mx = (startPos[0] + tx) * 0.5;
        const mz = (startPos[1] + tz) * 0.5;
        const my = Math.max(y0, y1) + apex;

        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(startPos[0], y0, startPos[1]),
          new THREE.Vector3(mx, my, mz),
          new THREE.Vector3(tx, y1, tz),
        );
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 36, 0.11, 8, false),
          arcMat,
        );
        arcGroup.add(tube);

        const ring = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.95, 24), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(tx, y1 + 0.05, tz);
        arcGroup.add(ring);

        startPos = [tx, tz];
      });
    }
    scene.add(arcGroup);

    // Pointer drag & wheel orbit interactions
    const dom = renderer.domElement;
    dom.style.cursor = "grab";

    const onPointerDown = (e: PointerEvent) => {
      rigRef.current.dragging = true;
      rigRef.current.lastX = e.clientX;
      rigRef.current.lastY = e.clientY;
      rigRef.current.autoOrbit = false;
      setAutoOrbit(false);
      dom.style.cursor = "grabbing";
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!rigRef.current.dragging) return;
      const dx = e.clientX - rigRef.current.lastX;
      const dy = e.clientY - rigRef.current.lastY;
      rigRef.current.lastX = e.clientX;
      rigRef.current.lastY = e.clientY;
      rigRef.current.goalTheta -= dx * 0.008;
      rigRef.current.goalPhi = Math.max(
        0.35,
        Math.min(1.42, rigRef.current.goalPhi - dy * 0.006),
      );
    };

    const onPointerUp = () => {
      rigRef.current.dragging = false;
      dom.style.cursor = "grab";
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      rigRef.current.goalRadius = Math.max(
        14,
        Math.min(64, rigRef.current.goalRadius + e.deltaY * 0.025),
      );
    };

    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 460;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // Render loop
    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const rig = rigRef.current;

      if (rig.autoOrbit && !rig.dragging) {
        rig.goalTheta += 0.0022;
      }

      // Smooth camera interpolation
      rig.theta += (rig.goalTheta - rig.theta) * 0.08;
      rig.phi += (rig.goalPhi - rig.phi) * 0.08;
      rig.radius += (rig.goalRadius - rig.radius) * 0.08;
      rig.targetX += (rig.goalTargetX - rig.targetX) * 0.08;
      rig.targetY += (rig.goalTargetY - rig.targetY) * 0.08;
      rig.targetZ += (rig.goalTargetZ - rig.targetZ) * 0.08;

      const sinPhi = Math.sin(rig.phi);
      camera.position.set(
        rig.targetX + rig.radius * sinPhi * Math.sin(rig.theta),
        rig.targetY + rig.radius * Math.cos(rig.phi),
        rig.targetZ + rig.radius * sinPhi * Math.cos(rig.theta),
      );
      camera.lookAt(rig.targetX, rig.targetY, rig.targetZ);

      // Gentle flag wave animation
      const fPos = flagGeo.attributes.position;
      for (let i = 0; i < fPos.count; i++) {
        const fx = fPos.getX(i);
        fPos.setZ(i, Math.sin(t * 4.5 + fx * 3.0) * 0.08 * fx);
      }
      fPos.needsUpdate = true;

      if (waterMesh) {
        waterMesh.position.y = (hole.waterLevel || -1) + Math.sin(t * 1.4) * 0.04;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
      terrainGeo.dispose();
      terrainMat.dispose();
      flagGeo.dispose();
      flagMat.dispose();
      renderer.dispose();
    };
  }, [hole, teeChoice, showShotArc]);

  const adjustZoom = (delta: number) => {
    rigRef.current.goalRadius = Math.max(
      14,
      Math.min(64, rigRef.current.goalRadius + delta),
    );
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-[#1E334B] bg-[#0B1628] text-[#FDFCF9] shadow-xl">
      {/* Top Bar: Hole Switcher & Disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#08101E] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B89652]/40 bg-[#B89652]/15 px-3 py-1 text-[11px] font-semibold tracking-wider text-[#E5C98B] uppercase">
            <Compass className="h-3.5 w-3.5" />
            Interactive 3D Course Explorer
          </span>
          <Badge variant="neutral">Sample 3D Model (Three.js / WebGL)</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SAMPLE_3D_HOLES.map((item) => {
            const active = item.id === hole.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedHoleId(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[#B89652] text-[#0B1628]"
                    : "bg-white/5 text-[#CBD5E1] hover:bg-white/10 hover:text-white"
                }`}
              >
                {item.courseName} · #{item.holeNumber}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3D Viewport + HUD Overlays */}
      <div
        className={`relative w-full transition-all ${
          expanded ? "h-[600px]" : compact ? "h-[360px]" : "h-[460px]"
        }`}
      >
        {webglError ? (
          <div className="flex h-full flex-col items-center justify-center bg-gradient-to-br from-[#0B1628] via-[#10281C] to-[#0B1628] p-8 text-center">
            <Compass className="h-10 w-10 text-[#B89652]" />
            <p className="mt-3 font-editorial text-2xl font-semibold text-white">
              {hole.courseName} — Hole {hole.holeNumber}: {hole.holeName}
            </p>
            <p className="mt-2 max-w-md text-xs text-[#CBD5E1]">{webglError}</p>
          </div>
        ) : (
          <div ref={mountRef} className="h-full w-full" />
        )}

        {/* Top-left Hole Architectural Card */}
        <div className="pointer-events-none absolute top-4 left-4 max-w-xs rounded-xl border border-white/15 bg-[#0B1628]/80 p-3.5 backdrop-blur-md">
          <p className="text-[10px] font-semibold tracking-[0.18em] text-[#E5C98B] uppercase">
            {hole.location} · Hole {hole.holeNumber}
          </p>
          <h3 className="mt-0.5 font-editorial text-xl font-semibold text-white">
            {hole.courseName}
          </h3>
          <p className="text-xs italic text-[#CBD5E1]">{hole.holeName}</p>
          <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/10 pt-2 text-[11px]">
            <div>
              <span className="block text-[#94A3B8]">Par</span>
              <span className="font-semibold text-white">{hole.par}</span>
            </div>
            <div>
              <span className="block text-[#94A3B8]">Yards</span>
              <span className="font-semibold text-[#E5C98B]">
                {hole.tees[teeChoice]}
              </span>
            </div>
            <div>
              <span className="block text-[#94A3B8]">HCP</span>
              <span className="font-semibold text-white">SI {hole.strokeIndex}</span>
            </div>
          </div>
        </div>

        {/* Top-right Zoom & Expand Controls */}
        <div className="absolute top-4 right-4 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => adjustZoom(-6)}
            title="Zoom in"
            className="rounded-lg border border-white/15 bg-[#0B1628]/80 p-2 text-[#CBD5E1] backdrop-blur-md hover:border-[#B89652] hover:text-white"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(6)}
            title="Zoom out"
            className="rounded-lg border border-white/15 bg-[#0B1628]/80 p-2 text-[#CBD5E1] backdrop-blur-md hover:border-[#B89652] hover:text-white"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setAutoOrbit((v) => !v)}
            title="Toggle auto-orbit"
            className={`rounded-lg border p-2 backdrop-blur-md transition-colors ${
              autoOrbit
                ? "border-[#B89652] bg-[#B89652]/20 text-[#E5C98B]"
                : "border-white/15 bg-[#0B1628]/80 text-[#CBD5E1] hover:text-white"
            }`}
          >
            <RotateCw className="h-4 w-4" />
          </button>
          {!compact ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title="Toggle height"
              className="rounded-lg border border-white/15 bg-[#0B1628]/80 p-2 text-[#CBD5E1] backdrop-blur-md hover:border-[#B89652] hover:text-white"
            >
              {expanded ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          ) : null}
        </div>

        {/* Bottom Camera & Tee Controls Bar */}
        <div className="absolute right-4 bottom-4 left-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#0B1628]/85 px-3.5 py-2.5 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#94A3B8]">
              <Eye className="h-3.5 w-3.5 text-[#B89652]" />
              Camera:
            </span>
            {(
              [
                { id: "aerial", label: "Aerial Flyover" },
                { id: "tee", label: "Tee Box View" },
                { id: "green", label: "Green Approach" },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setCameraPreset(preset.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  cameraPreset === preset.id
                    ? "bg-[#B89652] text-[#0B1628]"
                    : "bg-white/5 text-[#CBD5E1] hover:bg-white/10"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 p-0.5 text-[11px]">
              {(["championship", "member", "forward"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTeeChoice(t)}
                  className={`rounded-md px-2 py-0.5 font-medium capitalize transition-colors ${
                    teeChoice === t
                      ? "bg-[#1B4332] text-white"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowShotArc((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                showShotArc
                  ? "border-[#B89652] bg-[#B89652]/20 text-[#E5C98B]"
                  : "border-white/15 bg-white/5 text-[#94A3B8]"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              Shot Arc {showShotArc ? "ON" : "OFF"}
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Telemetry & Honest Disclosure Strip */}
      <div className="grid gap-3 border-t border-white/10 bg-[#0D1A2D] px-5 py-3.5 text-xs md:grid-cols-12">
        <div className="md:col-span-7">
          <p className="text-[#E2E8F0]">{hole.architectNote}</p>
          <p className="mt-1 text-[11px] text-[#94A3B8]">
            Drag to orbit 360° · Scroll to zoom · Sample procedural 3D terrain
            demonstration (not licensed live GPS/LiDAR course telemetry).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 md:col-span-5 md:justify-end">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-[#CBD5E1]">
            <Layers className="h-3.5 w-3.5 text-[#B89652]" />
            {hole.elevationFt}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-[#CBD5E1]">
            <Wind className="h-3.5 w-3.5 text-[#B89652]" />
            {hole.windNote}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-[#E5C98B]">
            <Flag className="h-3.5 w-3.5" />
            {hole.shotTargets.length}-Shot Strategy
          </span>
        </div>
      </div>
    </div>
  );
}
