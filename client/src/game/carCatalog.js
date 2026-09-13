export const CAR_CATALOG = [
  {
    id: 'apex_supercar',
    type: 'SUPERCAR',
    name: 'Apex Supercar GT',
    color: '#dc2626', // Crimson Red
    secondaryColor: '#450a0a',
    desc: 'Ultra-low aerodynamic track missile with wide rear haunches and active wing',
    speed: 98,
    accel: 92,
    handling: 95
  },
  {
    id: 'solar_hypercar',
    type: 'HYPERCAR',
    name: 'Solar Hypercar Prototype',
    color: '#eab308', // Solar Sunset Gold
    secondaryColor: '#422006',
    desc: 'Radical endurance racer with dorsal fin, side pods and rear diffuser',
    speed: 97,
    accel: 93,
    handling: 94
  },
  {
    id: 'formula_pro',
    type: 'FORMULA',
    name: 'Apex Formula Pro',
    color: '#00f0ff', // Electric Cyan
    secondaryColor: '#003366',
    desc: 'Championship open-wheel racer with ground-effect aero, front wing and halo cockpit',
    speed: 99,
    accel: 98,
    handling: 98
  },
  {
    id: 'speedster_gt',
    type: 'COUPE',
    name: 'GT Sports Coupe',
    color: '#0f172a', // Midnight Black
    secondaryColor: '#00f0ff',
    desc: 'Sleek aerodynamic grand tourer with carbon aero kit and alloy rims',
    speed: 95,
    accel: 93,
    handling: 94
  },
  {
    id: 'titan_muscle',
    type: 'MUSCLE',
    name: 'V8 Muscle GT',
    color: '#1d4ed8', // Royal Electric Blue
    secondaryColor: '#172554',
    desc: 'Wide-body American muscle with aggressive front splitter and hood scoop',
    speed: 94,
    accel: 97,
    handling: 87
  },
  {
    id: 'falcon_sedan',
    type: 'SEDAN',
    name: 'Performance Sedan V6',
    color: '#f8fafc', // Pearl White
    secondaryColor: '#1e293b',
    desc: '4-door executive sports saloon with twin turbo V6 and rear spoiler',
    speed: 92,
    accel: 96,
    handling: 91
  },
  {
    id: 'thar_suv',
    type: 'SUV',
    name: 'Thar 4x4 Off-Road Beast',
    color: '#1c1917', // Napoli Black
    secondaryColor: '#dc2626',
    desc: 'Rugged Indian 4x4 icon with high stance, wide wheel arches and tailgate spare wheel',
    speed: 93,
    accel: 95,
    handling: 90
  },
  {
    id: 'hot_hatch',
    type: 'HATCH',
    name: 'Turbo Drift Hot Hatch',
    color: '#059669', // Emerald Green
    secondaryColor: '#064e3b',
    desc: 'Agile rally corner-carver with roof wing, canards and sport diffuser',
    speed: 91,
    accel: 96,
    handling: 96
  }
];

export const TRACK_CATALOG = [
  {
    id: 'GRAND_PRIX',
    name: 'Silverstone Grand Prix',
    subtitle: 'Championship Circuit',
    tag: 'PRO GP',
    desc: 'Professional European Grand Prix circuit with 300m start runway, manicured green runoffs, FIA curbs, and high-speed sweeper corners.',
    lengthKm: '3.8 KM',
    corners: '14 TURNS',
    theme: 'DAYLIGHT'
  },
  {
    id: 'COASTAL',
    name: 'Coastal Expressway',
    subtitle: 'Marine Drive Highway',
    tag: 'SCENIC COAST',
    desc: 'Scenic seaside speedway along an azure ocean with golden sunset lighting, palm runoffs, and sweeping high-speed coastal bends.',
    lengthKm: '4.2 KM',
    corners: '11 TURNS',
    theme: 'SUNSET'
  },
  {
    id: 'ALPHA_RACING',
    name: 'Alpha Championship Arena',
    subtitle: 'Futuristic Pro Arena',
    tag: 'ALPHA PRO',
    desc: 'Premium dusk championship circuit with illuminated neon apex kerbs, stadium floodlights, technical chicane sequence, and grandstands.',
    lengthKm: '4.5 KM',
    corners: '16 TURNS',
    theme: 'DUSK'
  }
];
