// SourceCamera::eulerQuaternion, y * x followed by the local Z roll. Rotate the actual DOM
// surface so native pointer targeting follows the same projection.
export function cameraRotation(pitch: number, yaw: number, roll = 0) {
  const x = (pitch * Math.PI) / 360;
  const y = (yaw * Math.PI) / 360;
  const z = (roll * Math.PI) / 360;
  const sx = Math.sin(x),
    cx = Math.cos(x),
    sy = Math.sin(y),
    cy = Math.cos(y),
    sz = Math.sin(z),
    cz = Math.cos(z);
  const qx = sx * cy * cz + sy * cx * sz;
  const qy = sy * cx * cz - sx * cy * sz;
  const qz = cx * cy * sz - sx * sy * cz;
  const qw = cx * cy * cz + sx * sy * sz;
  const length = Math.hypot(qx, qy, qz);
  if (length < 1e-9) return "none";
  const angle = 2 * Math.atan2(length, qw);
  return `${qx / length} ${qy / length} ${qz / length} ${angle}rad`;
}

// GyroMotion's t*(2-t) expressed as a CSS timing function.
export const cameraTiming = "cubic-bezier(.333333,.666667,.666667,1)";
