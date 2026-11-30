import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centeredFreeformRect, centeredGridPlacement } from '../www/fhem-cms/js/widget-placement.js';

test('new freeform widgets retain their dimensions at the canvas center', () => {
  assert.deepEqual(centeredFreeformRect({x:0,y:0,w:240,h:140,z:1}, {width:1280,height:800}),
    {x:520,y:330,w:240,h:140,z:1});
  assert.deepEqual(centeredFreeformRect({x:0,y:0,w:200,h:140,z:1}, {width:200,height:200}),
    {x:0,y:30,w:200,h:140,z:1});
});

test('new grid widgets start near the center without moving existing widgets', () => {
  const navigation = {col:1,row:1,w:12,h:1};
  const grid = {col:1,row:2,w:4,h:3};
  const centered = centeredGridPlacement(grid,12,navigation,[],{width:1200,height:800});
  assert.deepEqual(centered, {col:5,row:4,w:4,h:3});
  const widget = {grid:centered};
  const next = centeredGridPlacement(grid,12,navigation,[widget],{width:1200,height:800});
  assert(next.col + next.w <= centered.col || centered.col + centered.w <= next.col
    || next.row + next.h <= centered.row || centered.row + centered.h <= next.row);
  assert.deepEqual(widget.grid, centered);
});
