// Routes and build entries share one registry. Scene engines own their units and controls.
export const scenes = Object.freeze([
  Object.freeze({ id: "solar-system", name: "太阳系", english: "SOLAR SYSTEM", path: "/solar-system/", icon: "/shared/marks/solar-system.svg", capabilities: ["time", "bodies", "clouds", "labels", "orbits"] }),
  Object.freeze({ id: "black-hole", name: "黑洞", english: "BLACK HOLE", path: "/black-hole/", icon: "/shared/marks/black-hole.svg", capabilities: ["time", "quality", "capture", "cruise"] }),
  Object.freeze({ id: "orion-nebula", name: "猎户座星云", english: "ORION NEBULA", path: "/orion-nebula/", icon: "/shared/marks/orion-nebula.svg", capabilities: ["quality", "capture", "cruise"] }),
  Object.freeze({ id: "whirlpool-galaxy", name: "涡状星系", english: "WHIRLPOOL GALAXY", path: "/whirlpool-galaxy/", icon: "/shared/marks/whirlpool-galaxy.svg", capabilities: ["zoom", "landmarks", "comparison", "share"] }),
  Object.freeze({ id: "pillars-of-creation", name: "创生之柱", english: "PILLARS & TRAPPIST-1", path: "/pillars-of-creation/", icon: "/pillars-of-creation/mark.svg", capabilities: ["bands", "3d", "ruler", "exoplanets", "share"] }),
]);

export const sceneById = (id) => scenes.find(scene => scene.id === id);
