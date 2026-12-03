'use strict';

// Printable generators save their form settings as a template (public/shared/form-template.js).
// The payload is plain data: { title, main, fields: { key: string|boolean }, toggles: { selector: index } }.
// The browser only applies keys that match controls on the tool page, so unknown keys are harmless.

var MAX_BYTES = 48 * 1024;
var MAX_FIELDS = 120;
var MAX_TEXT = 12000;

var TYPES = [
  'bingo-generator', 'worksheet-generator', 'flash-card-generator', 'tarsia-puzzle', 'exit-ticket',
  'speaking-cards', 'character-unscrambler', 'stroke-order-worksheet', 'secret-message', 'maze-generator'
];

function fail(message) {
  var error = new Error(message);
  error.status = 400;
  throw error;
}

function cleanKey(key) {
  return typeof key === 'string' && key.length > 0 && key.length <= 120 && !/[\u0000-\u001f<>]/.test(key);
}

function sanitize(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('This template is empty.');
  var source = input.fields;
  if (!source || typeof source !== 'object' || Array.isArray(source)) fail('This template has no settings.');
  var keys = Object.keys(source);
  if (keys.length > MAX_FIELDS) fail('This template has too many settings.');
  var fields = {};
  keys.forEach(function (key) {
    var value = source[key];
    if (!cleanKey(key)) return;
    if (typeof value === 'boolean') fields[key] = value;
    else if (typeof value === 'string') fields[key] = value.slice(0, MAX_TEXT);
  });
  var main = typeof input.main === 'string' && cleanKey(input.main) ? input.main : '';
  if (!main || typeof fields[main] !== 'string' || !fields[main].trim()) fail('Add some words before saving the template.');
  var toggles = {};
  if (input.toggles && typeof input.toggles === 'object' && !Array.isArray(input.toggles)) {
    Object.keys(input.toggles).slice(0, 20).forEach(function (key) {
      var index = input.toggles[key];
      if (cleanKey(key) && Number.isInteger(index) && index >= 0 && index < 100) toggles[key] = index;
    });
  }
  var title = typeof input.title === 'string' ? input.title.trim().slice(0, 120) : '';
  var data = { title: title, main: main, fields: fields, toggles: toggles };
  if (Buffer.byteLength(JSON.stringify(data)) > MAX_BYTES) fail('This template is too large.');
  return data;
}

// Number of items shown on the community card: lines in the main box, or characters for a single-line field.
function count(payload) {
  var text = payload && payload.fields && payload.fields[payload.main];
  if (typeof text !== 'string') return 0;
  var lines = text.split(/\r?\n/).filter(function (line) { return line.trim(); });
  if (lines.length > 1) return lines.length;
  var parts = text.split(/[、，,;；|\s]+/).filter(Boolean);
  return parts.length > 1 ? parts.length : Array.from(text.replace(/\s/g, '')).length;
}

module.exports = {
  TYPES: TYPES,
  sanitize: sanitize,
  count: count,
  adapters: TYPES.map(function (type) {
    return { type: type, version: 1, templateOnly: true, sanitize: sanitize, count: count };
  })
};
