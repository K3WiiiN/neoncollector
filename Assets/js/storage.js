const STORAGE_KEY = 'neon_collector_save_v1';

const GameStorage = {
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { level: 1, score: 0, highScore: 0, collectedTotal: 0 };
      }
      const data = JSON.parse(raw);
      return {
        level: Number(data.level) || 1,
        score: Number(data.score) || 0,
        highScore: Number(data.highScore) || 0,
        collectedTotal: Number(data.collectedTotal) || 0
      };
    } catch (e) {
      console.warn('Mentés betöltése sikertelen, alapértelmezett állapot indul:', e);
      return { level: 1, score: 0, highScore: 0, collectedTotal: 0 };
    }
  },

  save(state) {
    try {
      const current = this.load();
      const updated = {
        level: state.level,
        score: state.score,
        highScore: Math.max(current.highScore, state.score),
        collectedTotal: state.collectedTotal ?? current.collectedTotal
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      return updated;
    } catch (e) {
      console.warn('Mentés sikertelen:', e);
    }
  },

  resetProgress() {
    const current = this.load();
    const resetData = {
      level: 1,
      score: 0,
      highScore: current.highScore, // Rekord mentése
      collectedTotal: current.collectedTotal
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(resetData));
    return resetData;
  }
};
