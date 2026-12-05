export const MASS = 2
export const GRAVITY = 9.81

export function inclineForces(degrees: number) {
  const radians = degrees * Math.PI / 180
  const sin = Math.sin(radians)
  const cos = Math.cos(radians)
  const weight = MASS * GRAVITY

  return { sin, cos, weight, normal: weight * cos, downhill: weight * sin }
}
