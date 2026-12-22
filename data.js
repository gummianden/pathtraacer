// Static data for the studio: material catalog, textures, ambience props, HDRIs, gobos and help texts.

// linear RGB (as published by physicallybased.info) to an sRGB hex string
export function lin(rgb) {
	const enc = c => { c = Math.min(1, Math.max(0, c)); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; };
	return '#' + rgb.map(c => Math.round(enc(c) * 255).toString(16).padStart(2, '0')).join('');
}

export const HDRIS = [
	{ id: 'studio_small_09', name: 'Soft studio' },
	{ id: 'photo_studio_loft_hall', name: 'Loft studio' },
	{ id: 'brown_photostudio_02', name: 'Warm studio' },
	{ id: 'studio_kominka_02', name: 'Wood studio' },
	{ id: 'venice_sunset', name: 'Sunset' },
	{ id: 'kloofendal_48d_partly_cloudy_puresky', name: 'Open sky' },
];

export const BASE_MAT = {
	color: '#808080', metalness: 0, roughness: 0.5, ior: 1.5, opacity: 1,
	specularIntensity: 1, specularColor: '#ffffff',
	transmission: 0, thickness: 5, attenuationColor: '#ffffff', attenuationDistance: 50,
	clearcoat: 0, clearcoatRoughness: 0.05,
	sheen: 0, sheenRoughness: 0.5, sheenColor: '#ffffff',
	iridescence: 0, iridescenceIOR: 1.3, filmThickness: 400,
	emissive: '#000000', emissiveIntensity: 1,
	layerOn: false, layerH: 0.2, layerStrength: 1,
	tex: '', texScale: 300, texRot: 0, normalScale: 1, layers: [], texRes: 2048,
};

// PBR texture sets (Poly Haven, CC0), 1k: diff.jpg, nor.jpg (OpenGL), rough.jpg
export const TEXSETS = {
	concrete_floor_02: 'Concrete floor',
	painted_concrete: 'Painted concrete',
	grey_plaster: 'Grey plaster',
	terrazzo_tiles: 'Terrazzo',
	oak_veneer_01: 'Oak veneer',
	american_walnut_veneer: 'Walnut veneer',
	marble_01: 'Marble',
	brown_leather: 'Brown leather',
	leather_white: 'White leather',
	denim_fabric: 'Denim',
	hessian_230: 'Hessian / linen',
	knitted_fleece: 'Knitted wool',
	rubber_tiles: 'Rubber mat',
};

// IOR at ~589 nm. Plastics: refractiveindex.info / polymer handbook values; metals and
// dielectrics with published data: physicallybased.info (linear base colour, F82 tint).
// Metals ignore IOR (their reflectance is the base colour); rough, opaque materials barely depend on it.
const M = (group, name, p) => ({ group, name, p });
export const CATALOG = [
	// 3D printing and plastics
	M('3D print & plastic', 'PLA matte black', { color: '#1e1f22', roughness: 0.55, ior: 1.46, sheen: 0.12, sheenColor: '#6a6d73', layerOn: true }),
	M('3D print & plastic', 'PLA white', { color: '#e8e6e1', roughness: 0.5, ior: 1.46, layerOn: true }),
	M('3D print & plastic', 'PLA silk gold', { color: '#cf9e45', metalness: 0.5, roughness: 0.25, ior: 1.46, clearcoat: 0.35, clearcoatRoughness: 0.12, layerOn: true }),
	M('3D print & plastic', 'PETG black', { color: '#1d1f23', roughness: 0.3, ior: 1.57, layerOn: true }),
	M('3D print & plastic', 'PETG orange', { color: '#d9480f', roughness: 0.3, ior: 1.57, layerOn: true }),
	M('3D print & plastic', 'PETG clear', { color: '#ffffff', roughness: 0.08, ior: 1.57, transmission: 1, thickness: 8, attenuationColor: '#d9ecff', attenuationDistance: 80, layerOn: true, layerStrength: 0.5 }),
	M('3D print & plastic', 'PETG tinted blue', { color: '#cfe2ff', roughness: 0.12, ior: 1.57, transmission: 1, thickness: 10, attenuationColor: '#3d86f2', attenuationDistance: 45, layerOn: true, layerStrength: 0.5 }),
	M('3D print & plastic', 'ABS grey', { color: '#6d7076', roughness: 0.45, ior: 1.54, layerOn: true }),
	M('3D print & plastic', 'ASA white', { color: '#ecebe6', roughness: 0.6, ior: 1.54, layerOn: true }),
	M('3D print & plastic', 'Nylon PA12 (SLS)', { color: '#d8d6d0', roughness: 0.85, ior: 1.53, sheen: 0.25, sheenRoughness: 0.6, sheenColor: '#ffffff' }),
	M('3D print & plastic', 'Carbon nylon (PA-CF)', { color: '#2a2b2e', roughness: 0.8, ior: 1.53, sheen: 0.45, sheenRoughness: 0.55, sheenColor: '#5d6168', layerOn: true }),
	M('3D print & plastic', 'TPU black', { color: '#202022', roughness: 0.7, ior: 1.5, specularIntensity: 0.7, layerOn: true }),
	M('3D print & plastic', 'Resin grey (SLA)', { color: '#8b8e93', roughness: 0.3, ior: 1.55, layerOn: true, layerH: 0.05, layerStrength: 0.4 }),
	M('3D print & plastic', 'Gloss plastic white', { color: '#f1f0ec', roughness: 0.12, ior: 1.54 }),
	M('3D print & plastic', 'Soft-touch black', { color: '#18191b', roughness: 0.85, ior: 1.5, sheen: 0.3, sheenRoughness: 0.7, sheenColor: '#55585e' }),
	M('3D print & plastic', 'Polypropylene white', { color: '#e9e7e2', roughness: 0.4, ior: 1.492 }),
	M('3D print & plastic', 'Acrylic clear (PMMA)', { color: '#ffffff', roughness: 0.02, ior: 1.4905, transmission: 1, thickness: 6 }),
	M('3D print & plastic', 'Polycarbonate clear', { color: '#ffffff', roughness: 0.02, ior: 1.5848, transmission: 1, thickness: 4 }),
	M('3D print & plastic', 'Silicone', { color: '#c9ccd1', roughness: 0.5, ior: 1.41, sheen: 0.2 }),
	M('3D print & plastic', 'Rubber', { color: lin([0.023, 0.023, 0.023]), roughness: 0.75, ior: 1.52 }),
	// metals: base colour and edge tint from physicallybased.info
	M('Metal', 'Aluminium polished', { color: lin([0.916, 0.923, 0.924]), specularColor: lin([0.989, 0.989, 0.972]), metalness: 1, roughness: 0.06 }),
	M('Metal', 'Aluminium brushed', { color: lin([0.916, 0.923, 0.924]), specularColor: lin([0.989, 0.989, 0.972]), metalness: 1, roughness: 0.32 }),
	M('Metal', 'Aluminium anodised black', { color: '#2a2b2e', metalness: 1, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
	M('Metal', 'Stainless steel', { color: lin([0.669, 0.639, 0.598]), specularColor: lin([0.804, 0.791, 0.714]), metalness: 1, roughness: 0.22 }),
	M('Metal', 'Chrome', { color: lin([0.654, 0.685, 0.701]), specularColor: lin([0.591, 0.675, 0.703]), metalness: 1, roughness: 0.03 }),
	M('Metal', 'Gold', { color: lin([1.0, 0.773, 0.307]), specularColor: lin([1.0, 0.985, 0.523]), metalness: 1, roughness: 0.12 }),
	M('Metal', 'Brass', { color: lin([0.91, 0.778, 0.423]), specularColor: lin([0.995, 0.974, 0.747]), metalness: 1, roughness: 0.18 }),
	M('Metal', 'Copper', { color: lin([0.932, 0.623, 0.522]), specularColor: lin([0.999, 0.9, 0.744]), metalness: 1, roughness: 0.18 }),
	M('Metal', 'Silver', { color: lin([0.991, 0.985, 0.974]), metalness: 1, roughness: 0.08 }),
	M('Metal', 'Titanium', { color: lin([0.441, 0.4, 0.361]), specularColor: lin([0.67, 0.641, 0.52]), metalness: 1, roughness: 0.3 }),
	M('Metal', 'Raw iron', { color: lin([0.53, 0.513, 0.494]), specularColor: lin([0.612, 0.541, 0.422]), metalness: 1, roughness: 0.55 }),
	M('Metal', 'Nickel', { color: lin([0.697, 0.641, 0.563]), specularColor: lin([0.855, 0.805, 0.675]), metalness: 1, roughness: 0.15 }),
	// glass, crystal and liquids
	M('Glass & crystal', 'Glass', { color: '#ffffff', roughness: 0, ior: 1.52, transmission: 1, thickness: 5 }),
	M('Glass & crystal', 'Frosted glass', { color: '#ffffff', roughness: 0.35, ior: 1.52, transmission: 1, thickness: 5 }),
	M('Glass & crystal', 'Green bottle glass', { color: '#ffffff', roughness: 0, ior: 1.52, transmission: 1, thickness: 4, attenuationColor: '#3f8a4a', attenuationDistance: 25 }),
	M('Glass & crystal', 'Water', { color: '#ffffff', roughness: 0, ior: 1.3325, transmission: 1, thickness: 20 }),
	M('Glass & crystal', 'Ice', { color: '#ffffff', roughness: 0.12, ior: 1.3098, transmission: 1, thickness: 20 }),
	M('Glass & crystal', 'Diamond', { color: '#ffffff', roughness: 0, ior: 2.4168, transmission: 1, thickness: 5 }),
	M('Glass & crystal', 'Sapphire', { color: '#ffffff', roughness: 0, ior: 1.7682, transmission: 1, thickness: 5, attenuationColor: lin([0.67, 0.764, 0.855]), attenuationDistance: 8 }),
	M('Glass & crystal', 'Quartz', { color: '#ffffff', roughness: 0, ior: 1.54, transmission: 1, thickness: 5 }),
	M('Glass & crystal', 'Honey', { color: '#ffffff', roughness: 0, ior: 1.504, transmission: 1, thickness: 20, attenuationColor: lin([0.831, 0.571, 0.037]), attenuationDistance: 12 }),
	// ceramic, stone and building materials
	M('Stone & ceramic', 'Porcelain gloss', { color: lin([0.745, 0.745, 0.723]), roughness: 0.4, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.03 }),
	M('Stone & ceramic', 'Ceramic matte', { color: '#d9d4cc', roughness: 0.75, ior: 1.5 }),
	M('Stone & ceramic', 'Concrete (plain)', { color: lin([0.51, 0.51, 0.51]), roughness: 0.85, ior: 1.5 }),
	M('Stone & ceramic', 'Concrete floor', { color: '#ffffff', roughness: 1, ior: 1.5, tex: 'concrete_floor_02', texScale: 600 }),
	M('Stone & ceramic', 'Painted concrete', { color: '#ffffff', roughness: 1, ior: 1.5, tex: 'painted_concrete', texScale: 700 }),
	M('Stone & ceramic', 'Grey plaster', { color: '#ffffff', roughness: 1, ior: 1.5, tex: 'grey_plaster', texScale: 800 }),
	M('Stone & ceramic', 'Terrazzo', { color: '#ffffff', roughness: 0.8, ior: 1.5, tex: 'terrazzo_tiles', texScale: 500, clearcoat: 0.4, clearcoatRoughness: 0.08 }),
	M('Stone & ceramic', 'Marble polished', { color: '#ffffff', roughness: 0.6, ior: 1.486, tex: 'marble_01', texScale: 800, clearcoat: 0.8, clearcoatRoughness: 0.04 }),
	M('Stone & ceramic', 'Rubber mat', { color: '#ffffff', roughness: 1, ior: 1.52, tex: 'rubber_tiles', texScale: 500 }),
	M('Stone & ceramic', 'Grey card 18%', { color: lin([0.18, 0.18, 0.18]), roughness: 0.9, ior: 1.5 }),
	// wood, fabric, leather
	M('Wood & fabric', 'Oak veneer', { color: '#ffffff', roughness: 0.8, ior: 1.5, tex: 'oak_veneer_01', texScale: 600, clearcoat: 0.3, clearcoatRoughness: 0.18 }),
	M('Wood & fabric', 'Walnut veneer', { color: '#ffffff', roughness: 0.8, ior: 1.5, tex: 'american_walnut_veneer', texScale: 600, clearcoat: 0.45, clearcoatRoughness: 0.12 }),
	M('Wood & fabric', 'Brown leather', { color: '#ffffff', roughness: 1, ior: 1.5, tex: 'brown_leather', texScale: 250, sheen: 0.2, sheenRoughness: 0.5 }),
	M('Wood & fabric', 'White leather', { color: '#ffffff', roughness: 1, ior: 1.5, tex: 'leather_white', texScale: 250, sheen: 0.2, sheenRoughness: 0.5 }),
	M('Wood & fabric', 'Denim', { color: '#ffffff', roughness: 1, ior: 1.5, tex: 'denim_fabric', texScale: 120, sheen: 1, sheenRoughness: 0.6, sheenColor: '#9fb3d6' }),
	M('Wood & fabric', 'Linen', { color: '#ffffff', roughness: 1, ior: 1.5, tex: 'hessian_230', texScale: 120, sheen: 0.8, sheenRoughness: 0.7, sheenColor: '#e8dcc5' }),
	M('Wood & fabric', 'Knitted wool', { color: '#ffffff', roughness: 1, ior: 1.55, tex: 'knitted_fleece', texScale: 100, sheen: 1, sheenRoughness: 0.8, sheenColor: '#f0ece6' }),
	M('Wood & fabric', 'Felt grey', { color: '#6f7176', roughness: 1, ior: 1.55, sheen: 1, sheenRoughness: 0.85, sheenColor: '#b9bcc2' }),
	M('Wood & fabric', 'Paper', { color: lin([0.794, 0.834, 0.884]), roughness: 0.8, ior: 1.5 }),
	// layered: scanned surfaces with tint, wear and patterns
	M('Layered & worn', 'Carbon fibre', { color: '#ffffff', roughness: 1, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.03, texScale: 120, layers: [['tex:Fabric004', {}]] }),
	M('Layered & worn', 'Brushed aluminium', { color: '#ffffff', metalness: 1, roughness: 1, texScale: 200, layers: [['tex:Metal009', { tint: '#e4e6e9', tintAmt: 0.6 }]] }),
	M('Layered & worn', 'Knurled aluminium', { color: '#ffffff', metalness: 1, roughness: 1, texScale: 60, layers: [['tex:Metal009', { tint: '#dfe2e6', tintAmt: 0.6 }], ['pat:knurl', { bump: 2 }]] }),
	M('Layered & worn', 'Powder coat black', { color: '#ffffff', roughness: 1, ior: 1.5, texScale: 250, layers: [['tex:Metal027', { tint: '#1c1d20', tintAmt: 1 }]] }),
	M('Layered & worn', 'Grained plastic', { color: '#ffffff', roughness: 1, ior: 1.54, texScale: 120, layers: [['tex:Plastic006', { tint: '#2a2c30', tintAmt: 1 }]] }),
	M('Layered & worn', 'Matte plastic', { color: '#ffffff', roughness: 1, ior: 1.54, texScale: 300, layers: [['tex:Plastic010', { tint: '#c8cbd0', tintAmt: 1 }]] }),
	M('Layered & worn', 'Smooth plastic', { color: '#ffffff', roughness: 1, ior: 1.54, texScale: 300, layers: [['tex:Plastic013A', { tint: '#f1f0ec', tintAmt: 1 }]] }),
	M('Layered & worn', 'Textured rubber', { color: '#ffffff', roughness: 1, ior: 1.52, texScale: 150, layers: [['tex:Rubber004', { tint: '#1e1e1f', tintAmt: 1 }]] }),
	M('Layered & worn', 'Used black plastic', { color: '#ffffff', roughness: 1, ior: 1.54, texScale: 300, layers: [['tex:Plastic006', { tint: '#202226', tintAmt: 1, tiles: 3 }], ['wear:Scratches005', { opacity: 0.5 }], ['wear:Fingerprints005', {}]] }),
	M('Layered & worn', 'Worn aluminium', { color: '#ffffff', metalness: 1, roughness: 1, texScale: 300, layers: [['tex:Metal009', { tint: '#dcdfe3', tintAmt: 0.6, tiles: 2 }], ['wear:Scratches002', { colorOn: false, rough: 0.3 }], ['wear:Smear002', { opacity: 0.5 }]] }),
	M('Layered & worn', 'Dusty gloss ceramic', { color: '#ece8e1', roughness: 0.15, ior: 1.5, clearcoat: 0.6, texScale: 400, layers: [['wear:SurfaceImperfections014', { opacity: 0.6 }], ['wear:Fingerprints001', { opacity: 0.4 }]] }),
	M('Layered & worn', 'Scuffed PLA', { color: '#2a2b2e', roughness: 0.5, ior: 1.46, texScale: 250, layers: [['wear:Scratches003', { opacity: 0.6, color: '#8d9097' }], ['pat:grain', { bump: 0.3, opacity: 0.6 }]] }),
	// paint and special
	M('Paint & special', 'Car paint red', { color: '#9e0f12', metalness: 0.45, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.02 }),
	M('Paint & special', 'Gloss paint white', { color: '#f2f1ee', roughness: 0.45, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.04 }),
	M('Paint & special', 'Matte paint', { color: '#5b6b63', roughness: 0.9, ior: 1.5 }),
	M('Paint & special', 'Pearl', { color: lin([0.8, 0.75, 0.7]), roughness: 0.35, ior: 1.68, iridescence: 0.6, iridescenceIOR: 2, filmThickness: 500 }),
	M('Paint & special', 'Iridescent coat', { color: '#18181a', metalness: 0.85, roughness: 0.18, iridescence: 1, iridescenceIOR: 1.8, filmThickness: 650 }),
	M('Paint & special', 'Glow orange', { color: '#111111', roughness: 0.4, emissive: '#ff6a2b', emissiveIntensity: 4 }),
	M('Paint & special', 'Studio black', { color: '#111214', roughness: 0.8, ior: 1.5, specularIntensity: 0.6 }),
	M('Paint & special', 'Studio grey', { color: '#5d6066', roughness: 0.85, ior: 1.5, specularIntensity: 0.5 }),
	M('Paint & special', 'Studio white', { color: '#f2f1ee', roughness: 0.85, ior: 1.5, specularIntensity: 0.5 }),
];

export const MAT_UI = [
	['Surface', [
		['color', 'Base colour', 'color', 'Diffuse colour, or the reflection colour for metals. Multiplies the texture when one is used.'],
		['metalness', 'Metallic', 0, 1, 0.01, '0 for plastics, stone and wood, 1 for bare metal. Values in between are for blends like silk filament.'],
		['roughness', 'Roughness', 0, 1, 0.01, 'Micro-surface roughness. 0 is a mirror, 1 is fully matte. Scales the roughness texture when one is used.'],
		['ior', 'IOR', 1, 2.5, 0.001, 'Index of refraction. Sets how strongly a dielectric reflects at normal incidence and how much glass bends light. Water 1.333, glass 1.52, PETG 1.57, diamond 2.42.'],
		['opacity', 'Alpha', 0, 1, 0.01, 'Cut-out transparency. For glass, use Transmission instead.'],
	], true],
	['Specular', [
		['specularIntensity', 'IOR level', 0, 1, 0.01, 'Scales the dielectric reflection, like Blender’s IOR Level. 1 is physically correct.'],
		['specularColor', 'Tint', 'color', 'Tints the reflection. For metals this is the edge tint (F82).'],
	]],
	['Transmission', [
		['transmission', 'Weight', 0, 1, 0.01, 'How much light passes through, as in glass or clear plastic.'],
		['thickness', 'Thickness mm', 0, 50, 0.1, 'Wall thickness used for refraction in the live preview. The path tracer uses the real geometry.'],
		['attenuationColor', 'Absorption', 'color', 'Colour the material takes on as light travels through it.'],
		['attenuationDistance', 'Absorb dist. mm', 1, 500, 1, 'Distance in millimetres over which light reaches the absorption colour. Smaller is more deeply tinted.'],
	]],
	['Coat', [
		['clearcoat', 'Weight', 0, 1, 0.01, 'A clear lacquer layer on top, as on car paint, glazed ceramic or varnished wood.'],
		['clearcoatRoughness', 'Roughness', 0, 1, 0.01, 'Roughness of the coat layer.'],
	]],
	['Sheen', [
		['sheen', 'Weight', 0, 1, 0.01, 'Soft rim highlight of fabrics and velvety surfaces.'],
		['sheenRoughness', 'Roughness', 0, 1, 0.01, 'How spread out the sheen is.'],
		['sheenColor', 'Tint', 'color', 'Colour of the sheen.'],
	]],
	['Thin film', [
		['iridescence', 'Weight', 0, 1, 0.01, 'Soap-bubble or oil-film colours.'],
		['iridescenceIOR', 'IOR', 1, 2.33, 0.01, 'Refractive index of the film.'],
		['filmThickness', 'Thickness nm', 100, 1200, 10, 'Film thickness in nanometres. Changes which colours appear.'],
	]],
	['Emission', [
		['emissive', 'Colour', 'color', 'Colour of light the surface gives off.'],
		['emissiveIntensity', 'Strength', 0, 20, 0.1, 'Brightness of the emission. It lights the scene in the path tracer.'],
	]],
	['3D-print surface', [
		['layerOn', 'Layer lines', 'toggle', 'Adds fine print layer lines as a normal map, following the print direction of each part.'],
		['layerH', 'Layer height mm', 0.05, 0.4, 0.01, 'Distance between layer lines.'],
		['layerStrength', 'Line depth', 0, 3, 0.05, 'How deep the layer lines look.'],
	]],
];

// Poly Haven models (CC0), metres in the files. slot = [x, z, turn°] in millimetres around the product.
export const AMBIENCE = [
	{ id: 'potted_plant_04', name: 'Succulent in pot', slot: [-210, -170, 20] },
	{ id: 'potted_plant_02', name: 'Leafy plant', slot: [430, -470, -30] },
	{ id: 'anthurium_botany_01', name: 'Anthurium', slot: [-560, -560, 40] },
	{ id: 'book_encyclopedia_set_01', name: 'Book set', slot: [190, -170, -20] },
	{ id: 'binder_notebook', name: 'Notebook', slot: [170, 150, 25] },
	{ id: 'ceramic_vase_02', name: 'Ceramic vase', slot: [-150, -360, 0] },
	{ id: 'brass_vase_01', name: 'Brass vase', slot: [330, -360, 0] },
	{ id: 'Camera_01', name: 'Film camera', slot: [-230, 110, -35] },
	{ id: 'alarm_clock_01', name: 'Alarm clock', slot: [130, -40, -25] },
	{ id: 'food_apple_01', name: 'Apple', slot: [-110, 90, 0] },
	{ id: 'wooden_bowl_02', name: 'Wooden bowl', slot: [60, 170, 0] },
];

export const PRIMS = [
	['sphere', 'Sphere'], ['cube', 'Rounded cube'], ['cylinder', 'Cylinder'], ['torus', 'Torus'],
	['podium', 'Round podium'], ['block', 'Square plinth'], ['arch', 'Arch'], ['panel', 'Backdrop panel'],
];
