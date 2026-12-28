import { create } from "zustand";
import { persist } from "zustand/middleware";

export type DifficultyId = 0 | 1 | 2;

interface GameStore {
  best: number;
  muted: boolean;
  difficulty: DifficultyId;
  setBest: (b: number) => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  setDifficulty: (id: number) => void;
}

export const useGameStore = create<GameStore>()(
  persist(
    (set) => ({
      best: 0,
      muted: false,
      difficulty: 1,
      setBest: (b) => set({ best: b }),
      setMuted: (muted) => set({ muted }),
      toggleMuted: () => set((state) => ({ muted: !state.muted })),
      setDifficulty: (id) => {
        if (id >= 0 && id <= 2) {
          set({ difficulty: id as DifficultyId });
        }
      },
    }),
    { name: "air-hockey-store" }
  )
);
