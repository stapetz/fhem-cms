import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { createWidgetTree } from '../www/fhem-cms/js/widget-tree.js';
import { extractWidgetSubtree, insertWidgetSubtree } from '../www/fhem-cms/js/widget-tree-operations.js';
import { blueprintDevices, remapBlueprintDevice } from '../www/fhem-cms/js/fcui-schema5-blueprints.js';
import { decodeCondition, encodeCondition } from '../www/fhem-cms/js/condition-markup.js';
import { schema5GridItems } from '../www/fhem-cms/js/fcui-schema5-layout.js';

const placed = (parent,slot = 'content',order = 0) => ({parent,slot,order});
const container = (id,parent) => ({id,type:'fhem-container',
  ...(parent ? {placement:placed(parent)} : {})});
const condition = {join:'and',rules:[{device:'Demo',reading:'state',operator:'==',value:'on'}]};
const fixture = () => [
  {id:'unrelated',type:'text',html:'<p>{{Other:state}}</p>',groupId:'outside'},
  container('outer'),
  {...container('selected','outer'),placement:placed('outer','footer',3),
    responsive:{phonePortrait:{order:7}}},
  {id:'text',type:'text',groupId:'outside',placement:placed('selected','header'),
    html:`<span data-cms-if="${encodeCondition(condition)}">{{Demo:state}}</span>`},
  container('inner','selected'),
  {id:'value',type:'fhem-value',device:'Demo',reading:'temperature',placement:placed('inner'),
    groupId:'internal',visibility:{mode:'collapse',condition:structuredClone(condition)}},
  {id:'image',type:'fhem-slideshow',placement:placed('inner','footer',2),groupId:'internal',
    source:{mode:'files',ids:['a'.repeat(32),'b'.repeat(32)],order:'manual'},
    fit:'contain',background:'transparent',autoplay:true,interval:5,transition:'none',
    arrows:true,dots:true,responsive:{phonePortrait:{hidden:true,order:1}}},
  {id:'html',type:'fhem-html',devices:['Demo','Humidity'],placement:placed('selected'),
    html:'<span device="Demo" reading="state"></span><div data-cms-class="Demo:state=on:on"></div>'},
  {id:'link',type:'fhem-link',placement:placed('selected'),
    links:[{page:'details',label:'Details'}]},
];
const target = () => [container('destination'),{id:'text-copy',type:'text',html:'Target',groupId:'internal-copy'}];
const byId = (widgets,id) => widgets.find(widget => widget.id === id);
const transferred = () => JSON.parse(JSON.stringify(extractWidgetSubtree(fixture(),'selected')));

test('extraction includes exactly one complete subtree across slots and detaches its former parent', () => {
  const source = fixture();
  const before = structuredClone(source);
  const result = extractWidgetSubtree(source,'selected');
  assert.deepEqual(result.map(widget => widget.id),['selected','text','inner','value','image','html','link']);
  assert.deepEqual(createWidgetTree(result).roots(false).map(node => node.widget.id),['selected']);
  assert.equal(Object.hasOwn(byId(result,'selected'),'placement'),false);
  assert.equal(byId(result,'text').groupId,undefined,'single external group member becomes independent');
  assert.equal(byId(result,'value').groupId,'internal');
  assert.equal(byId(result,'image').groupId,'internal');
  assert.deepEqual(byId(result,'selected').responsive,{phonePortrait:{order:7}});
  assert.deepEqual(source,before);
});

test('extraction handles a child before its parent and a single leaf without depending on register order', () => {
  const source = fixture().reverse();
  const result = extractWidgetSubtree(source,'selected');
  assert.equal(createWidgetTree(result).nodes.size,7);
  const single = extractWidgetSubtree(source,'value');
  assert.equal(single.length,1);
  assert.equal(single[0].id,'value');
  assert.equal(Object.hasOwn(single[0],'placement'),false);
  assert.equal(Object.hasOwn(single[0],'groupId'),false);
  assert.equal(single[0].device,'Demo');
  assert.deepEqual(single[0].visibility,{mode:'collapse',condition});
});

test('extraction and JSON roundtrip share no mutable descendant values with the source', () => {
  const source = fixture();
  const extracted = extractWidgetSubtree(source,'selected');
  const json = JSON.stringify(extracted);
  const restored = JSON.parse(json);
  byId(restored,'image').source.ids.push('c'.repeat(32));
  byId(restored,'value').visibility.condition.rules[0].value = 'off';
  byId(restored,'selected').responsive.phonePortrait.order = 0;
  assert.equal(byId(source,'image').source.ids.length,2);
  assert.equal(byId(extracted,'image').source.ids.length,2);
  assert.equal(byId(source,'value').visibility.condition.rules[0].value,'on');
  assert.equal(byId(extracted,'selected').responsive.phonePortrait.order,7);
});

test('existing blueprint device mapping works across the entire extracted register', () => {
  const source = transferred();
  const before = structuredClone(source);
  assert.deepEqual(blueprintDevices(source),['Demo','Humidity']);
  const remapped = remapBlueprintDevice(source,'Demo','Room');
  assert.deepEqual(blueprintDevices(remapped),['Room','Humidity']);
  assert.equal(byId(remapped,'value').device,'Room');
  assert.equal(byId(remapped,'value').visibility.condition.rules[0].device,'Room');
  assert.ok(byId(remapped,'text').html.includes('{{Room:state}}'));
  const encoded = byId(remapped,'text').html.match(/data-cms-if="([^"]+)"/)[1];
  assert.equal(decodeCondition(encoded).rules[0].device,'Room');
  assert.deepEqual(byId(remapped,'html').devices,['Room','Humidity']);
  assert.ok(byId(remapped,'html').html.includes('device="Room"'));
  assert.ok(byId(remapped,'html').html.includes('data-cms-class="Room:state=on:on"'));
  assert.deepEqual(byId(remapped,'image').source,byId(source,'image').source);
  assert.deepEqual(byId(remapped,'link').links,byId(source,'link').links);
  assert.deepEqual(source,before);
});

test('device mapping does not rewrite matching widget IDs, ownership, page links or media IDs', () => {
  const source = transferred();
  byId(source,'value').device = 'inner';
  byId(source,'value').visibility.condition.rules[0].device = 'inner';
  byId(source,'link').links[0].page = 'inner';
  const remapped = remapBlueprintDevice(source,'inner','Room');
  assert.equal(byId(remapped,'value').device,'Room');
  assert.equal(byId(remapped,'value').visibility.condition.rules[0].device,'Room');
  assert.equal(byId(remapped,'value').placement.parent,'inner');
  assert.equal(byId(remapped,'inner').id,'inner');
  assert.equal(byId(remapped,'link').links[0].page,'inner');
  assert.deepEqual(byId(remapped,'image').source,byId(source,'image').source);
  assert.equal(createWidgetTree(remapped).nodes.size,7);
});

test('transfer preserves stored geometry for later explicit target layout validation', () => {
  const source = fixture();
  byId(source,'selected').rect = {x:20,y:30,w:400,h:300};
  byId(source,'selected').grid = {col:2,row:2,w:6,h:4};
  const extracted = extractWidgetSubtree(source,'selected');
  const result = insertWidgetSubtree(target(),extracted,'selected',placed('destination'));
  const copy = byId(result.widgets,result.rootId);
  assert.deepEqual(copy.rect,byId(source,'selected').rect);
  assert.deepEqual(copy.grid,byId(source,'selected').grid);
  assert.deepEqual(copy.placement,placed('destination'));
});

test('insertion resolves collisions against target, source and reserved cross-page IDs without changing inputs', () => {
  const source = transferred();
  const destination = target();
  const before = structuredClone({source,destination});
  const reserved = new Set(['selected-copy','inner-copy']);
  const placement = placed('destination','footer',8);
  const result = insertWidgetSubtree(destination,source,'selected',placement,reserved);
  assert.equal(result.rootId,'selected-copy-2');
  assert.equal(result.idMap.get('text'),'text-copy-2');
  assert.equal(result.idMap.get('inner'),'inner-copy-2');
  assert.equal(result.widgets.length,destination.length+source.length);
  assert.equal(result.idMap.size,source.length);
  const tree = createWidgetTree(result.widgets);
  assert.deepEqual(tree.children('destination','footer').map(node => node.widget.id),[result.rootId]);
  for (const [sourceId,copyId] of result.idMap) {
    const copy = byId(result.widgets,copyId);
    if (sourceId !== 'selected') {
      assert.equal(copy.placement.parent,result.idMap.get(byId(source,sourceId).placement.parent));
    }
    assert.ok(!source.some(widget => widget.id === copyId));
  }
  assert.deepEqual(byId(result.widgets,'text-copy'),byId(destination,'text-copy'));
  assert.deepEqual({source,destination},before);
  assert.deepEqual(reserved,new Set(['selected-copy','inner-copy']));
  placement.order = 9;
  assert.equal(byId(result.widgets,result.rootId).placement.order,8);
});

test('insertion refreshes internal groups without joining target groups and keeps media and mobile rules', () => {
  const source = transferred();
  const result = insertWidgetSubtree(target(),source,'selected',{});
  const value = byId(result.widgets,result.idMap.get('value'));
  const image = byId(result.widgets,result.idMap.get('image'));
  assert.equal(value.groupId,'internal-copy-2');
  assert.equal(image.groupId,value.groupId);
  assert.equal(byId(result.widgets,'text-copy').groupId,'internal-copy');
  assert.deepEqual(image.source,byId(source,'image').source);
  assert.deepEqual(image.responsive,byId(source,'image').responsive);
  assert.deepEqual(createWidgetTree(result.widgets).roots(false).map(node => node.widget.id),
    ['destination','text-copy',result.rootId]);
});

test('a selected subtree can be inserted directly from a full source register without importing siblings', () => {
  const result = insertWidgetSubtree([],fixture(),'inner',{});
  assert.equal(result.widgets.length,3);
  assert.deepEqual([...result.idMap.keys()],['inner','value','image']);
  assert.deepEqual(createWidgetTree(result.widgets).roots(false).map(node => node.widget.id),[result.rootId]);
  assert.equal(result.widgets.some(widget => widget.id === 'unrelated'),false);
});

test('repeated insertion creates independent complete subtrees with no ID or group collisions', () => {
  const source = transferred();
  const first = insertWidgetSubtree(target(),source,'selected',placed('destination'));
  const second = insertWidgetSubtree(first.widgets,source,'selected',placed('destination','footer'));
  assert.notEqual(first.rootId,second.rootId);
  assert.equal(new Set(second.widgets.map(widget => widget.id)).size,second.widgets.length);
  const image1 = byId(second.widgets,first.idMap.get('image'));
  const image2 = byId(second.widgets,second.idMap.get('image'));
  assert.notEqual(image1.groupId,image2.groupId);
  image2.source.ids.push('c'.repeat(32));
  assert.equal(image1.source.ids.length,2);
  assert.equal(byId(source,'image').source.ids.length,2);
});

test('insertion validates the final target budget, not the combined source plus target register', () => {
  const source = Array.from({length:200},(_,i) => ({id:`s${i}`,type:'text',html:'Source'}));
  const destination = Array.from({length:199},(_,i) => ({id:`t${i}`,type:'text',html:'Target'}));
  const result = insertWidgetSubtree(destination,source,'s0',{});
  assert.equal(result.widgets.length,200);
  assert.equal(result.idMap.size,1);
  assert.throws(() => insertWidgetSubtree(result.widgets,source,'s0',{}),/200/);
  assert.equal(destination.length,199);
  assert.equal(source.length,200);
});

test('insertion rejects invalid ownership, destinations and resource overruns atomically', () => {
  const source = transferred();
  const destination = target();
  const before = structuredClone({source,destination});
  for (const operation of [
    () => insertWidgetSubtree(destination,source,'missing',{}),
    () => insertWidgetSubtree(destination,source,'selected',undefined),
    () => insertWidgetSubtree(destination,source,'selected',placed('selected')),
    () => insertWidgetSubtree(destination,source,'selected',placed('missing')),
    () => insertWidgetSubtree(destination,source,'selected',placed('destination','unknown')),
    () => insertWidgetSubtree(destination,source,'selected',{},[]),
    () => extractWidgetSubtree(source,'missing'),
    () => extractWidgetSubtree([...source,{id:'orphan',type:'text',placement:placed('missing')}],'selected'),
    () => insertWidgetSubtree([{id:'orphan',type:'text',placement:placed('missing')}],source,'selected',{}),
  ]) {
    assert.throws(operation);
    assert.deepEqual({source,destination},before);
  }
  const large = [{id:'large',type:'text',html:'ü'.repeat(300000)}];
  assert.throws(() => insertWidgetSubtree(large,large,'large',{}),/1 MiB/);
  const deep = [container('n0')];
  for (let i = 1; i <= 16; i++) deep.push(container(`n${i}`,`n${i-1}`));
  assert.throws(() => insertWidgetSubtree(deep,source,'selected',placed('n16')),/tiefer/);
  const visibility = {mode:'collapse',condition:{join:'and',rules:Array.from({length:20},() =>
    ({device:'Demo',reading:'state',operator:'==',value:'on'}))}};
  const rules = Array.from({length:10},(_,i) => ({id:`r${i}`,type:'text',visibility}));
  assert.throws(() => insertWidgetSubtree(rules,source,'selected',{}),/Bedingungsregeln/);
});

test('remapped inserted candidates obey the Perl structure contract but never activate legacy blueprint storage', () => {
  const source = transferred();
  const remapped = remapBlueprintDevice(source,'Demo','Room');
  const result = insertWidgetSubtree(target(),remapped,'selected',placed('destination'));
  const config = {
    schemaVersion:6,settings:{layoutMode:'grid',gridColumns:12},
    navigation:{orientation:'horizontal',grid:{col:1,row:1,w:12,h:1}},
    pages:[{id:'start',title:'Start',widgets:result.widgets}],
  };
  assert.throws(() => schema5GridItems(config,'start'),/Widget-Verbunddaten/);
  const perl = spawnSync('perl',['-e',`
use strict;
use warnings;
use JSON::PP ();
require './FHEM/01_FHEMCMS.pm';
my $json = JSON::PP->new->utf8;
my $registers = $json->decode(do { local $/; <STDIN> });
my @results;
for my $widgets (@{$registers}) {
    push(@results, {
        structure => FHEMCMS_ValidateWidgetTree($widgets),
        legacy => FHEMCMS_ValidateBlueprints([{name => 'Internal',widget => $widgets}]),
    });
}
print $json->encode(\\@results);
`],{cwd:fileURLToPath(new URL('../',import.meta.url)),input:JSON.stringify([source,remapped,result.widgets]),
    encoding:'utf8',timeout:10000});
  assert.equal(perl.error,undefined);
  assert.equal(perl.status,0,perl.stderr);
  assert.equal(perl.stderr,'');
  for (const value of JSON.parse(perl.stdout)) {
    assert.equal(value.structure,null);
    assert.match(value.legacy,/Ungueltige Vorlage/);
  }
});
