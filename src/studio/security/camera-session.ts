let currentStop: (() => void) | null = null;

/** One local recognition session owns the camera, including pending startup. */
export function claimRecognitionCamera(stop: () => void): () => void {
  currentStop?.();
  currentStop = stop;
  return () => { if (currentStop === stop) currentStop = null; };
}
