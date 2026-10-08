export const NUTRITION_CONFIG = {
  activityFactors: { sedentary: 1.20, light: 1.35, moderate: 1.45, high: 1.60 },
  goals: {
    fat_loss: { calorieMultiplier: 0.80, proteinPerKg: 1.8, fatPerKg: 0.8 },
    maintenance: { calorieMultiplier: 1.00, proteinPerKg: 1.6, fatPerKg: 0.9 },
    muscle_gain: { calorieMultiplier: 1.08, proteinPerKg: 1.8, fatPerKg: 0.9 },
  },
  minimumCalories: { female: 1200, male: 1500 },
  defaultSnackCalories: 150,
} as const;
