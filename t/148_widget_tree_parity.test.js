import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { createWidgetTree, widgetSlots } from '../www/fhem-cms/js/widget-tree.js';
import { widgetTreeContract } from '../www/fhem-cms/js/widget-tree-contract.js';
import { encodeCondition } from '../www/fhem-cms/js/condition-markup.js';

const leaf = (id = 'leaf', extra = {}) => ({id, type:'text', ...extra});
const parent = (id = 'root', extra = {}) => ({id, type:'fhem-container', ...extra});
const placed = (parent = 'root', slot = 'content', order = 0) => ({parent,slot,order});
const cases = [];
const add = (name, widgets, valid) => cases.push({name,widgets,valid});

add('empty register', [], true);
add('nested text and galleries', [parent(),parent('inner',{placement:placed()}),
  leaf('text',{placement:placed('inner')}),
  leaf('gallery',{type:'fhem-slideshow',placement:placed('inner','footer')})], true);
add('parent after child', [leaf('child',{placement:placed()}),parent()], true);
add('child size lower bounds', [parent(),leaf('a',{placement:{...placed(),size:{width:1,height:40}}})],true);
add('child size upper bounds', [parent(),leaf('a',{placement:{...placed(),size:{width:12,height:2000}}})],true);
for (const size of [null,{}, {width:0,height:40}, {width:13,height:40},
  {width:1,height:39}, {width:1,height:2001}, {width:'6',height:100},
  {width:6,height:100,other:1}]) {
  add(`invalid child size ${JSON.stringify(size)}`,[parent(),leaf('a',{placement:{...placed(),size}})],false);
}
add('size requires parent', [leaf('a',{placement:{size:{width:6,height:100}}})],false);
add('all slots', [parent(),...widgetSlots('fhem-container').map(({id}) =>
  leaf(id,{placement:placed('root',id)}))], true);
add('unknown leaf capability is not leaf validation', [leaf('custom',{type:'future-widget'})], true);
add('empty overrides', [leaf('a',{placement:{},responsive:{phonePortrait:{}}})], true);
add('portrait rules', [leaf('a',{placement:{order:1000000},
  responsive:{phonePortrait:{hidden:false,order:0}}})], true);
add('maximum identifier length', [leaf('a'.repeat(64))], true);
add('numeric strings remain strings', [parent('0'),leaf('1',{placement:placed('0')})], true);
add('finite numbers in leaf configuration', [leaf('a',{scale:1e-7,temperature:21.25,
  large:1e20,precision:1.2345678901234567})], true);
for (const value of [null, {}, false, 'widgets', 12]) add(`not array: ${JSON.stringify(value)}`,value,false);
for (const [field, values] of Object.entries({
  id:['','a\n','a\r','a\r\n','a b','ü','a'.repeat(65),'__nav',1,true,null],
  type:['','text\n','text\r','a b','a'.repeat(65),1,false,null],
})) {
  for (const value of values) add(`${field}: ${JSON.stringify(value)}`,[leaf('a',{[field]:value})],false);
}
add('duplicate ids', [leaf(),leaf()], false);
add('missing parent', [leaf('a',{placement:placed('missing')})], false);
add('leaf cannot own children', [leaf('root'),leaf('a',{placement:placed()})], false);
add('self cycle', [parent('root',{placement:placed()})], false);
add('two-node cycle', [parent('root',{placement:placed('other')}),
  parent('other',{placement:placed()})], false);
for (const placement of [null,[],true,{parent:'root'},{slot:'content'},
  {parent:null,slot:'content'},{parent:'root',slot:null},{parent:'root\n',slot:'content'},
  {parent:'root',slot:'content\n'},{parent:'root',slot:'unknown'},
  {order:-1},{order:1.5},{order:'1'},{order:null},{order:true},{order:1000001},{extra:true}]) {
  add(`placement ${JSON.stringify(placement)}`,[parent(),leaf('a',{placement})],false);
}
for (const responsive of [null,[],{},{desktop:{}},{phonePortrait:null},
  {phonePortrait:{hidden:1}},{phonePortrait:{hidden:'false'}},
  {phonePortrait:{hidden:null}},{phonePortrait:{order:-1}},
  {phonePortrait:{order:'0'}},{phonePortrait:{css:'display:none'}}]) {
  add(`responsive ${JSON.stringify(responsive)}`,[leaf('a',{responsive})],false);
}
add('redundant children', [parent('root',{children:[]})], false);
add('redundant parent', [leaf('a',{parent:'root'}),parent()], false);
for (const depth of [16,17]) {
  const widgets = [parent('n0')];
  for (let i = 1; i <= depth; i++) widgets.push(parent(`n${i}`,{placement:placed(`n${i-1}`)}));
  add(`depth ${depth}`,widgets,depth === 16);
}
for (const count of [200,201]) add(`node budget ${count}`,
  [parent(),...Array.from({length:count-1},(_,i) => leaf(`n${i}`,{placement:placed()}))],count === 200);
const bytes = widgets => Buffer.byteLength(JSON.stringify(widgets));
for (const character of ['x','ü','😀']) {
  const widgets = [parent(),leaf('large',{title:''})];
  const capacity = widgetTreeContract.limits.bytes - bytes(widgets);
  const width = Buffer.byteLength(character);
  widgets[1].title = character.repeat(Math.floor(capacity / width)) + 'x'.repeat(capacity % width);
  assert.equal(bytes(widgets), 1048576);
  assert.doesNotThrow(() => createWidgetTree(widgets));
  const over = structuredClone(widgets);
  over[1].title += 'x';
  assert.equal(bytes(over), 1048577);
  assert.throws(() => createWidgetTree(over), /Widget-Verbund ist zu gross/);
  if (character === '😀') {
    add(`exact byte budget ${character}`,widgets,true);
    add(`byte budget overflow ${character}`,over,false);
  }
}
const condition = (count, operator = '==', value = 'on') => ({join:'and',
  rules:Array.from({length:count},() => ({device:'Demo',reading:'state',operator,value}))});
const visible = condition => ({mode:'collapse',condition});
for (const count of [10,11]) add(`condition rules ${count*20}`,
  [parent(),...Array.from({length:count},(_,i) =>
    leaf(`n${i}`,{placement:placed(),visibility:visible(condition(20))}))],count === 10);
for (const count of [32,33]) add(`regex budget ${count*128}`,
  [parent(),...Array.from({length:count},(_,i) =>
    leaf(`n${i}`,{placement:placed(),visibility:visible(condition(1,'regex','.'.repeat(128)))}))],count === 32);
add('invalid visibility', [leaf('a',{visibility:{mode:'other',condition:condition(1)}})],false);
add('invalid condition', [leaf('a',{visibility:visible({join:'and',rules:[]})})],false);
add('numeric condition values rejected', [leaf('a',{visibility:visible(condition(1,'==',1))})],false);
const markup = `<span data-cms-if="${encodeCondition(condition(20))}">Text</span>`;
for (const count of [10,11]) add(`markup rules ${count*20}`,
  [parent(),leaf('a',{placement:placed(),html:markup.repeat(count)})],count === 10);
add('comment markup not counted', [leaf('a',{html:`<!--${markup.repeat(11)}-->`})],true);
add('invalid encoded condition', [leaf('a',{html:'<span data-cms-if="ab">Text</span>'})],false);
add('combined markup and visibility budget', [leaf('a',{
  html:markup.repeat(10),visibility:visible(condition(1))})],false);

const cwd = fileURLToPath(new URL('../',import.meta.url));
const perl = spawnSync('perl',['-e',`
use strict;
use warnings;
use JSON::PP ();
require './FHEM/01_FHEMCMS.pm';
my $json = JSON::PP->new->canonical->utf8;
my $cases = $json->decode(do { local $/; <STDIN> });
my @results;
for my $case (@{$cases}) {
    my $before = $json->encode($case->{widgets});
    my $error = FHEMCMS_ValidateWidgetTree($case->{widgets});
    push(@results, {valid => defined($error) ? JSON::PP::false : JSON::PP::true,
        error => $error, unchanged => $before eq $json->encode($case->{widgets}) ? JSON::PP::true : JSON::PP::false});
}
my $slots = FHEMCMS_WidgetTreeSlots('fhem-container');
$slots->[0]{id} = 'mutated';
print $json->encode({results => \\@results,slots => FHEMCMS_WidgetTreeSlots('fhem-container'),
    unknownSlots => FHEMCMS_WidgetTreeSlots('__proto__')});
`],{cwd,input:JSON.stringify(cases),encoding:'utf8',timeout:120000,maxBuffer:1048576});
assert.equal(perl.error, undefined);
assert.equal(perl.status, 0, perl.stderr);
assert.equal(perl.stderr, '', 'the structural validator must not emit warnings');
const backend = JSON.parse(perl.stdout);
assert.equal(backend.results.length, cases.length);

test('one deployable JSON contract supplies immutable frontend and isolated backend metadata', () => {
  const source = JSON.parse(readFileSync(new URL('../FHEM/lib/FHEMCMS/widget-tree-contract.json',import.meta.url),'utf8'));
  assert.deepEqual(widgetTreeContract,source);
  assert.deepEqual(backend.slots,widgetSlots('fhem-container'));
  assert.deepEqual(backend.unknownSlots,[]);
  assert.throws(() => { widgetTreeContract.limits.widgets = 201; });
  assert.throws(() => { widgetTreeContract.slots['fhem-container'][0].label = 'Changed'; });
});
test('native number serialization does not define a canonical wire format', t => {
  const result = spawnSync('perl',['-MJSON::PP','-e',
    'print JSON::PP->new->encode(JSON::PP->new->decode(q([0.000001])))'],
  {cwd,encoding:'utf8',timeout:5000});
  assert.equal(result.error,undefined);
  assert.equal(result.status,0,result.stderr);
  const frontend = JSON.stringify([0.000001]);
  assert.deepEqual(JSON.parse(result.stdout),JSON.parse(frontend));
  t.diagnostic(`Same value, native encoded bytes: JS ${Buffer.byteLength(frontend)}, Perl ${Buffer.byteLength(result.stdout)}; `
    + 'the future wire contract must bound the actual transport payload.');
});
for (const [index, fixture] of cases.entries()) {
  test(`JS/Perl contract: ${fixture.name}`, () => {
    const before = JSON.stringify(fixture.widgets);
    if (fixture.valid) createWidgetTree(fixture.widgets);
    else assert.throws(() => createWidgetTree(fixture.widgets));
    assert.equal(JSON.stringify(fixture.widgets),before,'JS validation preserves the input');
    assert.equal(backend.results[index].valid,fixture.valid,backend.results[index].error);
    assert.equal(backend.results[index].unchanged,true,'Perl validation preserves the input');
  });
}
