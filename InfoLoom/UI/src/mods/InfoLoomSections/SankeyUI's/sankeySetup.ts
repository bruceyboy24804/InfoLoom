import { Chart } from 'chart.js';
import { SankeyController, Flow } from 'chartjs-chart-sankey';

// chartjs-chart-sankey rebuilds `_nodes` on every parse() call, but Chart.js parses in chunks
// when the flow count grows (parse(0, oldCount) then parse(oldCount, added)). The first chunk's
// flows then reference orphaned node objects, those nodes never receive a colour, and the
// controller paints them with its `?? 'black'` fallback. Always parse the full range so every
// flow shares the same node map.
const proto = SankeyController.prototype as any;
if (!proto.__ilFullParse) {
  const origParse = proto.parse;
  proto.parse = function (this: any, _start: number, _count: number) {
    const len = this.getDataset()?.data?.length ?? 0;
    return origParse.call(this, 0, len);
  };
  proto.__ilFullParse = true;
}

Chart.register(SankeyController, Flow);
