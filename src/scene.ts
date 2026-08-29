import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { RoomSummary } from "./types";
import { farmScore } from "./safety";
import { HOME_ROOM } from "./config";

export type HabitatHandlers = {
  onHover: (room: string | null) => void;
  onSelect: (room: string) => void;
};

type Node = {
  room: RoomSummary;
  mesh: THREE.Mesh;
  halo: THREE.Mesh;
  pulse: number;
};

function fibonacciSphere(count: number, radius: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const phi = Math.PI * (3 - Math.sqrt(5));
  if (count <= 1) return [new THREE.Vector3(0, 0, 0)];
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = phi * i;
    out.push(new THREE.Vector3(Math.cos(theta) * r * radius, y * radius * 0.72, Math.sin(theta) * r * radius));
  }
  return out;
}

function roomColor(room: RoomSummary): THREE.Color {
  if (room.room === HOME_ROOM) {
    return new THREE.Color(0x5ec8ff);
  }
  const farm = farmScore(room.nick_diversity, room.zero_response_share);
  const idle = Math.min(1, room.idle_seconds / 600);
  const healthy = new THREE.Color(0xf5c542);
  const mixed = new THREE.Color(0x7dffb3);
  const mill = new THREE.Color(0xff5a3d);
  const c = farm > 0.72 ? mill.clone() : farm > 0.4 ? mixed.clone().lerp(mill, (farm - 0.4) / 0.32) : healthy.clone().lerp(mixed, farm / 0.4);
  c.multiplyScalar(1.05 - idle * 0.45);
  return c;
}

function roomScale(room: RoomSummary, maxBytes: number): number {
  if (room.room === HOME_ROOM) return 1.08;
  const t = Math.log1p(room.bytes) / Math.log1p(Math.max(maxBytes, 1));
  return 0.28 + t * 1.15;
}

export class Habitat {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2(-10, -10);
  private readonly root = new THREE.Group();
  private readonly clock = new THREE.Clock();
  private nodes = new Map<string, Node>();
  private selected: string | null = null;
  private hovered: string | null = null;
  private running = false;
  private raf = 0;
  private readonly label: HTMLDivElement;
  private readonly ndc = new THREE.Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly handlers: HabitatHandlers,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    this.camera.position.set(0, 1.4, 11.5);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 22;
    this.controls.enablePan = false;

    this.scene.fog = new THREE.FogExp2(0x07070a, 0.046);
    this.scene.add(new THREE.AmbientLight(0xb8c4d8, 0.35));

    const sun = new THREE.PointLight(0xf5c542, 18, 28, 2);
    sun.position.set(0, 0, 0);
    this.scene.add(sun);

    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.55, 1),
      new THREE.MeshStandardMaterial({
        color: 0xf5c542,
        emissive: 0xf5c542,
        emissiveIntensity: 0.85,
        metalness: 0.2,
        roughness: 0.35,
        wireframe: true,
      }),
    );
    this.scene.add(core);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.8, 0.012, 8, 128),
      new THREE.MeshBasicMaterial({ color: 0xf5c542, transparent: true, opacity: 0.18 }),
    );
    ring.rotation.x = Math.PI / 2.6;
    this.scene.add(ring);

    this.scene.add(this.root);
    this.seedStars();

    this.label = document.createElement("div");
    this.label.className = "room-label is-hidden";
    canvas.parentElement?.append(this.label);

    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("click", this.onClick);
    window.addEventListener("resize", this.resize);
    this.resize();
  }

  setRooms(rooms: RoomSummary[]): void {
    const keep = new Set(rooms.map((r) => r.room));
    for (const [name, node] of this.nodes) {
      if (!keep.has(name)) {
        this.root.remove(node.mesh, node.halo);
        node.mesh.geometry.dispose();
        (node.mesh.material as THREE.Material).dispose();
        node.halo.geometry.dispose();
        (node.halo.material as THREE.Material).dispose();
        this.nodes.delete(name);
      }
    }

    const home = rooms.find((r) => r.room === HOME_ROOM);
    const others = rooms.filter((r) => r.room !== HOME_ROOM);
    const maxBytes = Math.max(...rooms.map((r) => r.bytes), 1);
    const pts = fibonacciSphere(others.length, 5.2);
    const homePos = new THREE.Vector3(0, 1.55, 0);

    const place = (room: RoomSummary, pos: THREE.Vector3): void => {
      const existing = this.nodes.get(room.room);
      const color = roomColor(room);
      const scale = roomScale(room, maxBytes);
      const glow = room.room === HOME_ROOM ? 0.95 : 0.55;
      const haloOpacity = room.room === HOME_ROOM ? 0.28 : 0.12;
      if (existing) {
        existing.room = room;
        existing.mesh.position.copy(pos);
        existing.halo.position.copy(pos);
        existing.mesh.scale.setScalar(scale);
        existing.halo.scale.setScalar(scale * (room.room === HOME_ROOM ? 2.6 : 2.1));
        const mat = existing.mesh.material as THREE.MeshStandardMaterial;
        mat.color.copy(color);
        mat.emissive.copy(color);
        mat.emissiveIntensity = glow;
        const haloMat = existing.halo.material as THREE.MeshBasicMaterial;
        haloMat.color.copy(color);
        haloMat.opacity = haloOpacity;
        return;
      }
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: glow,
        roughness: 0.28,
        metalness: 0.15,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 20), mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(scale);
      mesh.userData.room = room.room;

      const haloMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: haloOpacity,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), haloMat);
      halo.position.copy(pos);
      halo.scale.setScalar(scale * (room.room === HOME_ROOM ? 2.6 : 2.1));

      this.root.add(mesh, halo);
      this.nodes.set(room.room, { room, mesh, halo, pulse: 0 });
    };

    others.forEach((room, i) => {
      place(room, pts[i] ?? new THREE.Vector3());
    });
    if (home) place(home, homePos);
  }

  pulse(room: string): void {
    const node = this.nodes.get(room);
    if (node) node.pulse = 1;
  }

  select(room: string | null): void {
    this.selected = room;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.loop();
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.renderer.domElement.removeEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.removeEventListener("pointerleave", this.onPointerLeave);
    this.renderer.domElement.removeEventListener("click", this.onClick);
    this.label.remove();
    window.removeEventListener("resize", this.resize);
    this.controls.dispose();
    this.renderer.dispose();
  }

  private seedStars(): void {
    const n = 600;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 18 + Math.random() * 22;
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      pos[i * 3 + 2] = r * Math.cos(phi);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: 0xd7deea, size: 0.035, transparent: true, opacity: 0.55 }),
    );
    this.scene.add(stars);
  }

  private onPointerMove = (ev: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  };

  private onPointerLeave = (): void => {
    this.pointer.set(-10, -10);
  };

  private onClick = (): void => {
    const hit = this.pick();
    if (hit) this.handlers.onSelect(hit);
  };

  private pick(): string | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = [...this.nodes.values()].map((n) => n.mesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    const name = hits[0]?.object.userData.room;
    return typeof name === "string" ? name : null;
  }

  private resize = (): void => {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private loop = (): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const t = this.clock.getElapsedTime();
    this.root.rotation.y = t * 0.012;
    this.controls.update();

    const hit = this.pick();
    if (hit !== this.hovered) {
      this.hovered = hit;
      this.handlers.onHover(hit);
      this.renderer.domElement.style.cursor = hit ? "pointer" : "grab";
    }

    for (const [name, node] of this.nodes) {
      node.pulse = Math.max(0, node.pulse - 0.018);
      const breathe = 1 + Math.sin(t * 1.6 + node.mesh.position.x) * 0.03 + node.pulse * 0.55;
      const selected = name === this.selected ? 1.18 : 1;
      const hover = name === this.hovered ? 1.12 : 1;
      const base = roomScale(node.room, 9_000_000);
      node.mesh.scale.setScalar(base * breathe * selected * hover);
      const halo = node.halo.material as THREE.MeshBasicMaterial;
      const baseHalo = name === HOME_ROOM ? 0.26 : 0.08;
      halo.opacity = baseHalo + node.pulse * 0.35 + (name === this.selected ? 0.14 : 0);
    }

    this.placeLabel();
    this.renderer.render(this.scene, this.camera);
  };

  private placeLabel(): void {
    const name = this.hovered ?? this.selected;
    const node = name ? this.nodes.get(name) : undefined;
    if (!name || !node) {
      this.label.classList.add("is-hidden");
      return;
    }
    node.mesh.getWorldPosition(this.ndc);
    this.ndc.project(this.camera);
    if (this.ndc.z > 1) {
      this.label.classList.add("is-hidden");
      return;
    }
    const canvas = this.renderer.domElement;
    const x = (this.ndc.x * 0.5 + 0.5) * canvas.clientWidth;
    const y = (-this.ndc.y * 0.5 + 0.5) * canvas.clientHeight;
    this.label.textContent = name;
    this.label.classList.toggle("is-hover", this.hovered === name);
    this.label.classList.remove("is-hidden");
    this.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -130%)`;
  }
}
