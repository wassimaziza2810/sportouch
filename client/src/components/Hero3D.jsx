import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// Original procedural textures for the single hero ball.
// The canvas drawings are generated at runtime: no external textures or assets.
function makeTexture(draw, size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function drawFootball(ctx, s) {
  ctx.fillStyle = '#f1e7d3';
  ctx.fillRect(0, 0, s, s);

  const pentagon = (cx, cy, r, rot = -Math.PI / 2) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const a = rot + (i * 2 * Math.PI) / 5;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  const cellW = s / 3;
  const cellH = s / 4;
  ctx.lineCap = 'round';
  for (let row = -1; row <= 4; row += 1) {
    for (let col = -1; col <= 3; col += 1) {
      const cx = col * cellW + (Math.abs(row) % 2 ? cellW / 2 : 0);
      const cy = row * cellH + cellH * 0.5;
      const r = s * 0.088;
      const filled = (row + col + 8) % 2 === 0;
      if (filled) {
        ctx.fillStyle = '#1b1812';
        pentagon(cx, cy, r);
        ctx.fill();
        ctx.strokeStyle = 'rgba(23, 21, 15, 0.55)';
        ctx.lineWidth = s * 0.007;
        ctx.beginPath();
        for (let i = 0; i < 5; i += 1) {
          const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
          ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          ctx.lineTo(cx + Math.cos(a) * r * 2.35, cy + Math.sin(a) * r * 2.35);
        }
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(23, 21, 15, 0.32)';
        ctx.lineWidth = s * 0.005;
        pentagon(cx, cy, r * 1.08);
        ctx.stroke();
      }
    }
  }
}

function drawBasketball(ctx, s) {
  const gradient = ctx.createLinearGradient(0, 0, 0, s);
  gradient.addColorStop(0, '#f6833a');
  gradient.addColorStop(0.55, '#ee6a1c');
  gradient.addColorStop(1, '#d5530e');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, s, s);

  // Subtle pebble grain
  ctx.fillStyle = 'rgba(23, 21, 15, 0.08)';
  for (let y = 0; y < s; y += 16) {
    for (let x = (y / 16) % 2 ? 8 : 0; x < s; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#17150f';
  ctx.lineWidth = s * 0.02;
  ctx.lineCap = 'round';
  // Horizontal seam
  ctx.beginPath();
  ctx.moveTo(0, s * 0.5);
  ctx.lineTo(s, s * 0.5);
  ctx.stroke();
  // Vertical seam
  ctx.beginPath();
  ctx.moveTo(s * 0.5, 0);
  ctx.lineTo(s * 0.5, s);
  ctx.stroke();
  // Curved side seams
  ctx.beginPath();
  ctx.ellipse(s * 0.2, s * 0.5, s * 0.17, s * 0.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(s * 0.8, s * 0.5, s * 0.17, s * 0.5, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawTennis(ctx, s) {
  const gradient = ctx.createLinearGradient(0, 0, 0, s);
  gradient.addColorStop(0, '#e6ef7e');
  gradient.addColorStop(0.55, '#cfdf48');
  gradient.addColorStop(1, '#a4b92c');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, s, s);

  // Felt grain
  ctx.fillStyle = 'rgba(23, 21, 15, 0.06)';
  for (let i = 0; i < 900; i += 1) {
    const x = (i * 97) % s;
    const y = (i * 193) % s;
    ctx.fillRect(x, y, 1.6, 1.6);
  }

  ctx.strokeStyle = '#fcf8f0';
  ctx.lineWidth = s * 0.036;
  ctx.lineCap = 'round';
  // Two curved seams wrapping around the ball
  ctx.beginPath();
  ctx.moveTo(0, s * 0.3);
  ctx.bezierCurveTo(s * 0.28, s * 0.36, s * 0.36, s * 0.56, s * 0.5, s * 0.62);
  ctx.bezierCurveTo(s * 0.64, s * 0.68, s * 0.72, s * 0.86, s, s * 0.82);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, s * 0.72);
  ctx.bezierCurveTo(s * 0.26, s * 0.66, s * 0.36, s * 0.44, s * 0.5, s * 0.38);
  ctx.bezierCurveTo(s * 0.64, s * 0.32, s * 0.74, s * 0.14, s, s * 0.18);
  ctx.stroke();
}

function createBallTextures() {
  return [
    makeTexture(drawFootball),
    makeTexture(drawBasketball),
    makeTexture(drawTennis),
  ];
}

function ScrollBall({ stateRef }) {
  const mesh = useRef(null);
  const textures = useMemo(() => createBallTextures(), []);
  const smoothProgress = useRef(0);
  const bounce = useRef(0);
  const lastIndex = useRef(-1);

  useEffect(
    () => () => {
      textures.forEach((texture) => texture.dispose());
    },
    [textures]
  );

  useFrame((state, delta) => {
    const ball = mesh.current;
    if (!ball) return;

    const dt = Math.min(delta, 0.05);
    const snapshot = stateRef?.current || { progress: 0, index: 0 };
    const index = Math.max(0, Math.min(2, snapshot.index || 0));

    smoothProgress.current = THREE.MathUtils.lerp(smoothProgress.current, snapshot.progress || 0, 0.09);

    if (index !== lastIndex.current) {
      lastIndex.current = index;
      ball.material.map = textures[index];
      ball.material.needsUpdate = true;
      bounce.current = 1;
    }

    bounce.current = Math.max(0, bounce.current - dt * 2.4);
    const bounceScale = 1 - Math.sin(bounce.current * Math.PI) * 0.12;
    ball.scale.setScalar(bounceScale);

    const t = smoothProgress.current;
    const elapsed = state.clock.elapsedTime;
    // Scroll drives the rotation; a slow drift keeps the ball alive at rest.
    ball.rotation.y = t * Math.PI * 2.4 + index * 0.9 + elapsed * 0.1;
    ball.rotation.x = t * 0.65 + Math.sin(elapsed * 0.5) * 0.08;
    ball.position.y = Math.sin(elapsed * 1.1) * 0.07;
  });

  return (
    <mesh ref={mesh}>
      <sphereGeometry args={[1.38, 48, 48]} />
      <meshStandardMaterial map={textures[0]} roughness={0.58} metalness={0.02} />
    </mesh>
  );
}

// Lazy-loaded home-page 3D ball. One sphere, three original procedural skins:
// football, basketball and tennis. The scroll story passes { progress, index }.
export default function Hero3D({ stateRef }) {
  return (
    <div className="h-full w-full" aria-hidden="true">
      <Canvas
        dpr={[1, 1.75]}
        camera={{ position: [0, 0, 4.7], fov: 40 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        style={{ width: '100%', height: '100%' }}
      >
        <ambientLight intensity={1.15} />
        <directionalLight position={[3, 4, 5]} intensity={2.1} color="#fff4e0" />
        <directionalLight position={[-4, -2, -3]} intensity={0.9} color="#ff9a52" />
        <pointLight position={[2, -2, 3]} intensity={0.7} color="#d8e64f" />
        <ScrollBall stateRef={stateRef} />
      </Canvas>
    </div>
  );
}
