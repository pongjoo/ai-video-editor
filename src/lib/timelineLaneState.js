// Shared by timeline interactions and deletion planning; no UI/runtime imports.
export function packTimedSegmentsIntoLanes(segments, { preferredLaneKey = "" } = {}) {
  const lanes = [];
  const orderedSegments = preferredLaneKey
    ? [...segments]
    : [...segments].sort((a, b) => (a.start || 0) - (b.start || 0));
  orderedSegments.forEach((segment) => {
    const laneAccepts = (lane = []) => {
      const start = segment.start || 0;
      const end = start + (segment.duration || 0);
      return lane.every((item) => {
        const itemStart = item.start || 0;
        const itemEnd = itemStart + (item.duration || 0);
        return itemEnd <= start + 0.001 || end <= itemStart + 0.001;
      });
    };
    const preferredLane = preferredLaneKey && Number.isInteger(segment?.[preferredLaneKey])
      ? Math.max(0, segment[preferredLaneKey])
      : -1;
    while (preferredLane >= lanes.length) lanes.push([]);
    const laneIndex = preferredLane >= 0 && laneAccepts(lanes[preferredLane])
      ? preferredLane
      : lanes.findIndex(laneAccepts);
    if (laneIndex >= 0) {
      lanes[laneIndex].push(segment);
      lanes[laneIndex].sort((a, b) => (a.start || 0) - (b.start || 0));
    }
    else lanes.push([segment]);
  });
  return lanes.length ? lanes : [[]];
}

export function getTimedSegmentLaneStateKey(segments, segmentId, track = "audio") {
  const laneIndex = packTimedSegmentsIntoLanes(segments, {
    preferredLaneKey: track === "audio" ? "lane" : "",
  }).findIndex((lane) => (
    lane.some((segment) => String(segment.id) === String(segmentId))
  ));
  return laneIndex >= 0 ? `${track}-${laneIndex}` : track;
}

export function isTimedSegmentLaneVisible(segments, segmentId, visibility, track = "audio") {
  if (visibility?.[track] === false) return false;
  return visibility?.[getTimedSegmentLaneStateKey(segments, segmentId, track)] !== false;
}

export function isTimedSegmentLaneLocked(segments, segmentId, locks, track = "audio") {
  if (locks?.[track] === true) return true;
  return locks?.[getTimedSegmentLaneStateKey(segments, segmentId, track)] === true;
}

export function filterTimedSegmentsByLaneVisibility(segments, visibility, track = "audio") {
  if (visibility?.[track] === false) return [];
  const lanes = packTimedSegmentsIntoLanes(segments, {
    preferredLaneKey: track === "audio" ? "lane" : "",
  });
  return lanes.flatMap((lane, laneIndex) => (
    visibility?.[`${track}-${laneIndex}`] === false ? [] : lane
  ));
}
