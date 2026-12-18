"use client";

import { memo, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { Staircase } from "@/types/house";
import { generateSteps, stairRails } from "@/features/staircase/stairs";
import { getMaterial, getPlainMaterial } from "@/features/materials/textures";
import { deg2rad } from "@/lib/utilities/units";
import { pickHandler, type ModelOptions } from "./modelTypes";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);

function Segment({ a, b, thick, material, vertical = 0 }: { a: THREE.Vector3; b: THREE.Vector3; thick: number; material: THREE.Material; vertical?: number }) {
  const { pos, quat, len } = useMemo(() => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.clone().normalize());
    return { pos: a.clone().add(b).multiplyScalar(0.5), quat: q, len };
  }, [a, b]);
  if (len < 0.001) return null;
  return (
    <mesh geometry={BOX} material={material} position={pos} quaternion={quat} scale={[len, vertical || thick, vertical ? thick * 0.4 : thick]} />
  );
}

export const StairMesh = memo(function StairMesh({ stair, opts, onPick }: { stair: Staircase; opts: Pick<ModelOptions, "texSize" | "shadows">; onPick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const steps = useMemo(() => generateSteps(stair), [stair]);
  const rails = useMemo(() => stairRails(stair, steps), [stair, steps]);
  const treads = useRef<THREE.InstancedMesh>(null);
  const posts = useRef<THREE.InstancedMesh>(null);
  const riser = stair.totalRise / Math.max(2, stair.steps);
  const mat = getMaterial(stair.materialId, undefined, opts.texSize);
  const railColor = stair.railing === "wood" ? "#8a5a35" : "#3b4350";
  const railMat = getPlainMaterial(railColor, 0.4, stair.railing === "metal" ? 0.8 : 0);
  const glassMat = getPlainMaterial("#bfe3f2", 0.05, 0.1, 0.28);

  useLayoutEffect(() => {
    const im = treads.current;
    if (!im) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    steps.forEach((st, i) => {
      const thick = stair.style === "solid" ? st.top : Math.min(st.top, riser + 0.07);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -st.angle);
      m.compose(new THREE.Vector3(st.cx, st.top - thick / 2, st.cy), q, new THREE.Vector3(st.sx, thick, st.sy));
      im.setMatrixAt(i, m);
    });
    im.count = steps.length;
    im.instanceMatrix.needsUpdate = true;
  }, [steps, stair.style, riser]);

  const postPts = useMemo(() => (stair.railing === "none" ? [] : rails.flatMap((r) => (stair.type === "straight" ? r.filter((_, i) => i % 2 === 0 || i === r.length - 1) : r))), [rails, stair.railing, stair.type]);
  useLayoutEffect(() => {
    const im = posts.current;
    if (!im) return;
    const m = new THREE.Matrix4();
    postPts.forEach((p, i) => {
      const base = p[2] - stair.handrailHeight;
      m.compose(new THREE.Vector3(p[0], base + stair.handrailHeight / 2, p[1]), new THREE.Quaternion(), new THREE.Vector3(0.04, stair.handrailHeight, 0.04));
      im.setMatrixAt(i, m);
    });
    im.count = postPts.length;
    im.instanceMatrix.needsUpdate = true;
  }, [postPts, stair.handrailHeight]);

  const segs = useMemo(() => {
    const out: { a: THREE.Vector3; b: THREE.Vector3 }[] = [];
    for (const r of rails) {
      if (stair.type === "straight" && r.length > 1) {
        out.push({ a: new THREE.Vector3(r[0][0], r[0][2], r[0][1]), b: new THREE.Vector3(r[r.length - 1][0], r[r.length - 1][2], r[r.length - 1][1]) });
      } else {
        for (let i = 0; i < r.length - 1; i++) out.push({ a: new THREE.Vector3(r[i][0], r[i][2], r[i][1]), b: new THREE.Vector3(r[i + 1][0], r[i + 1][2], r[i + 1][1]) });
      }
    }
    return out;
  }, [rails, stair.type]);

  return (
    <group position={[stair.x, 0, stair.y]} rotation={[0, -deg2rad(stair.rotation), 0]} onClick={onPick}>
      <instancedMesh ref={treads} args={[BOX, mat, Math.max(1, steps.length)]} castShadow={opts.shadows} receiveShadow={opts.shadows} frustumCulled={false} />
      {stair.type === "spiral" && <mesh geometry={CYL} material={railMat} position={[0, stair.totalRise / 2, 0]} scale={[0.2, stair.totalRise + stair.handrailHeight, 0.2]} />}
      {stair.railing !== "none" && (
        <>
          <instancedMesh ref={posts} args={[BOX, railMat, Math.max(1, postPts.length)]} frustumCulled={false} />
          {segs.map((s, i) => (
            <group key={i}>
              <Segment a={s.a} b={s.b} thick={0.05} material={railMat} />
              {stair.railing === "glass" && <Segment a={new THREE.Vector3(s.a.x, s.a.y - stair.handrailHeight / 2, s.a.z)} b={new THREE.Vector3(s.b.x, s.b.y - stair.handrailHeight / 2, s.b.z)} thick={0.02} vertical={stair.handrailHeight - 0.05} material={glassMat} />}
            </group>
          ))}
        </>
      )}
    </group>
  );
});

export function StaircaseSystem({ stairs, opts }: { stairs: Staircase[]; opts: ModelOptions }) {
  return (
    <group>
      {stairs.map((s) => (
        <StairMesh key={s.id} stair={s} opts={opts} onPick={opts.onSelect ? pickHandler(opts.onSelect, { kind: "stair", id: s.id }) : undefined} />
      ))}
    </group>
  );
}
