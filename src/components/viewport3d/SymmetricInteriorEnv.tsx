import { Environment, Lightformer } from '@react-three/drei';

export function SymmetricInteriorEnv({
  intensity,
  resolution,
  isNight,
}: {
  intensity: number;
  resolution: number;
  isNight: boolean;
}) {
  const safeRes = Math.max(64, Math.min(256, resolution));
  const wallTint = isNight ? '#d8e4f5' : '#fffdf8';
  const ceilTint = isNight ? '#fff3dd' : '#ffffff';
  const floorTint = isNight ? '#4a3d31' : '#e8dfd2';
  const wallInt = isNight ? 0.55 : 0.85;
  const ceilInt = isNight ? 0.75 : 1.15;
  const floorInt = isNight ? 0.25 : 0.45;

  return (
    <Environment resolution={safeRes} frames={1} environmentIntensity={Math.max(0, intensity)}>
      <Lightformer
        form="rect"
        intensity={ceilInt}
        position={[0, 6, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[12, 12, 1]}
        color={ceilTint}
      />
      <Lightformer
        form="rect"
        intensity={wallInt}
        position={[0, 2.5, -7]}
        rotation={[0, 0, 0]}
        scale={[12, 5, 1]}
        color={wallTint}
      />
      <Lightformer
        form="rect"
        intensity={wallInt}
        position={[0, 2.5, 7]}
        rotation={[0, Math.PI, 0]}
        scale={[12, 5, 1]}
        color={wallTint}
      />
      <Lightformer
        form="rect"
        intensity={wallInt}
        position={[7, 2.5, 0]}
        rotation={[0, -Math.PI / 2, 0]}
        scale={[12, 5, 1]}
        color={wallTint}
      />
      <Lightformer
        form="rect"
        intensity={wallInt}
        position={[-7, 2.5, 0]}
        rotation={[0, Math.PI / 2, 0]}
        scale={[12, 5, 1]}
        color={wallTint}
      />
      <Lightformer
        form="rect"
        intensity={floorInt}
        position={[0, -4, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[12, 12, 1]}
        color={floorTint}
      />
    </Environment>
  );
}
