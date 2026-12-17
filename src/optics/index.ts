export {
  wavelengthToRgb,
  cauchyIndex,
  sampleSpectrum,
  type RgbColor,
  type SpectralSample,
} from './spectrum';

export {
  getPrismVertices,
  getCrystalVertices,
  getElementAngleAtTime,
  type Point2D,
  type HitRecord,
} from './geometry';

export { traceScene } from './raytracer';

export { applyOpticalScore, type ScoreFrameResult } from './choreography';
