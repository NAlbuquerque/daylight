import { createContext, useContext } from 'react';

export const WallPageActivity = createContext(true);

export function useWallPageActive() {
  return useContext(WallPageActivity);
}
