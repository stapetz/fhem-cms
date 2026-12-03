import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWidgetTree, MAX_WIDGET_DEPTH, widgetSlots } from '../www/fhem-cms/js/widget-tree.js';
import { schema5GridItems } from '../www/fhem-cms/js/fcui-schema5-layout.js';

const container = (id, parent) => ({id, type:'fhem-container',
  ...(parent ? {placement:{parent,slot:'content'}} : {})});
const leaf = (id, parent, extra = {}) => ({id, type:'text',
  ...(parent ? {placement:{parent,slot:'content'}} : {}), ...extra});

test('one slot registry defines reusable parent capabilities, not leaf restrictions', () => {
  assert.deepEqual(widgetSlots('fhem-container').map(slot => slot.id), ['header','content','footer']);
  assert.deepEqual(widgetSlots('text'), []);
  assert.deepEqual(widgetSlots('__proto__'), []);
  assert.throws(() => widgetSlots('fhem-container').push({id:'extra'}));
  assert.throws(() => { widgetSlots('fhem-container')[0].id = 'extra'; });
});

test('flat widget register produces explicit multi-level ownership, stable ordering and independent slots', () => {
  const widgets = [leaf('standalone'), container('outer'), container('middle','outer'),
    container('inner','middle'), leaf('text','inner'),
    leaf('image','inner',{type:'fhem-slideshow'}),
    leaf('value','inner',{type:'fhem-value'}),
    {...leaf('heading'),placement:{parent:'outer',slot:'header'}},
    {...leaf('foot'),placement:{parent:'outer',slot:'footer'}}];
  const tree = createWidgetTree(widgets);
  assert.deepEqual(tree.roots(false).map(n => n.widget.id), ['standalone','outer']);
  assert.deepEqual(tree.children('outer','header').map(n => n.widget.id), ['heading']);
  assert.deepEqual(tree.children('inner','content').map(n => n.widget.id), ['text','image','value']);
  widgets[4].placement.parent = 'unknown';
  assert.equal(tree.nodes.get('text').widget.placement.parent, 'inner', 'caller mutation cannot change the validated tree');
  assert.throws(() => tree.children('unknown','content'), /Unbekannte/);
});

test('portrait order is local to siblings, stable for ties and does not mutate desktop configuration', () => {
  const widgets = [container('root'), leaf('first','root',{placement:{parent:'root',slot:'content',order:2},
    responsive:{phonePortrait:{order:0}}}),
  leaf('second','root',{placement:{parent:'root',slot:'content',order:1},
    responsive:{phonePortrait:{order:0,hidden:true}}}),container('other')];
  const before = JSON.stringify(widgets);
  const tree = createWidgetTree(widgets);
  assert.deepEqual(tree.children('root','content').map(n => n.widget.id), ['second','first']);
  assert.deepEqual(tree.children('root','content',true).map(n => n.widget.id), ['first','second']);
  assert.deepEqual(tree.roots(true).map(n => n.widget.id), ['root','other']);
  assert.equal(JSON.stringify(widgets), before);
  assert.deepEqual(createWidgetTree(JSON.parse(before)).children('root','content').map(n => n.widget.id),
    ['second','first'], 'JSON roundtrip retains explicit ownership without a second children list');
});

test('invalid IDs, ownership, slots and cycles fail explicitly without partial trees', () => {
  for (const widgets of [
    null, {}, [null], [{id:'bad id',type:'text'}], [{id:'__nav',type:'text'}],
    [leaf('same'),leaf('same')], [leaf('a','missing')],
    [leaf('a'),leaf('b','a')], [{...container('a'),placement:{parent:'a',slot:'content'}}],
    [container('a','b'),container('b','a')],
    [container('a'),{...leaf('b'),placement:{parent:'a',slot:'unknown'}}],
    [{...leaf('a'),placement:{parent:'b'}}],
    [{...leaf('a'),placement:{slot:'content'}}],
    [{...leaf('a'),placement:{parent:123,slot:'content'}}],
    [{...leaf('a'),placement:{order:-1}}],
    [{...leaf('a'),placement:{order:1.5}}],
    [{...leaf('a'),placement:{order:'1'}}],
    [{...leaf('a'),placement:{order:1000001}}],
    [{...leaf('a'),placement:{extra:true}}],
    [{...leaf('a'),children:[]}],
    [{...leaf('a'),parent:'other'}],
    [{...leaf('a'),responsive:{phonePortrait:{hidden:1}}}],
    [{...leaf('a'),responsive:{phonePortrait:{order:-1}}}],
    [{...leaf('a'),responsive:{desktop:{}}}],
    [{...leaf('a'),responsive:{phonePortrait:{css:'display:none'}}}],
  ]) assert.throws(() => createWidgetTree(widgets));
});

test('configuration bytes and condition budgets count all descendants', () => {
  assert.throws(() => createWidgetTree([leaf('large','root',{html:'x'.repeat(1048576)}),container('root')]), /1 MiB/);
  const visibility = {mode:'collapse',condition:{join:'and',
    rules:Array.from({length:20},()=>({device:'Demo',reading:'state',operator:'==',value:'on'}))}};
  const children = Array.from({length:10},(_,i) => leaf(`leaf${i}`,'root',{visibility}));
  assert.equal(createWidgetTree([container('root'),...children]).nodes.size, 11);
  assert.throws(() => createWidgetTree([container('root'),...children,leaf('over','root',{visibility})]), /Bedingungsregeln/);
  const regexVisibility = {mode:'collapse',condition:{join:'and',
    rules:[{device:'Demo',reading:'state',operator:'regex',value:'.'.repeat(128)}]}};
  const regexChildren = Array.from({length:32},(_,i) => leaf(`regex${i}`,'root',{visibility:regexVisibility}));
  assert.equal(createWidgetTree([container('root'),...regexChildren]).nodes.size, 33);
  assert.throws(() => createWidgetTree([container('root'),...regexChildren,
    leaf('regexOver','root',{visibility:regexVisibility})]), /regulaere/);
  assert.throws(() => createWidgetTree([leaf('bad','root',{visibility:{mode:'unknown',condition:{}}}),
    container('root')]), /Sichtbarkeit/);
});

test('current production schemas reject experimental tree fields instead of flattening them silently', () => {
  const widget = {id:'text',type:'text',html:'<p>Text</p>',grid:{col:1,row:2,w:6,h:2}};
  for (const schemaVersion of [5,6]) {
    const config = {schemaVersion,settings:{layoutMode:'grid',gridColumns:12},
      navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},
      pages:[{id:'start',title:'Start',widgets:[widget]}]};
    assert.equal(schema5GridItems(config,'start').length, 2);
    for (const change of [{type:'fhem-container'}, {placement:{order:1}},
      {responsive:{phonePortrait:{hidden:true}}}]) {
      const bad = structuredClone(config);
      Object.assign(bad.pages[0].widgets[0],change);
      assert.throws(() => schema5GridItems(bad,'start'), /Widget-Verbunddaten/);
    }
  }
});

test('depth and node budgets include the whole subtree, not just roots', () => {
  const widgets = [container('n0')];
  for (let depth = 1; depth <= MAX_WIDGET_DEPTH; depth++) widgets.push(container(`n${depth}`,`n${depth-1}`));
  assert.equal(createWidgetTree(widgets).nodes.size, 17);
  assert.throws(() => createWidgetTree([...widgets,container('tooDeep','n16')]), /tiefer/);
  const many = [container('root'),...Array.from({length:199},(_,i) => leaf(`leaf${i}`,'root'))];
  assert.equal(createWidgetTree(many).nodes.size, 200);
  assert.throws(() => createWidgetTree([...many,leaf('overflow','root')]), /200/);
});
