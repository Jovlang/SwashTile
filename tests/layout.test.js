import {calculateLayout, clampMasterRatio} from '../layout.js';

const area = {x: -1001, y: 24, width: 1001, height: 773};

function equal(actual, expected, description) {
    if (JSON.stringify(actual) !== JSON.stringify(expected))
        throw new Error(`${description}\nExpected ${JSON.stringify(expected)}\nGot ${JSON.stringify(actual)}`);
    print(`ok - ${description}`);
}

equal(calculateLayout(area, 0), [], 'An empty workspace has no tiles');
equal(calculateLayout(area, 1), [area], 'A single window fills the work area');
equal(calculateLayout(area, 4), [
    {x: -1001, y: 24, width: 601, height: 773},
    {x: -400, y: 24, width: 400, height: 257},
    {x: -400, y: 281, width: 400, height: 258},
    {x: -400, y: 539, width: 400, height: 258},
], 'Master and stack cover odd dimensions with no gaps');
equal(calculateLayout(area, 4, 0.6, false, 2), [
    {x: -1001, y: 24, width: 599, height: 773},
    {x: -400, y: 24, width: 400, height: 256},
    {x: -400, y: 282, width: 400, height: 256},
    {x: -400, y: 540, width: 400, height: 257},
], 'A 2 px gap separates columns and stack rows on an odd-sized work area');
equal(calculateLayout(area, 1, 0.6, false, 2), [area], 'Gaps give a single window no inset');
equal(calculateLayout(area, 3, 0.6, true, 2), [area, area, area], 'Gaps give monocle no inset');
equal(calculateLayout(area, 2, 0.5)[0].width, 501, 'The master ratio changes the split');
equal(calculateLayout(area, 2, 0)[0].width, 200, 'Master width has a lower bound');
equal(calculateLayout(area, 2, 1)[0].width, 801, 'Master width has an upper bound');
equal(clampMasterRatio(0.95), 0.8, 'Workspace ratio is capped');
equal(calculateLayout(area, 3, 0.6, true), [area, area, area], 'Monocle fills the work area for every window');
equal(calculateLayout({...area, height: 0}, 2), [], 'An empty work area produces no rectangles');
const tiny = {x: 0, y: 0, width: 5, height: 1};
equal(calculateLayout(tiny, 3), [tiny, tiny, tiny], 'Crowded work areas keep all tiles positive');
equal(calculateLayout({...tiny, width: 3, height: 2}, 3, 0.6, false, 2), [
    {x: 0, y: 0, width: 2, height: 2},
    {x: 2, y: 0, width: 1, height: 1},
    {x: 2, y: 1, width: 1, height: 1},
], 'Gaps are omitted when there is only enough space for the tiles');
