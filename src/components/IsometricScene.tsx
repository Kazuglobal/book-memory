"use client";

import { useRef, useMemo } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrthographicCamera } from "@react-three/drei";
import * as THREE from "three";

function createPageTexture(hasIllustration: boolean, illustrationColor?: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#FFF8F0";
  ctx.fillRect(0, 0, 256, 320);

  if (hasIllustration && illustrationColor) {
    ctx.fillStyle = illustrationColor;
    ctx.beginPath();
    ctx.roundRect(18, 16, 220, 130, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.roundRect(28, 26, 200, 110, 4);
    ctx.fill();
  }

  ctx.strokeStyle = "rgba(90, 80, 100, 0.2)";
  ctx.lineWidth = 1.5;
  const startY = hasIllustration ? 168 : 24;
  for (let y = startY; y < 302; y += 20) {
    const lineLen = 160 + Math.random() * 70;
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(18 + lineLen, y);
    ctx.stroke();
  }

  return new THREE.CanvasTexture(canvas);
}

interface PageProps {
  index: number;
  total: number;
  texture: THREE.CanvasTexture;
}

function Page({ index, total, texture }: PageProps) {
  const ref = useRef<THREE.Mesh>(null!);
  const stagger = (index / total) * Math.PI * 2.4;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() * 0.35 + stagger;
    const cycle = (Math.sin(t) + 1) / 2;
    const angle = cycle * Math.PI;
    ref.current.rotation.y = angle;
    ref.current.scale.x = Math.max(0.03, Math.abs(Math.cos(angle / 2)));
  });

  const yOffset = (index / total) * 0.004;

  return (
    <mesh ref={ref} position={[0, yOffset, 0]}>
      <planeGeometry args={[1.5, 1.92]} />
      <meshStandardMaterial
        map={texture}
        side={THREE.DoubleSide}
        roughness={0.88}
        metalness={0}
      />
    </mesh>
  );
}

function Book() {
  const textures = useMemo(() => {
    const illustrationColors = ["#FF6B9D", "#B983FF", "#6BCB77", "#4FC3F7", "#FFD93D"];
    return Array.from({ length: 14 }, (_, i) => {
      const hasIllustration = i % 3 === 0;
      const color = hasIllustration
        ? illustrationColors[Math.floor(i / 3) % illustrationColors.length]
        : undefined;
      return createPageTexture(hasIllustration, color);
    });
  }, []);

  return (
    <group position={[0, 0.05, 0]}>
      <mesh position={[-0.78, 0, 0]} rotation={[0, -Math.PI / 10, 0]}>
        <boxGeometry args={[0.12, 2.0, 1.6]} />
        <meshStandardMaterial color="#b83030" roughness={0.7} metalness={0.05} />
      </mesh>
      <mesh position={[0.78, 0, 0]} rotation={[0, Math.PI / 10, 0]}>
        <boxGeometry args={[0.12, 2.0, 1.6]} />
        <meshStandardMaterial color="#b83030" roughness={0.7} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0, -0.77]}>
        <boxGeometry args={[1.5, 2.0, 0.08]} />
        <meshStandardMaterial color="#9a2828" roughness={0.8} />
      </mesh>
      {textures.map((texture, i) => (
        <Page key={i} index={i} total={textures.length} texture={texture} />
      ))}
    </group>
  );
}

function Shelf() {
  return (
    <group position={[0, -1.3, 0]}>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[4.2, 0.14, 2.0]} />
        <meshStandardMaterial color="#C8955A" roughness={0.75} />
      </mesh>
      <mesh position={[-2.0, 1.1, 0]}>
        <boxGeometry args={[0.12, 2.36, 2.0]} />
        <meshStandardMaterial color="#B8854A" roughness={0.8} />
      </mesh>
      <mesh position={[2.0, 1.1, 0]}>
        <boxGeometry args={[0.12, 2.36, 2.0]} />
        <meshStandardMaterial color="#B8854A" roughness={0.8} />
      </mesh>
    </group>
  );
}

export default function IsometricScene() {
  return (
    <Canvas
      style={{ background: "transparent" }}
      gl={{ alpha: true, antialias: true }}
    >
      <OrthographicCamera
        makeDefault
        position={[9, 9, 9]}
        zoom={52}
        near={0.1}
        far={1000}
      />
      <ambientLight intensity={0.65} />
      <directionalLight position={[6, 10, 6]} intensity={0.9} />
      <pointLight position={[-4, 4, -2]} intensity={0.25} color="#B983FF" />
      <Book />
      <Shelf />
    </Canvas>
  );
}
