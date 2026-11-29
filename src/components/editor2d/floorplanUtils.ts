export interface FloorplanViewTransform {
  minX: number;
  minZ: number;
  width: number;
  height: number;
}

export const DEFAULT_FLOORPLAN_VIEW: FloorplanViewTransform = {
  minX: -500,
  minZ: -500,
  width: 5000,
  height: 4400,
};

export function snapFloorplanValue(value: number, step: number): number {
  return Math.round(value / step) * step;
}
