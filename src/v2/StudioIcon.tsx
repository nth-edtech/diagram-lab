const paths = {
  select: 'M5 3 19 14l-7 1-3 6z',
  marquee: 'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4m8-12h.01m8 8h.01m-8 8h.01m-8-8h.01',
  point: 'M12 12h.01',
  segment: 'M5 18 19 6M5 17v2m14-14v2',
  line: 'M3 20 21 4m-17 11-1 5 5-1M16 5l5-1-1 5',
  ray: 'M5 18 20 5m-5 1 5-1-1 5M5 17v2',
  vector: 'M4 18 20 6m-6 0h6v6',
  midpoint: 'M4 12h16m-8-2v4m-8-3v2m16-2v2',
  intersection: 'M4 4l16 16M4 20 20 4m-8 7v2',
  slideLine: 'M4 17 20 7m-8 4v2',
  polyline: 'M3 18l5-12 7 9 6-6',
  curve: 'M3 18c5 0 4-12 9-12s4 12 9 12',
  triangle: 'M12 4 3 20h18z',
  rightTriangle: 'M5 4v16h15zM5 16h4v4',
  square: 'M5 5h14v14H5z',
  rectangle: 'M3 7h18v10H3z',
  polygon: 'M12 3l8 6-3 11H7L4 9z',
  solid: 'm12 3 9 5v8l-9 5-9-5V8zm0 10 9-5m-9 13v-8L3 8',
  parallel: 'M4 9h16M4 16h16m-9-9 2 2-2 2m0 3 2 2-2 2',
  perpendicular: 'M3 18h18M11 4v14m0-5h5v5',
  altitude: 'M10 4 3 20h18zM10 4v16m0-4h4v4',
  median: 'M9 4 3 20h18zM9 4l3 16',
  bisector: 'M4 20h17M4 20 14 4M4 20l14-8m-8 3a8 8 0 0 1 2 5',
  transform: 'M5 8h13m-3-3 3 3-3 3M19 16H6m3-3-3 3 3 3',
  circle: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  circleThrough: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 11v2m8-2v2',
  radius: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 12l6-5m-6 4v2',
  diameter: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM4 12h16M4 11v2m16-2v2',
  threePoints: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 3v2m-7 10v2m14-2v2',
  compass: 'M12 3v2m-2 3L5 21m9-13 5 13M8 14h8m-2-6a2 2 0 1 0-4 0 2 2 0 0 0 4 0Z',
  semicircle: 'M4 17a8 8 0 0 1 16 0ZM4 16v2m16-2v2',
  arc: 'M4 17a8 8 0 0 1 16 0M4 16v2m8-10v2m8 6v2',
  sector: 'M7 17h13A13 13 0 0 0 11 5z',
  slideCircle: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM18 6v2m1-4 3 2-1 3',
  chord: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM6 7h12M6 6v2m12-2v2',
  tangent: 'M19 14a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM3 7h18m-9-1v2',
  angle: 'M4 19h16M4 19 15 5M9 13a8 8 0 0 1 3 6',
  ruler: 'M4 8h16v8H4zm4 0v4m4-4v3m4-3v4',
  note: 'M5 4h14v13l-4 3H5zm3 5h8m-8 4h6',
  fit: 'M9 4H4v5m11-5h5v5m0 6v5h-5M4 15v5h5m-1-12h8v8H8z',
  grid: 'M4 4h16v16H4zm5 0v16m6-16v16M4 9h16M4 15h16',
  axes: 'M6 3v15h15M4 5l2-2 2 2m11 11 2 2-2 2',
  settings: 'M4 6h16M4 12h16M4 18h16M9 4v4m6 2v4m-6 2v4',
  sidebar: 'M4 5h16v14H4zm11 0v14',
  tools: 'M4 6h6m4 0h6M4 12h10m4 0h2M4 18h3m4 0h9',
  objects: 'm3 8 9-5 9 5-9 5zm0 4 9 5 9-5M3 16l9 5 9-5',
  chevron: 'm9 5 7 7-7 7',
  search: 'M15 10a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-1 4 5 5',
} as const

export type StudioIconName = keyof typeof paths

export function StudioIcon({ name }: { name: StudioIconName }) {
  return <svg className="v2-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={name === 'point' ? 5 : 1.8} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}
