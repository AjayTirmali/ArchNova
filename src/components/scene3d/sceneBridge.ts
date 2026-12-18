/** Lets UI outside the <Canvas> capture the current 3D frame (PNG screenshot). */
let capture: (() => string | null) | null = null;

export function registerCapture(fn: (() => string | null) | null) {
  capture = fn;
}

export function captureScene(): string | null {
  return capture ? capture() : null;
}

export function downloadDataUrl(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
