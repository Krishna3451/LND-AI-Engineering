export const DEFAULT_WEEKS = 4;
export const MAX_WEEKS = 52;

const blockSizeFor = (weeks) => {
  if (weeks <= 6) return 1;
  if (weeks <= 12) return 2;
  return Math.ceil(weeks / 6);
};

export const planTimeline = (weeks) => {
  const size = blockSizeFor(weeks);
  const blocks = [];
  for (let start = 1; start <= weeks; start += size) {
    const end = Math.min(start + size - 1, weeks);
    blocks.push({ start, end, label: start === end ? `Week ${start}` : `Weeks ${start}-${end}` });
  }
  return blocks;
};

export const paceFor = (weeks) => {
  if (weeks < DEFAULT_WEEKS) return "compressed: only the top High-priority gaps fit, skip nice-to-haves";
  if (weeks <= 8) return "steady: one focused theme per block";
  return "extended: room for depth, a capstone project and interview preparation";
};
