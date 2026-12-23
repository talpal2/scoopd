// One fill / outline pair per rating, from 0.0 (pale) up to 5.0 (raspberry)
export const RATING_COLORS = [
  { fill: '#EFEBE6', edge: '#D6CEC5' },
  { fill: '#F6EDDA', edge: '#DFCFAE' },
  { fill: '#FCEBBE', edge: '#E9CE86' },
  { fill: '#FADD9C', edge: '#E3B95C' },
  { fill: '#FBD0A0', edge: '#E8A968' },
  { fill: '#FBC1A0', edge: '#E8956C' },
  { fill: '#FBB9AF', edge: '#E88D82' },
  { fill: '#FBADB4', edge: '#E67E8A' },
  { fill: '#FA9DB6', edge: '#E26C8D' },
  { fill: '#F78AB0', edge: '#DA5688' },
  { fill: '#F26CA2', edge: '#C93F7D' },
]

/** The colors for a rating, rounded to the nearest half. */
export function getRatingColor(rating) {
  const index = Math.round(Number(rating) * 2)
  return RATING_COLORS[Math.min(RATING_COLORS.length - 1, Math.max(0, index || 0))]
}
