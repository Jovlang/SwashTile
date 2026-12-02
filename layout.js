export const DEFAULT_MASTER_RATIO = 0.6;
export const MASTER_RATIO_STEP = 0.05;

export function clampMasterRatio(ratio) {
    return Math.max(0.2, Math.min(0.8, ratio));
}

export function calculateLayout(area, count, masterRatio = DEFAULT_MASTER_RATIO, monocle = false, gap = 0) {
    const {x, y, width, height} = area;
    if (count === 0 || width <= 0 || height <= 0)
        return [];

    // Fall back to overlapping rectangles if a pixel-wide column or row cannot fit.
    if (monocle || count === 1 || width === 1 || count - 1 > height)
        return Array.from({length: count}, () => ({x, y, width, height}));

    const stackCount = count - 1;
    const columnGap = width >= gap + 2 ? gap : 0;
    const rowGap = height >= stackCount + gap * (stackCount - 1) ? gap : 0;
    const tileWidth = width - columnGap;
    const stackHeight = height - rowGap * (stackCount - 1);
    const masterWidth = Math.max(1, Math.min(tileWidth - 1,
        Math.round(tileWidth * clampMasterRatio(masterRatio))));
    const rectangles = [{x, y, width: masterWidth, height}];

    for (let index = 0; index < stackCount; index++) {
        const top = Math.floor(index * stackHeight / stackCount);
        const bottom = Math.floor((index + 1) * stackHeight / stackCount);
        rectangles.push({
            x: x + masterWidth + columnGap,
            y: y + top + index * rowGap,
            width: tileWidth - masterWidth,
            height: bottom - top,
        });
    }

    return rectangles;
}
