import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planWizardBento } from '../www/fhem-cms/js/wizard-bento-layout.js';
import { validateFreeformWidget } from '../www/fhem-cms/js/fcui-freeform-layout.js';

const canvas = (width, height) => ({ width, height, scaling: 'fit', snapGrid: 5, mobileBehavior: 'stack' });
const item = (id, fields = {}) => ({ id, priority: 5, columns: 1,
  minWidth: 100, minHeight: 80, height: 100, stretchable: false, ...fields });
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w
  && a.y < b.y + b.h && b.y < a.y + a.h;

test('bento layout is deterministic, bounded, and respects gaps and minimums', () => {
  for (const [width, height, columns, margin, gap] of [
    [390, 844, 2, 16, 12], [844, 390, 4, 16, 12],
    [1024, 768, 8, 24, 16], [768, 1024, 6, 24, 16],
    [1920, 1080, 12, 24, 16],
  ]) {
    const items = Array.from({ length: 17 }, (_, i) => item(`w${i}`, {
      priority: i % 4 + 1, columns: i % 3 + 1, height: 100 + 10 * (i % 3),
      stretchable: i % 2 === 0,
    }));
    const options = { columns, margin, gap, top: 64 };
    const first = planWizardBento(items, canvas(width, height), options);
    assert.deepEqual(first, planWizardBento(items, canvas(width, height), options));
    assert.equal(first.rectangles.length, items.length);
    assert.equal(items[0].columns, 1);
    for (const [i, widget] of first.rectangles.entries()) {
      validateFreeformWidget(widget, first.canvas);
      assert.ok(widget.rect.x >= margin && widget.rect.y >= 64 + margin);
      assert.ok(widget.rect.x + widget.rect.w <= width - margin);
      assert.ok(widget.rect.w >= 100 && widget.rect.h >= 80);
      for (const other of first.rectangles.slice(i + 1)) assert.equal(overlaps(widget.rect, other.rect), false);
    }
    assert.ok(first.whitespace >= 0 && first.whitespace <= 1);
    assert.equal(first.whitespaceTargetMet, first.whitespace >= 0.25 && first.whitespace <= 0.30);
  }
});

test('stretching fills available row without distorting non-stretchable widgets', () => {
  const result = planWizardBento([
    item('fixed', { height: 100 }),
    item('flexible', { height: 120, stretchable: true }),
  ], canvas(600, 400), { columns: 4, margin: 20, gap: 10 });
  const [fixed, flexible] = result.rectangles;
  assert.equal(fixed.rect.h, 100);
  assert.equal(flexible.rect.h, 120);
  assert.equal(flexible.rect.x + flexible.rect.w, 580);
  assert.equal(flexible.rect.x - fixed.rect.x - fixed.rect.w, 10);
  assert.deepEqual(result.rectangles, [
    { id: 'fixed', rect: { x: 20, y: 20, w: 133, h: 100, z: 1 } },
    { id: 'flexible', rect: { x: 163, y: 20, w: 417, h: 120, z: 1 } },
  ]);
});

test('row balancing never shrinks a later fixed widget below its minimum width', () => {
  const result = planWizardBento([
    item('flexible', {minWidth:10, minHeight:10, height:20, stretchable:true}),
    item('fixed', {minWidth:70, minHeight:10, height:20}),
  ], canvas(200, 300), {columns:4, margin:20, gap:20, step:20});
  assert.equal(result.rectangles.length, 2);
  const [flexible, fixed] = result.rectangles;
  assert.ok(fixed.rect.w >= 70);
  assert.ok(flexible.rect.x + flexible.rect.w + 20 <= fixed.rect.x);
  assert.ok(fixed.rect.x + fixed.rect.w <= 180);
});

test('row balancing tries a later flexible widget when the first expansion is unsafe', () => {
  const result = planWizardBento([
    item('first', {minWidth:10, minHeight:10, height:20, stretchable:true}),
    item('fixed', {minWidth:70, minHeight:10, height:20}),
    item('last', {minWidth:10, minHeight:10, height:20, stretchable:true}),
  ], canvas(300, 300), {columns:6, margin:20, gap:20, step:20});
  const [first, fixed, last] = result.rectangles;
  assert.ok(fixed.rect.w >= 70);
  assert.equal(first.rect.w, 20);
  assert.equal(last.rect.x + last.rect.w, 280);
});

test('row balancing keeps minimum widths over rounded column boundaries', () => {
  for (let width = 200; width <= 400; width += 10) {
    for (let columns = 2; columns <= 6; columns++) {
      for (let minWidth = 30; minWidth <= 90; minWidth += 10) {
        const items = [
          item('first', {minWidth:10, minHeight:10, height:20, stretchable:true}),
          item('second', {minWidth, minHeight:10, height:20}),
        ];
        let result;
        try {
          result = planWizardBento(items, canvas(width, 300),
            {columns, margin:20, gap:20, step:20});
        } catch (error) {
          assert.match(error.message, /zu schmal|passt nicht/,
            'only genuinely undersized grids or widgets may be rejected');
          assert.doesNotMatch(error.message, /Widget „second“ ist zu schmal/,
            `balancing must preserve a valid initial placement (${width}/${columns}/${minWidth})`);
          continue;
        }
        for (const [index, rectangle] of result.rectangles.entries()) {
          assert.ok(rectangle.rect.w >= items.find(entry => entry.id === rectangle.id).minWidth);
          for (const other of result.rectangles.slice(index + 1)) assert.equal(overlaps(rectangle.rect, other.rect), false);
        }
      }
    }
  }
});

test('20 pixel base grid aligns every generated widget without violating minimums', () => {
  for (const [width, height, columns] of [[390,844,2], [844,390,4],
    [1024,768,8], [768,1024,6], [1920,1080,12]]) {
    const items = Array.from({length:12}, (_, index) => item(`w${index}`, {
      columns: index % 3 + 1, height: 101 + index, stretchable: index % 2 === 0,
    }));
    const result = planWizardBento(items, {...canvas(width, height), snapGrid:20},
      {columns, margin:16, gap:12, top:64, step:20});
    for (const {rect} of result.rectangles) {
      assert.ok([rect.x, rect.y, rect.w, rect.h].every(value => value % 20 === 0));
      assert.ok(rect.x >= 16 && rect.y >= 80 && rect.x + rect.w <= width - 16);
      assert.ok(rect.w >= 100 && rect.h >= 101);
    }
    for (const [index, entry] of result.rectangles.entries()) {
      for (const other of result.rectangles.slice(index + 1)) assert.equal(overlaps(entry.rect, other.rect), false);
    }
  }
});

test('layout rejects invalid metadata, duplicate IDs and impossible dimensions explicitly', () => {
  const options = { columns: 2, margin: 16, gap: 12 };
  assert.throws(() => planWizardBento([item('x'), item('x')], canvas(390, 844), options), /eindeutig/);
  assert.throws(() => planWizardBento([item('x', { minWidth: 500 })], canvas(390, 844), options), /passt nicht/);
  assert.throws(() => planWizardBento([item('x', { priority: 0 })], canvas(390, 844), options), /Metadaten/);
  assert.throws(() => planWizardBento([item('x', { priority: 12 })], canvas(390, 844), options), /Metadaten/);
  assert.doesNotThrow(() => planWizardBento([item('x', { priority: 11 })], canvas(390, 844), options));
  assert.throws(() => planWizardBento([item('x', { height: 7680 })], canvas(390, 844), options), /maximale Canvas/);
  assert.throws(() => planWizardBento([], canvas(200, 200), { columns: 12, margin: 30, gap: 20 }), /zu schmal/);
});
