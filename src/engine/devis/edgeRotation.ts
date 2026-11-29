import type { FourEdges } from '@/types';

/**
 * True 90° clockwise rotation of a panel's 4 banded edges:
 * left -> top, top -> right, right -> bottom, bottom -> left.
 * (4 applications return to the original orientation; unlike a transpose/reflection.)
 */
export function rotateEdges90CW(edges: FourEdges): FourEdges {
  return {
    top: edges.left,
    right: edges.top,
    bottom: edges.right,
    left: edges.bottom,
  };
}
