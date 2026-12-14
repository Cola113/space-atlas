// Frame the planetary disc rather than the outermost object in the catalogue.
// A newly discovered distant body must not shrink the inner system on screen.
export const MAX_ORBIT_DISTANCE = 1900;

export function overviewFraming(width, height) {
  const aspect = width / height;
  if (width < 560 || (width <= 760 && height > 540 && height <= 701)) {
    const short = height <= 701;
    return {
      bearing: short ? [0.145, 0.422, 1] : [0.218, 0.684, 1],
      distance: short ? 1380 : Math.min(MAX_ORBIT_DISTANCE, Math.max(1330, 1350 * (390 / 844) / aspect)),
      offset: [4, height * (short ? 0.068 : 0.036)],
      bank: short ? 0.080 : 0.172,
    };
  }
  if (aspect <= 1) {
    return {
      bearing: [0.12, 0.865, 1],
      distance: Math.min(MAX_ORBIT_DISTANCE, Math.max(1270, 1090 / aspect)),
      offset: [0, height * 0.025],
      bank: 0.088,
    };
  }
  if (height <= 540) {
    return {
      bearing: [0, 0.43, 1],
      distance: 1080 * Math.max(1, 1.70 / aspect),
      offset: [-32, height * 0.01 + 51.45],
      bank: 0.035,
    };
  }
  return {
    bearing: [0, Math.min(0.624, 0.415 + 0.0013 * (height - 541)), 1],
    distance: Math.max(height < 740 ? 1075 : 964, 1410 / aspect),
    offset: [-Math.max(width * 0.065, Math.min(99, (1320 - width) * 0.25 + 80)),
      height * (height < 740 ? 0.165 : height < 800 ? 0.157 : 0.134)],
    bank: 0.088,
  };
}
