import * as THREE from 'three/webgpu';

const d = new THREE.Vector3(), p = new THREE.Vector3();

/** Two-bone IK. Finds the joint between `a` and `b`, bent toward `pole`. `b` is pulled in if it is out of reach. */
export function solveJoint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  d.subVectors(b, a);
  let len = d.length();
  const max = (l1 + l2) * 0.999, min = Math.abs(l1 - l2) + 0.01;
  if (len > max || len < min) { d.setLength((len = Math.min(max, Math.max(min, len)))); b.copy(a).add(d); }
  d.divideScalar(len);
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  p.copy(pole).addScaledVector(d, -pole.dot(d));
  if (p.lengthSq() < 1e-6) p.set(0, 0, 1);
  return out.copy(a).addScaledVector(d, along).addScaledVector(p.normalize(), off);
}

const down = new THREE.Vector3(0, -1, 0);
/** Places a limb segment, modelled along -Y, from `a` toward `b`. */
export function aim(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  o.position.copy(a);
  o.quaternion.setFromUnitVectors(down, d.subVectors(b, a).normalize());
}
