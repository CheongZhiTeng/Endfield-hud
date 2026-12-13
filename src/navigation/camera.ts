// SourceCamera::eulerQuaternion, y * x with zero roll. Rotate the actual DOM
// surface so native pointer targeting follows the same projection.
export function cameraRotation(pitch: number, yaw: number) {
  const x = (pitch * Math.PI) / 360;
  const y = (yaw * Math.PI) / 360;
  const qx = Math.sin(x) * Math.cos(y);
  const qy = Math.sin(y) * Math.cos(x);
  const qz = -Math.sin(x) * Math.sin(y);
  const length = Math.hypot(qx, qy, qz);
  if (length < 1e-9) return "none";
  const angle = 2 * Math.atan2(length, Math.cos(x) * Math.cos(y));
  return `${qx / length} ${qy / length} ${qz / length} ${angle}rad`;
}

// GyroMotion's t*(2-t) expressed as a CSS timing function.
export const cameraTiming = "cubic-bezier(.333333,.666667,.666667,1)";
