// Big screens (iPad): phones keep their layout exactly; from 700 pt wide, screens switch to their tablet layout.
// COLUMN: how wide a reading column (lists, forms, sheets) gets on a big screen, centred.
import { useWindowDimensions } from 'react-native';

export const TABLET_MIN = 700;
export const COLUMN = 640;

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const wide = width >= TABLET_MIN;
  return { width, height, wide, column: wide ? Math.min(COLUMN, width - 48) : width };
}
