import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeWidgetTree, resizeWidgetTree } from '../www/fhem-cms/js/widget-tree-placement.js';
import { createWidgetTree } from '../www/fhem-cms/js/widget-tree.js';
import { compactWidgetSiblings, displaceWidgetSiblings } from '../www/fhem-cms/js/widget-tree-drag.js';

const rect = (x, y, w = 100, h = 100) => ({x,y,w,h});
const grid = (col, row, w = 2, h = 2) => ({col,row,w,h});
const config = () => ({
  schemaVersion:7,
  settings:{layoutMode:'grid',gridColumns:12},
  navigation:{orientation:'horizontal',grid:grid(1,1,12,1)},
  pages:[{id:'p',title:'Seite',layoutMode:'freeform',
    canvas:{width:1000,height:800,scaling:'width',snapGrid:5,mobileBehavior:'stack'},
    widgets:[
      {id:'container',type:'fhem-container',rect:rect(100,100,300,300)},
      {id:'inner',type:'fhem-container',rect:rect(0,0),placement:{parent:'container',slot:'content',order:0}},
      {id:'a',type:'text',html:'A',rect:rect(0,0),placement:{parent:'container',slot:'content',order:1,size:{width:6,height:120}}},
      {id:'b',type:'text',html:'B',rect:rect(0,0),placement:{parent:'container',slot:'content',order:2}},
      {id:'leaf',type:'text',html:'inner',rect:rect(0,0),placement:{parent:'inner',slot:'content'}},
      {id:'root',type:'text',html:'root',rect:rect(500,100)},
    ]}],
});
const placement = (data, id) => data.pages[0].widgets.find(widget => widget.id === id).placement;

test('container siblings make room above or below the dragged widget', () => {
  const first = {id:'image1',x:0,y:0,width:237,height:440};
  const chart = {id:'chart',x:0,y:452,width:586,height:354};
  const text = {id:'text',x:0,y:818,width:586,height:399};
  const below = displaceWidgetSiblings({x:249,y:500,width:287,height:338}, [first,chart,text],12);
  assert.equal(below[0].y, 0);
  assert.equal(below[1].y, 850);
  assert.equal(below[2].y, 1216);
  const past = displaceWidgetSiblings({x:249,y:900,width:287,height:338}, [first,chart,text],12);
  assert.equal(past[0].y, 0);
  assert.equal(past[1].y, 452);
  assert.equal(past[2].y, 1250);
  const swaps = displaceWidgetSiblings({x:0,y:590,width:100,height:100},
    [{id:'other',x:0,y:500,width:100,height:100}],12);
  assert.equal(swaps[0].y, 478);
  const upward = displaceWidgetSiblings({x:0,y:100,width:586,height:354}, [first],12);
  assert.equal(upward[0].y, 466);
  assert.throws(() => displaceWidgetSiblings({x:0,y:1000,width:100,height:2000},
    [{id:'too-big',x:0,y:0,width:100,height:2000}],12), /Nicht genug Platz/);
});

test('removing a child compacts only affected columns and saves source positions atomically', () => {
  const removed = {x:0,y:0,width:100,height:100};
  const siblings = [
    {id:'a',x:0,y:112,width:100,height:100,size:{width:6,height:100}},
    {id:'b',x:110,y:112,width:100,height:100,size:{width:6,height:100}},
  ];
  const result = compactWidgetSiblings(removed,siblings,12);
  assert.equal(result.find(item => item.id === 'a').y,0);
  assert.equal(result.find(item => item.id === 'b').y,112);
  const original = config();
  const before = structuredClone(original);
  const changed = placeWidgetTree(original,'p','a',{
    rect:rect(700,500), sourceSiblings:[{id:'b',position:{x:0,y:0},size:{width:6,height:100}}],
  });
  assert.deepEqual(placement(changed,'b').position,{x:0,y:0});
  assert.equal(placement(changed,'a').parent,undefined);
  assert.deepEqual(original,before);
  assert.throws(() => placeWidgetTree(original,'p','a',{
    rect:rect(700,500), sourceSiblings:[{id:'leaf',position:{x:0,y:0},size:{width:6,height:100}}],
  }), /benachbartes/);
  assert.deepEqual(original,before);
});

test('free slot positions are validated, preserved and reset atomically', () => {
  const original = config();
  const before = structuredClone(original);
  const positioned = placeWidgetTree(original, 'p', 'a', {position:{x:37,y:250},size:{width:4,height:180}});
  assert.deepEqual(placement(positioned, 'a').position, {x:37,y:250});
  assert.deepEqual(placement(positioned, 'a').size, {width:4,height:180});
  const resized = resizeWidgetTree(positioned, 'p', 'a', {width:6,height:200});
  assert.deepEqual(placement(resized, 'a').position, {x:37,y:250});
  const reordered = placeWidgetTree(resized, 'p', 'a', {parent:'container',slot:'content',index:0});
  assert.deepEqual(placement(reordered, 'a').position, {x:37,y:250});
  const switched = placeWidgetTree(reordered, 'p', 'a', {parent:'container',slot:'footer',index:0});
  assert.equal(placement(switched, 'a').position, undefined);
  const reset = placeWidgetTree(positioned, 'p', 'a', {position:null});
  assert.equal(placement(reset, 'a').position, undefined);
  assert.deepEqual(placement(reset, 'a').size, {width:4,height:180});
  for (const position of [{x:-1,y:0},{x:0,y:2001},{x:0.5,y:1},{x:'1',y:0},{x:1,y:0,z:1}]) {
    assert.throws(() => placeWidgetTree(original,'p','a',{position,size:{width:4,height:180}}), /Zuordnung/);
  }
  assert.throws(() => placeWidgetTree(original,'p','root',{position:{x:1,y:1},size:{width:4,height:180}}), /Inhaltsfläche/);
  assert.deepEqual(original, before);
});

test('resizing validates an independent candidate without changing hierarchy or source', () => {
  const original = config();
  const before = structuredClone(original);
  const resized = resizeWidgetTree(original, 'p', 'a', {width:4,height:180});
  assert.deepEqual(placement(resized, 'a'), {...placement(original, 'a'),size:{width:4,height:180}});
  assert.deepEqual(original, before);
  for (const size of [{width:0,height:180}, {width:13,height:180}, {width:4,height:39},
    {width:4,height:2001}, {width:4.5,height:180}, {width:4,height:180,extra:1}]) {
    assert.throws(() => resizeWidgetTree(original, 'p', 'a', size), /Zuordnung/);
  }
  assert.throws(() => resizeWidgetTree(original, 'p', 'root', {width:4,height:180}), /Inhaltsfläche/);
  assert.deepEqual(original, before);
});

test('displaced siblings are saved atomically and must belong to the same slot', () => {
  const original = config();
  const before = structuredClone(original);
  const target = {position:{x:10,y:100},size:{width:6,height:120},
    siblings:[{id:'b',position:{x:10,y:232},size:{width:6,height:120}}]};
  const result = placeWidgetTree(original,'p','a',target);
  assert.deepEqual(placement(result,'a').position,{x:10,y:100});
  assert.deepEqual(placement(result,'b').position,{x:10,y:232});
  for (const id of ['leaf','root','a','unknown']) {
    assert.throws(() => placeWidgetTree(original,'p','a',{...target,siblings:[{...target.siblings[0],id}]}),
      /benachbartes Widget/);
  }
  assert.throws(() => placeWidgetTree(original,'p','a',{...target,siblings:[
    {...target.siblings[0],position:{x:0,y:2001}},
  ]}), /Zuordnung/);
  assert.deepEqual(original,before);
});

test('direct transfer persists destination geometry and sibling displacement atomically', () => {
  const original = config();
  const before = structuredClone(original);
  const target = {parent:'container',slot:'content',index:3,position:{x:10,y:100},
    size:{width:4,height:100},
    siblings:[{id:'a',position:{x:10,y:212},size:{width:6,height:120}}]};
  const moved = placeWidgetTree(original,'p','root',target);
  assert.deepEqual(placement(moved,'root').position,target.position);
  assert.deepEqual(placement(moved,'a').position,target.siblings[0].position);
  for (const id of ['leaf','root','unknown']) {
    assert.throws(() => placeWidgetTree(original,'p','root',{...target,siblings:[{...target.siblings[0],id}]}),
      /benachbartes Widget/);
  }
  assert.throws(() => placeWidgetTree(original,'p','root',{...target,position:{x:0,y:2001}}), /Zuordnung/);
  assert.deepEqual(original,before,'failed and successful attempts do not mutate the source');
});

test('moving and reordering keeps data and descendants without mutating the source', () => {
  const original = config();
  const before = structuredClone(original);
  const moved = placeWidgetTree(original,'p','a',{parent:'container',slot:'content',index:0});
  assert.deepEqual(createWidgetTree(moved.pages[0].widgets).children('container','content')
    .map(node => node.widget.id), ['a','inner','b']);
  assert.deepEqual(placement(moved,'a').size,{width:6,height:120});
  assert.deepEqual(moved.settings,original.settings, 'slot movement does not create shared canvas settings');
  assert.deepEqual(moved.navigation,original.navigation);
  const nested = placeWidgetTree(moved,'p','inner',{parent:'container',slot:'footer',index:0});
  assert.equal(placement(nested,'leaf').parent,'inner');
  assert.equal(placement(nested,'inner').slot,'footer');
  const inserted = placeWidgetTree(nested,'p','root',{parent:'inner',slot:'header',index:0});
  assert.equal(placement(inserted,'root').parent,'inner');
  assert.deepEqual(original,before);
});

test('group membership survives widget placement, and floorplan pages cannot be moved', () => {
  const grouped = config();
  grouped.pages[0].widgets.find(widget => widget.id === 'root').groupId = 'group';
  grouped.pages[0].widgets.find(widget => widget.id === 'a').groupId = 'group';
  const repositioned = placeWidgetTree(grouped,'p','a',{position:{x:10,y:100},size:{width:6,height:120}});
  assert.equal(placement(repositioned,'a').position.y, 100);
  assert.equal(repositioned.pages[0].widgets.find(widget => widget.id === 'a').groupId, 'group');
  const moved = placeWidgetTree(grouped,'p','root',{parent:'container',slot:'content',index:0});
  assert.equal(moved.pages[0].widgets.find(widget => widget.id === 'root').groupId, 'group');
  const pins = config();
  pins.pages[0].renderAsPins = true;
  assert.throws(() => placeWidgetTree(pins,'p','a',{rect:rect(700,500)}), /Grundriss/);
});

test('invalid moves are atomic and freeform extraction accepts overlapping root positions', () => {
  const original = config();
  const before = structuredClone(original);
  assert.throws(() => placeWidgetTree(original,'p','container',{parent:'inner',slot:'content',index:0}), /Teilbaum/);
  assert.throws(() => placeWidgetTree(original,'p','a',{parent:'inner',slot:'unknown',index:0}), /Inhaltsflaeche/);
  assert.throws(() => placeWidgetTree(original,'p','a',{parent:'container',slot:'content',index:5}), /Einfügeposition/);
  const overlapping = placeWidgetTree(original,'p','a',{rect:rect(500,100)});
  assert.deepEqual(overlapping.pages[0].widgets.find(widget => widget.id === 'a').rect,rect(500,100));
  assert.throws(() => placeWidgetTree(original,'p','a',{rect:rect(950,700)}), /Geometrie/);
  const detached = placeWidgetTree(original,'p','a',{rect:rect(700,500)});
  assert.equal(placement(detached,'a').parent,undefined);
  assert.equal(placement(detached,'a').size,undefined);
  assert.deepEqual(original,before);
});

test('grid extraction rejects collisions and accepts a free position', () => {
  const data = config();
  const page = data.pages[0];
  delete page.layoutMode;
  delete page.canvas;
  for (const [index, widget] of page.widgets.entries()) {
    delete widget.rect;
    widget.grid = grid(index === 0 ? 1 : 5, index === 0 ? 2 : 5);
  }
  page.widgets.find(widget => widget.id === 'root').grid = grid(5,2);
  assert.throws(() => placeWidgetTree(data,'p','a',{grid:grid(5,2)}), /überschneidung/);
  const result = placeWidgetTree(data,'p','a',{grid:grid(8,4)});
  assert.deepEqual(result.pages[0].widgets.find(widget => widget.id === 'a').grid,grid(8,4));
});
