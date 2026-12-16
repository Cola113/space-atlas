// Routes and build entries share one registry. Scene engines own their units and controls.
export const scenes = Object.freeze([
  Object.freeze({ id: "solar-system", name: "太阳系", english: "SOLAR SYSTEM", path: "/solar-system/", icon: "orbit", capabilities: ["time", "bodies", "clouds", "labels", "orbits"] }),
  Object.freeze({ id: "black-hole", name: "黑洞", english: "BLACK HOLE", path: "/black-hole/", icon: "aperture", capabilities: ["time", "quality", "capture", "cruise"] }),
  Object.freeze({ id: "orion-nebula", name: "猎户座星云", english: "ORION NEBULA", path: "/orion-nebula/", icon: "sparkles", capabilities: ["quality", "capture", "cruise"] }),
  Object.freeze({ id: "whirlpool-galaxy", name: "涡状星系", english: "WHIRLPOOL GALAXY", path: "/whirlpool-galaxy/", icon: "spiral", capabilities: ["zoom", "landmarks", "comparison", "share"] }),
  Object.freeze({ id: "pillars-of-creation", name: "创生之柱", english: "PILLARS & TRAPPIST-1", path: "/pillars-of-creation/", icon: "layers", capabilities: ["bands", "3d", "ruler", "exoplanets", "share"] }),
]);

export const sceneById = (id) => scenes.find(scene => scene.id === id);
