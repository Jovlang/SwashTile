export const DEFAULT_MASTER_RATIO = 0.6;
export const MASTER_RATIO_STEP = 0.05;

export function clampMasterRatio(ratio) {
    return Math.max(0.2, Math.min(0.8, ratio));
}

export function calculateLayout(area, count, masterRatio = DEFAULT_MASTER_RATIO, monocle = false) {
    const {x, y, width, height} = area;
    if (count === 0 || width <= 0 || height <= 0)
        return [];

    // Fall back to overlapping rectangles if a pixel-wide column or row cannot fit.
    if (monocle || count === 1 || width === 1 || count - 1 > height)
        return Array.from({length: count}, () => ({x, y, width, height}));

    const masterWidth = Math.max(1, Math.min(width - 1,
        Math.round(width * clampMasterRatio(masterRatio))));
    const stackCount = count - 1;
    const rectangles = [{x, y, width: masterWidth, height}];

    for (let index = 0; index < stackCount; index++) {
        const top = Math.floor(index * height / stackCount);
        const bottom = Math.floor((index + 1) * height / stackCount);
        rectangles.push({
            x: x + masterWidth,
            y: y + top,
            width: width - masterWidth,
            height: bottom - top,
        });
    }

    return rectangles;
}
