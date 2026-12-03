// Geometry contract shared by the live stage and the dependency-free renderer.
// x/y are percentages of the OUTPUT frame; scale is relative to contained media.
export function getContainedVisualSize(source = {}, frame = {}) {
  const width = Math.max(1, Number(frame.width) || 1);
  const height = Math.max(1, Number(frame.height) || 1);
  const aspect = source.width > 0 && source.height > 0 ? source.width / source.height : 1;
  return aspect >= width / height
    ? {width, height: width / aspect} : {width: height * aspect, height};
}

export function getVisualLayerGeometry(source, frame, transform = {}, fullFrame = false) {
  const box = fullFrame ? frame : getContainedVisualSize(source, frame);
  const scale = transform.scale ?? 1;
  return {
    width: box.width * scale, height: box.height * scale,
    centerX: frame.width * (.5 + (transform.x ?? 0) / 100),
    centerY: frame.height * (.5 + (transform.y ?? 0) / 100),
    rotation: transform.rotation ?? 0, opacity: transform.opacity ?? 1,
  };
}

export function isVideoLayerVisible(segment, visibility = {}) {
  const lane = Number.isInteger(segment.lane) ? segment.lane : Math.max(0, (Number(segment.layer) || 1) - 1);
  return visibility.overlay !== false && visibility[`overlay-${lane}`] !== false && segment.hidden !== true;
}
