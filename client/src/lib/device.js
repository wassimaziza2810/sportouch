// Capability checks for the optional home-page 3D hero.
// Weak devices, save-data users, missing WebGL and reduced-motion users get the static fallback.

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function isWeakDevice() {
  if (typeof navigator === 'undefined') return true;
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (connection?.saveData) return true;
  if (connection?.effectiveType && ['slow-2g', '2g', '3g'].includes(connection.effectiveType)) return true;
  if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory < 4) return true;
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency < 4) return true;
  return false;
}

export function supportsWebGL() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    return !!gl;
  } catch {
    return false;
  }
}

export function canRender3D() {
  return typeof window !== 'undefined' && !prefersReducedMotion() && !isWeakDevice() && supportsWebGL();
}
