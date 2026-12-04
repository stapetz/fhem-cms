import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { createWidgetTree } from '../www/fhem-cms/js/widget-tree.js';
import { duplicateWidgetSubtree, moveWidgetSubtree, removeWidgetSubtree } from '../www/fhem-cms/js/widget-tree-operations.js';
import { uniqueWidgetCopyId } from '../www/fhem-cms/js/widget-ids.js';
import { Schema5DraftController } from '../www/fhem-cms/js/fcui-schema5-draft.js';

const placement = (parent, slot = 'content', order = 0) => ({parent,slot,order});
const container = (id, parent) => ({id,type:'fhem-container',...(parent ? {placement:placement(parent)} : {})});
const text = (id, parent, extra = {}) => ({id,type:'text',html:`<p>${id}</p>`,
  ...(parent ? {placement:placement(parent)} : {}),...extra});
const fixture = () => [
  text('outside',null,{groupId:'shared'}),
  text('note','inner',{html:'<p>{{Demo:state}} outer inner note</p>',groupId:'shared'}),
  container('outer'),
  text('heading','outer',{placement:placement('outer','header')}),
  container('inner','outer'),
  text('gallery','inner',{type:'fhem-slideshow',source:'selection',
    mediaIds:['a'.repeat(32)+'.png'],responsive:{phonePortrait:{hidden:true,order:2}}}),
  text('reading','inner',{type:'fhem-value',device:'Demo',reading:'temperature',
    visibility:{mode:'collapse',condition:{join:'and',
      rules:[{device:'Demo',reading:'state',operator:'==',value:'on'}]}}}),
  container('other'),
];
const byId = (widgets, id) => widgets.find(widget => widget.id === id);

test('moving an outer container between grid pages preserves subtree and live state', async () => {
  const grid = (col,row,w = 2,h = 2) => ({col,row,w,h});
  const live = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:grid(1,1,12,1)},pages:[
      {id:'one',title:'One',widgets:[
        {id:'outer',type:'fhem-container',grid:grid(1,2,4,3)},
        {id:'inner',type:'fhem-container',grid:grid(1,2),placement:placement('outer')},
        {id:'leaf',type:'text',html:'A',grid:grid(1,2),placement:placement('inner')},
      ]},
      {id:'two',title:'Two',widgets:[{id:'other',type:'text',html:'B',grid:grid(5,2)}]},
    ]};
  let state = {live:structuredClone(live),draft:null,token:'a'.repeat(64)};
  let writes = 0;
  const controller = new Schema5DraftController({widgetTreeSupported:true,
    read:async () => structuredClone(state),
    save:async (draft,token) => {
      assert.equal(token,state.token);
      writes++;
      state = {live:state.live,draft:structuredClone(draft),token:'b'.repeat(64)};
    },publish:async () => {},discard:async () => {}});
  await controller.reload();
  assert.throws(() => controller.moveWidget('one','two','outer',grid(5,2,4,3),state.token),/überschneidung/);
  assert.equal(writes,0,'collision never writes');
  const result = await controller.moveWidget('one','two','outer',grid(1,5,4,3),state.token);
  assert.equal(writes,1);
  assert.equal(result.draft.pages[0].widgets.length,0);
  const widgets = result.draft.pages[1].widgets;
  assert.deepEqual(byId(widgets,'outer').grid,grid(1,5,4,3));
  assert.equal(byId(widgets,'inner').placement.parent,'outer');
  assert.equal(byId(widgets,'leaf').placement.parent,'inner');
  assert.deepEqual(result.live,live);
  assert.deepEqual((await controller.reload()).draft,result.draft);
});

test('moving container rejects mixed layouts, groups, ID conflicts and size limits without writing', async () => {
  const grid = {col:1,row:2,w:2,h:2};
  const original = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},pages:[
      {id:'one',title:'One',widgets:[
        {id:'outer',type:'fhem-container',grid},
        {id:'leaf',type:'text',html:'A',grid,placement:placement('outer')},
      ]},
      {id:'two',title:'Two',widgets:[]},
    ]};
  for (const kind of ['mixed','group','id','limit']) {
    const live = structuredClone(original);
    if (kind === 'mixed') {
      live.pages[1].layoutMode = 'freeform';
      live.pages[1].canvas = {width:1000,height:600};
    } else if (kind === 'group') {
      for (const page of live.pages) {
        page.layoutMode = 'freeform';
        page.canvas = {width:1000,height:600};
        for (const widget of page.widgets) {
          widget.rect = {x:100,y:100,w:100,h:100};
          delete widget.grid;
        }
      }
      live.pages[0].widgets[1].groupId = 'g';
    } else if (kind === 'id') {
      live.pages.push({id:'three',title:'Three',widgets:[{id:'leaf',type:'text',html:'B',grid}]});
    } else live.pages[1].widgets = Array.from({length:199},(_,i) => ({
      id:`w${i}`,type:'text',html:'A',grid:{col:1,row:2+i,w:1,h:1},
    }));
    let writes = 0;
    const controller = new Schema5DraftController({widgetTreeSupported:true,
      read:async () => ({live,draft:null,token:'a'.repeat(64)}),
      save:async () => { writes++; },publish:async () => {},discard:async () => {}});
    await controller.reload();
    assert.throws(() => controller.moveWidget('one','two','outer',grid,'a'.repeat(64)),
      kind === 'mixed' ? /gleichartigen/ : kind === 'group' ? /Gruppen/ : kind === 'id' ? /Widget-ID/ : /200/);
    assert.equal(writes,0);
  }
});

test('moving an outer container between compatible freeform pages retains all geometry', async () => {
  const live = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},pages:[
      {id:'one',title:'One',layoutMode:'freeform',canvas:{width:1000,height:600},widgets:[
        {id:'outer',type:'fhem-container',rect:{x:100,y:100,w:300,h:200}},
        {id:'leaf',type:'text',html:'A',rect:{x:50,y:60,w:100,h:80},
          placement:{...placement('outer'),size:{width:6,height:120}}},
      ]},
      {id:'two',title:'Two',layoutMode:'freeform',canvas:{width:1000,height:600},widgets:[]},
    ]};
  let state = {live,draft:null,token:'a'.repeat(64)};
  const controller = new Schema5DraftController({widgetTreeSupported:true,
    read:async () => structuredClone(state),
    save:async draft => { state = {live,draft:structuredClone(draft),token:'b'.repeat(64)}; },
    publish:async () => {},discard:async () => {}});
  await controller.reload();
  const result = await controller.moveWidget('one','two','outer',undefined,state.token);
  assert.deepEqual(result.draft.pages[1].widgets,live.pages[0].widgets);
  assert.deepEqual(result.live,live);
});

test('moving a freeform selection never separates a container from its children', async () => {
  const rect = {x:100,y:100,w:100,h:100};
  const live = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},pages:[
      {id:'one',title:'One',layoutMode:'freeform',canvas:{width:1000,height:600},widgets:[
        {id:'outer',type:'fhem-container',groupId:'g',rect},
        {id:'leaf',type:'text',html:'A',rect,placement:placement('outer')},
        {id:'other',type:'text',html:'B',groupId:'g',rect},
      ]},
      {id:'two',title:'Two',layoutMode:'freeform',canvas:{width:1000,height:600},widgets:[]},
    ]};
  let writes = 0;
  const controller = new Schema5DraftController({widgetTreeSupported:true,
    read:async () => ({live,draft:null,token:'a'.repeat(64)}),
    save:async () => { writes++; },publish:async () => {},discard:async () => {}});
  await controller.reload();
  for (const ids of [['outer'],['other'],['leaf','other']]) {
    assert.throws(() => controller.moveWidgets('one','two',ids,'a'.repeat(64)),/Widget-Verbund/);
  }
  assert.throws(() => controller.moveWidget('one','two','outer',undefined,'a'.repeat(64)),/Gruppen/);
  assert.equal(writes,0);
  assert.deepEqual(controller.snapshot().live,live);
});

test('moving nested containers and children transfers complete subtrees as page roots', async () => {
  for (const freeform of [false, true]) {
    const canvas = {width:1000,height:600};
    const geometry = freeform ? {rect:{x:120,y:150,w:200,h:120}} : {grid:{col:1,row:2,w:2,h:2}};
    const page = (id, widgets) => ({id,title:id,widgets,
      ...(freeform ? {layoutMode:'freeform',canvas} : {})});
    const live = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
      navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},pages:[
        page('one',[
          {id:'outer',type:'fhem-container',...geometry},
          {id:'inner',type:'fhem-container',...geometry,placement:{...placement('outer'),size:{width:6,height:120}}},
          {id:'leaf',type:'text',html:'A',...geometry,placement:placement('inner')},
          {id:'other',type:'text',html:'B',...geometry,placement:placement('outer','content',1)},
        ]),
        page('two',[]),
      ]};
    let state = {live:structuredClone(live),draft:null,token:'a'.repeat(64)};
    let writes = 0;
    const controller = new Schema5DraftController({widgetTreeSupported:true,
      read:async () => structuredClone(state),
      save:async (draft, token) => {
        assert.equal(token,state.token);
        writes++;
        state = {live:state.live,draft:structuredClone(draft),token:String(writes).repeat(64)};
      },publish:async () => {},discard:async () => {}});
    await controller.reload();
    const grid = {col:1,row:4,w:2,h:2};
    let result = await controller.moveWidget('one','two','inner',grid,state.token);
    assert.deepEqual(result.draft.pages[0].widgets.map(widget => widget.id),['outer','other']);
    let moved = result.draft.pages[1].widgets;
    assert.equal(byId(moved,'inner').placement,undefined);
    assert.equal(byId(moved,'leaf').placement.parent,'inner');
    assert.deepEqual(freeform ? byId(moved,'inner').rect : byId(moved,'inner').grid,
      freeform ? geometry.rect : grid);
    assert.deepEqual(result.live,live);
    result = await controller.moveWidget('one','two','other',{col:4,row:4,w:2,h:2},state.token);
    moved = result.draft.pages[1].widgets;
    assert.equal(byId(moved,'other').placement,undefined);
    assert.equal(writes,2);
    assert.deepEqual((await controller.reload()).draft,result.draft);
    assert.deepEqual(result.live,live);
  }
});

test('moving a nested child rejects incompatible pages, groups, ID conflicts and full targets atomically', async () => {
  for (const kind of ['mixed','canvas','group','id','limit']) {
    const canvas = {width:1000,height:600};
    const rect = {x:100,y:100,w:100,h:100};
    const live = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
      navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},pages:[
        {id:'one',title:'One',layoutMode:'freeform',canvas,widgets:[
          {id:'outer',type:'fhem-container',rect},
          {id:'child',type:'text',html:'A',rect,placement:placement('outer')},
        ]},
        {id:'two',title:'Two',layoutMode:'freeform',canvas,widgets:[]},
      ]};
    if (kind === 'mixed') {
      delete live.pages[1].layoutMode;
      delete live.pages[1].canvas;
    } else if (kind === 'canvas') {
      live.pages[1].canvas = {width:800,height:600};
    } else if (kind === 'group') {
      live.pages[0].widgets[1].groupId = 'g';
    } else if (kind === 'id') {
      live.pages[1].widgets.push({id:'child',type:'text',html:'B',rect});
    } else {
      live.pages[1].widgets = Array.from({length:200},(_,i) => ({
        id:`w${i}`,type:'text',html:'B',rect,
      }));
    }
    let writes = 0;
    const controller = new Schema5DraftController({widgetTreeSupported:true,
      read:async () => ({live,draft:null,token:'a'.repeat(64)}),
      save:async () => { writes++; },publish:async () => {},discard:async () => {}});
    await controller.reload();
    assert.throws(() => controller.moveWidget('one','two','child',undefined,'a'.repeat(64)),
      kind === 'mixed' ? /gleichartigen/ : kind === 'canvas' ? /Canvas-Abmessungen/
        : kind === 'group' ? /Gruppen/ : kind === 'id' ? /Widget-ID/ : /200/);
    assert.equal(writes,0,kind);
    assert.deepEqual(controller.snapshot().live,live);
  }
});

test('tree transfer rejects unrelated duplicate IDs rather than rewriting other ownership references', async () => {
  const grid = {col:1,row:2,w:2,h:2};
  const page = (id, widgets) => ({id,title:id,widgets});
  const live = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},pages:[
      page('one',[{id:'outer',type:'fhem-container',grid}]),
      page('two',[]),
      page('three',[
        {id:'duplicate',type:'fhem-container',grid},
        {id:'child-a',type:'text',html:'A',grid,placement:placement('duplicate')},
      ]),
      page('four',[
        {id:'duplicate',type:'fhem-container',grid},
        {id:'child-b',type:'text',html:'B',grid,placement:placement('duplicate')},
      ]),
    ]};
  let writes = 0;
  const controller = new Schema5DraftController({widgetTreeSupported:true,
    read:async () => ({live,draft:null,token:'a'.repeat(64)}),
    save:async () => { writes++; },publish:async () => {},discard:async () => {}});
  await controller.reload();
  assert.throws(() => controller.moveWidget('one','two','outer',grid,'a'.repeat(64)),/Doppelte Widget-IDs/);
  assert.equal(writes,0);
  assert.deepEqual(controller.snapshot().live,live);
});

test('editor draft duplicates nested subtrees and root containers with valid independent placement', async () => {
  const grid = (col,row,w = 2,h = 2) => ({col,row,w,h});
  const live = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:grid(1,1,12,1)},pages:[
      {id:'one',title:'One',widgets:[
        {id:'outer',type:'fhem-container',grid:grid(1,2,4,3)},
        {id:'inner',type:'fhem-container',grid:grid(1,2),
          placement:{...placement('outer'),size:{width:6,height:120},position:{x:20,y:30}}},
        {id:'a',type:'text',html:'A',grid:grid(1,2),
          placement:{...placement('inner'),size:{width:6,height:120},position:{x:5,y:10}}},
        {id:'b',type:'text',html:'B',grid:grid(1,2),placement:placement('outer','content',1)},
      ]},
      {id:'two',title:'Two',widgets:[{id:'inner-copy',type:'text',html:'reserved',grid:grid(1,2)}]},
    ]};
  let state = {live:structuredClone(live),draft:null,token:'a'.repeat(64)};
  let writes = 0;
  const controller = new Schema5DraftController({widgetTreeSupported:true,
    read:async () => structuredClone(state),
    save:async (draft,token) => {
      assert.equal(token,state.token);
      writes++;
      state = {live:state.live,draft:structuredClone(draft),token:String(writes).repeat(64)};
    },
    publish:async () => {},discard:async () => {}});
  await controller.reload();
  const copied = await controller.duplicateWidget('one','inner',state.token);
  let widgets = copied.draft.pages[0].widgets;
  assert.deepEqual(createWidgetTree(widgets).children('outer','content').map(node => node.widget.id),
    ['inner','inner-copy-2','b']);
  assert.equal(byId(widgets,'a-copy').placement.parent,'inner-copy-2');
  assert.deepEqual(byId(widgets,'inner-copy-2').placement.position,{x:35,y:45});
  assert.deepEqual(byId(widgets,'a-copy').placement.position,{x:5,y:10});
  assert.deepEqual(copied.live,live);
  assert.throws(() => controller.duplicateWidget('one','outer','a'.repeat(64)),/veraltet/);
  const rootCopy = await controller.duplicateWidget('one','outer',copied.token);
  widgets = rootCopy.draft.pages[0].widgets;
  assert.deepEqual(byId(widgets,'outer-copy').grid,grid(5,2,4,3));
  assert.equal(byId(widgets,'inner-copy-3').placement.parent,'outer-copy');
  assert.equal(byId(widgets,'a-copy-2').placement.parent,'inner-copy-3');
  assert.equal(writes,2);
  assert.deepEqual(rootCopy.live,live);
  const reloaded = await controller.reload();
  assert.deepEqual(reloaded.draft,rootCopy.draft,'entire copied tree survives reload');
});

test('container duplication rejects a subtree that exceeds the page limit without writing', async () => {
  const grid = {col:1,row:2,w:1,h:1};
  const live = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},pages:[
      {id:'one',title:'One',widgets:[
        {id:'outer',type:'fhem-container',grid},
        ...Array.from({length:198},(_,i) => ({
          id:`w${i}`,type:'text',html:'A',grid,placement:placement('outer','content',i),
        })),
      ]},
    ]};
  let writes = 0;
  const controller = new Schema5DraftController({widgetTreeSupported:true,
    read:async () => ({live,draft:null,token:'a'.repeat(64)}),
    save:async () => { writes++; },publish:async () => {},discard:async () => {}});
  await controller.reload();
  assert.throws(() => controller.duplicateWidget('one','outer','a'.repeat(64)),/200/);
  assert.equal(writes,0);
  assert.equal(controller.snapshot().draft,null);
});

test('freeform container copy offsets only its root and keeps descendants and sizes', async () => {
  const live = {schemaVersion:7,theme:'dark',settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},
    pages:[{id:'one',title:'One',layoutMode:'freeform',canvas:{width:1000,height:600},
      widgets:[
        {id:'outer',type:'fhem-container',rect:{x:100,y:100,w:300,h:200}},
        {id:'a',type:'text',html:'A',rect:{x:50,y:60,w:100,h:80},
          placement:{...placement('outer'),size:{width:6,height:120}}},
      ]}]};
  let state = {live,draft:null,token:'a'.repeat(64)};
  const controller = new Schema5DraftController({widgetTreeSupported:true,
    read:async () => structuredClone(state),
    save:async draft => { state = {live,draft:structuredClone(draft),token:'b'.repeat(64)}; },
    publish:async () => {},discard:async () => {}});
  await controller.reload();
  const result = await controller.duplicateWidget('one','outer',state.token);
  const widgets = result.draft.pages[0].widgets;
  assert.deepEqual(byId(widgets,'outer-copy').rect,{x:115,y:115,w:300,h:200});
  assert.deepEqual(byId(widgets,'a-copy').rect,byId(widgets,'a').rect);
  assert.deepEqual(byId(widgets,'a-copy').placement,
    {parent:'outer-copy',slot:'content',order:0,size:{width:6,height:120}});
  assert.deepEqual(result.live,live);
});

test('delete removes every descendant across slots regardless of flat register order', () => {
  const source = fixture();
  const before = structuredClone(source);
  const result = removeWidgetSubtree(source,'outer');
  assert.deepEqual(result.map(widget => widget.id),['outside','other']);
  assert.equal(byId(result,'outside').groupId,undefined,'remaining singleton loses its group as before');
  assert.deepEqual(source,before);
  assert.deepEqual(removeWidgetSubtree(source,'note').map(widget => widget.id),
    source.filter(widget => widget.id !== 'note').map(widget => widget.id));
  assert.deepEqual(removeWidgetSubtree([container('root')],'root'),[]);
});

test('delete keeps unrelated groups and a surviving multi-member group unchanged', () => {
  const source = [...fixture(),text('outside2',null,{groupId:'shared'}),
    text('unrelated',null,{groupId:'alone'})];
  const result = removeWidgetSubtree(source,'outer');
  assert.equal(byId(result,'outside').groupId,'shared');
  assert.equal(byId(result,'outside2').groupId,'shared');
  assert.equal(byId(result,'unrelated').groupId,'alone');
});

test('move changes only the subtree root placement and preserves all bindings and phone rules', () => {
  const source = fixture();
  const before = structuredClone(source);
  const target = placement('other','footer',4);
  const result = moveWidgetSubtree(source,'inner',target);
  const expected = structuredClone(before);
  byId(expected,'inner').placement = target;
  assert.deepEqual(result,expected);
  assert.deepEqual(createWidgetTree(result).children('other','footer').map(node => node.widget.id),['inner']);
  assert.deepEqual(source,before);
  target.order = 9;
  assert.equal(byId(result,'inner').placement.order,4);
});

test('move can detach a complete subtree or reorder it without rewriting descendant configuration', () => {
  const source = fixture();
  const detached = moveWidgetSubtree(source,'inner',{order:3});
  assert.deepEqual(createWidgetTree(detached).roots(false).map(node => node.widget.id),['outside','outer','inner','other']);
  assert.equal(byId(detached,'note').placement.parent,'inner');
  const portrait = byId(detached,'gallery').responsive.phonePortrait;
  assert.deepEqual(portrait,{hidden:true,order:2});
  const reordered = moveWidgetSubtree(detached,'inner',{order:0});
  assert.deepEqual(createWidgetTree(reordered).roots(false).map(node => node.widget.id),['outside','inner','outer','other']);
});

test('move rejects self/descendant ownership, unknown targets, missing slots and invalid placements atomically', () => {
  const source = fixture();
  const before = structuredClone(source);
  for (const target of [undefined,null,[],true,placement('outer'),placement('inner'),
    placement('note'),placement('missing'),placement('other','unknown'),{parent:'other'},
    {order:-1},{order:'1'}]) {
    assert.throws(() => moveWidgetSubtree(source,'outer',target));
    assert.deepEqual(source,before);
  }
  assert.throws(() => moveWidgetSubtree(source,'unknown',{order:0}), /Unbekanntes Widget/);
});

test('copy generates fresh IDs for the entire subtree and rewrites only declared ownership references', () => {
  const source = fixture();
  const before = structuredClone(source);
  const reserved = new Set(['outer-copy','note-copy','note-copy-2']);
  const {widgets,rootId,idMap} = duplicateWidgetSubtree(source,'outer',{order:0},reserved);
  assert.equal(rootId,'outer-copy-2');
  assert.equal(idMap.size,6);
  assert.equal(idMap.get('note'),'note-copy-3');
  assert.equal(widgets.length,source.length+6);
  assert.deepEqual(source,before);
  assert.deepEqual(reserved,new Set(['outer-copy','note-copy','note-copy-2']));
  for (const [oldId,newId] of idMap) {
    const copy = byId(widgets,newId);
    assert.notEqual(copy,byId(source,oldId));
    assert.equal(copy.id,newId);
    if (oldId !== 'outer') assert.equal(copy.placement.parent,idMap.get(byId(source,oldId).placement.parent));
  }
  assert.equal(byId(widgets,idMap.get('note')).html,byId(source,'note').html,
    'names in text and device bindings are not guessed to be widget IDs');
  assert.deepEqual(byId(widgets,idMap.get('gallery')).mediaIds,byId(source,'gallery').mediaIds);
  assert.deepEqual(byId(widgets,idMap.get('reading')).visibility,byId(source,'reading').visibility);
  assert.equal(byId(widgets,idMap.get('note')).groupId,undefined,'partial single-member group is not linked back');
});

test('copy root gets the explicit destination while descendants keep relative placement and mobile overrides', () => {
  const source = fixture();
  const {widgets,rootId,idMap} = duplicateWidgetSubtree(source,'inner',placement('other','header',9));
  assert.deepEqual(byId(widgets,rootId).placement,placement('other','header',9));
  assert.deepEqual(byId(widgets,idMap.get('gallery')).responsive,{phonePortrait:{hidden:true,order:2}});
  assert.equal(byId(widgets,idMap.get('note')).placement.parent,rootId);
});

test('copy isolates internal groups from originals and preserves multi-member relationships', () => {
  const source = fixture();
  byId(source,'note').groupId = 'internal';
  byId(source,'gallery').groupId = 'internal';
  byId(source,'reading').groupId = 'internal-copy';
  const {widgets,idMap} = duplicateWidgetSubtree(source,'inner',{});
  const first = byId(widgets,idMap.get('note')).groupId;
  assert.equal(first,'internal-copy-2');
  assert.equal(byId(widgets,idMap.get('gallery')).groupId,first);
  assert.equal(byId(widgets,idMap.get('reading')).groupId,undefined);
  assert.equal(byId(widgets,'note').groupId,'internal');
  assert.equal(byId(widgets,'gallery').groupId,'internal');
});

test('repeated copies reserve every generated ID and remain within the 64-character contract', () => {
  const source = [container('a'.repeat(64)),text('a'.repeat(63), 'a'.repeat(64))];
  let current = source;
  for (let i = 0; i < 4; i++) {
    const result = duplicateWidgetSubtree(current,source[0].id,{});
    assert.equal(result.widgets.length,current.length+2);
    assert.equal(new Set(result.widgets.map(widget => widget.id)).size,result.widgets.length);
    assert.ok([...result.idMap.values()].every(id => id.length <= 64));
    current = result.widgets;
  }
  assert.equal(uniqueWidgetCopyId('text',new Set(['text-copy','text-copy-2'])),'text-copy-3');
});

test('copy results and earlier snapshots share no mutable descendant values', () => {
  const source = fixture();
  const {widgets,idMap} = duplicateWidgetSubtree(source,'inner',{});
  byId(widgets,idMap.get('gallery')).mediaIds.push('b'.repeat(32)+'.png');
  byId(widgets,idMap.get('gallery')).responsive.phonePortrait.hidden = false;
  byId(widgets,idMap.get('reading')).visibility.condition.rules[0].value = 'off';
  assert.equal(byId(widgets,'gallery').mediaIds.length,1);
  assert.equal(byId(source,'gallery').mediaIds.length,1);
  assert.equal(byId(widgets,'gallery').responsive.phonePortrait.hidden,true);
  assert.equal(byId(source,'reading').visibility.condition.rules[0].value,'on');
});

test('resource limits apply to the complete candidate and no failed operation mutates the source', () => {
  const atNodeLimit = Array.from({length:200},(_,i) => text(`n${i}`));
  assert.throws(() => duplicateWidgetSubtree(atNodeLimit,'n0',{}),/200/);
  const deep = [container('n0')];
  for (let i = 1; i <= 16; i++) deep.push(container(`n${i}`,`n${i-1}`));
  deep.push(container('other'),text('leaf','other'));
  const before = structuredClone(deep);
  assert.throws(() => moveWidgetSubtree(deep,'other',placement('n16')),/tiefer/);
  assert.throws(() => duplicateWidgetSubtree(deep,'other',placement('n16')),/tiefer/);
  assert.deepEqual(deep,before);
  const large = [text('large',null,{html:'ü'.repeat(300000)})];
  assert.throws(() => duplicateWidgetSubtree(large,'large',{}),/1 MiB/);
  const visibility = {mode:'collapse',condition:{join:'and',rules:Array.from({length:20},() =>
    ({device:'Demo',reading:'state',operator:'==',value:'on'}))}};
  const rules = Array.from({length:10},(_,i) => text(`n${i}`,null,{visibility}));
  assert.throws(() => duplicateWidgetSubtree(rules,'n0',{}),/Bedingungsregeln/);
  assert.equal(createWidgetTree(atNodeLimit).nodes.size,200);
  assert.equal(createWidgetTree(large).nodes.size,1);
  assert.equal(createWidgetTree(rules).nodes.size,10);
});

test('invalid input or destination is never silently repaired by subtree operations', () => {
  const invalid = [text('a','missing')];
  for (const operation of [
    () => removeWidgetSubtree(invalid,'a'),
    () => moveWidgetSubtree(invalid,'a',{}),
    () => duplicateWidgetSubtree(invalid,'a',{}),
    () => removeWidgetSubtree(fixture(),'missing'),
    () => duplicateWidgetSubtree(fixture(),'missing',{}),
    () => duplicateWidgetSubtree(fixture(),'outer',undefined),
    () => duplicateWidgetSubtree(fixture(),'outer',placement('unknown')),
    () => duplicateWidgetSubtree(fixture(),'outer',{},[]),
  ]) assert.throws(operation);
});

test('every successful structural result remains valid in the shared Perl contract', () => {
  const source = fixture();
  const expectedRegisters = [
    removeWidgetSubtree(source,'outer'),
    removeWidgetSubtree(source,'inner'),
    moveWidgetSubtree(source,'inner',placement('other','footer',4)),
    moveWidgetSubtree(source,'inner',{}),
    duplicateWidgetSubtree(source,'outer',{}).widgets,
    duplicateWidgetSubtree(source,'inner',placement('other','header',9)).widgets,
    duplicateWidgetSubtree(source,'note',{}).widgets,
  ];
  const result = spawnSync('perl',['-e',`
use strict;
use warnings;
use JSON::PP ();
require './FHEM/01_FHEMCMS.pm';
my $json = JSON::PP->new->utf8;
my $registers = $json->decode(do { local $/; <STDIN> });
print $json->encode([map { FHEMCMS_ValidateWidgetTree($_) } @{$registers}]);
`],{cwd:fileURLToPath(new URL('../',import.meta.url)),input:JSON.stringify(expectedRegisters),
    encoding:'utf8',timeout:10000});
  assert.equal(result.error,undefined);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stderr,'');
  assert.deepEqual(JSON.parse(result.stdout),expectedRegisters.map(() => null));
});

test('existing flat draft deletion uses the subtree path while preserving tokens, groups and live state', async () => {
  const live = {
    schemaVersion:6,settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},
    pages:[{id:'start',title:'Start',layoutMode:'freeform',canvas:{width:1000,height:600},widgets:[
      text('first',null,{groupId:'group',rect:{x:100,y:100,w:100,h:80}}),
      text('second',null,{groupId:'group',rect:{x:300,y:100,w:100,h:80}}),
    ]}],
  };
  let state = {live,draft:null,token:'a'.repeat(64)};
  let writes = 0;
  const controller = new Schema5DraftController({
    read:async () => structuredClone(state),
    save:async (draft,token) => {
      assert.equal(token,state.token);
      writes++;
      state = {live,draft:structuredClone(draft),token:'b'.repeat(64)};
    },
    publish:async () => { throw new Error('must not publish'); },
    discard:async () => { throw new Error('must not discard'); },
  });
  await controller.reload();
  const before = controller.snapshot();
  assert.throws(() => controller.deleteWidget('start','first','0'.repeat(64)),/veraltet/);
  assert.throws(() => controller.deleteWidget('start','unknown',state.token),/Unbekanntes Widget/);
  assert.equal(writes,0);
  assert.deepEqual(controller.snapshot(),before);
  const result = await controller.deleteWidget('start','first',state.token);
  assert.equal(writes,1);
  assert.deepEqual(result.draft.pages[0].widgets.map(widget => widget.id),['second']);
  assert.equal(result.draft.pages[0].widgets[0].groupId,undefined);
  assert.deepEqual(live,before.live);
  assert.deepEqual(before.draft,null);
});
