export type MotionChoice = "ask" | "sensor" | "touch";
export function supported() {
  return window.isSecureContext && typeof window.DeviceOrientationEvent !== "undefined";
}

export async function requestSensor(): Promise<MotionChoice> {
  if (!supported()) return "touch";
  const api = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
    requestPermission?: () => Promise<string>;
  };
  try {
    if (api.requestPermission && (await api.requestPermission()) !== "granted") return "touch";
    return "sensor";
  } catch {
    return "touch";
  }
}

export function localAxes(x: number, y: number, rotation: number) {
  switch ((rotation + 360) % 360) {
    case 90:
      return [y, -x] as const;
    case 180:
      return [-x, -y] as const;
    case 270:
      return [-y, x] as const;
    default:
      return [x, y] as const;
  }
}

// Use gravity on the device plane to avoid the discontinuity at +/-180 degrees.
export function gravity(beta: number, gamma: number) {
  const b = (beta * Math.PI) / 180,
    g = (gamma * Math.PI) / 180;
  return [Math.cos(b) * Math.sin(g), Math.sin(b)] as const;
}
export function axis(delta: number, sensitivity: number) {
  return (
    Math.sign(delta) * Math.min(1, Math.max(0, Math.abs(delta) - 0.018) * (1 + sensitivity / 20))
  );
}
