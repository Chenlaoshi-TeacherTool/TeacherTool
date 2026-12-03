/* 中文词汇课 PPT 生成器 — minimal OOXML (.pptx) writer with click animations.
 *
 * pptxgenjs cannot write animations, so this file writes the package itself:
 * one blank master + layout + theme, 16:9 slides, editable text boxes, shapes,
 * pictures and a <p:timing> main sequence where every "step" is one click.
 *
 * Deck model (all positions in inches on a 13.333 × 7.5 slide):
 *   { title, slides: [{ bg: 'FFFFFF', els: [El, ...] }] }
 *   El = { type: 'text'|'rect'|'line'|'image',
 *          x, y, w, h, name?,
 *          shape?: 'rect'|'roundRect'|'ellipse', fill?: 'RRGGBB', radius?: 0..0.5,
 *          line?: { color, w (pt), dash?: 'dash'|'sysDash'|'sysDot' },
 *          paras?: [{ align?: 'l'|'ctr'|'r', spaceBefore?: pt, runs: [{ t, font: 'zh'|'py'|'en', size (pt), bold?, italic?, color? }] }],
 *          anchor?: 't'|'ctr'|'b', inset?: inches,
 *          data?: Uint8Array, ext?: 'png'|'jpeg' (images),
 *          anims?: [{ step: 1-based click number, fx: 'appear'|'fade'|'fly'|'disappear'|'fadeOut'|'teeter'|'fall',
 *                   dur?: ms (fall), delay?: ms after the click,
 *                   rise?: inches the fall starts above the end (same for every part of one apple),
 *                   on?: key of the element that triggers it (instead of step), from?/to?: [dx, dy] inches for 'path' }],
 *          key?: name other elements' triggers use for this one }
 *          'path' moves an element between two offsets from where it was laid out; a later path on the
 *          same element starts from where an earlier one ended, so give it that offset as `from`.
 *          Anims with `on` play when that element is clicked (a PowerPoint trigger), not on the next click.
 *          'teeter' rocks a picture (the tree shakes); 'fall' drops it from above the slide to its
 *          own position, which may lie below the slide so it falls right through.
 * Fonts: { zh, py, en } typeface names.
 */
(function (root) {
  'use strict';

  var EMU = 914400;
  var SLIDE_W = 12192000;
  var SLIDE_H = 6858000;

  var NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  var REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  var R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  var HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  function emu(inches) { return Math.round((Number(inches) || 0) * EMU); }

  function esc(value) {
    return String(value == null ? '' : value)
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function hex(color, fallback) {
    var c = String(color || fallback || '000000').replace('#', '').toUpperCase();
    return /^[0-9A-F]{6}$/.test(c) ? c : (fallback || '000000');
  }

  function rels(list) {
    return HEAD + '<Relationships xmlns="' + REL_NS + '">' + list.map(function (r) {
      return '<Relationship Id="' + r.id + '" Type="' + (/^http/.test(r.type) ? r.type : R + r.type) + '" Target="' + esc(r.target) + '"/>';
    }).join('') + '</Relationships>';
  }

  /* ---------- shapes ---------- */

  function xfrm(el) {
    return '<a:xfrm><a:off x="' + emu(el.x) + '" y="' + emu(el.y) + '"/><a:ext cx="' + Math.max(0, emu(el.w)) + '" cy="' + Math.max(0, emu(el.h)) + '"/></a:xfrm>';
  }

  function geom(el) {
    var prst = el.type === 'line' ? 'line' : (el.shape || 'rect');
    var av = '<a:avLst/>';
    if (prst === 'roundRect') {
      var r = el.radius == null ? 0.12 : el.radius;
      av = '<a:avLst><a:gd name="adj" fmla="val ' + Math.round(Math.max(0, Math.min(0.5, r)) * 100000) + '"/></a:avLst>';
    }
    return '<a:prstGeom prst="' + prst + '">' + av + '</a:prstGeom>';
  }

  function fillXml(el) {
    if (el.type === 'line') return '';
    return el.fill ? '<a:solidFill><a:srgbClr val="' + hex(el.fill) + '"/></a:solidFill>' : '<a:noFill/>';
  }

  function lineXml(el) {
    var ln = el.line;
    if (!ln) return '<a:ln><a:noFill/></a:ln>';
    return '<a:ln w="' + Math.round((ln.w || 1) * 12700) + '"><a:solidFill><a:srgbClr val="' + hex(ln.color, '333333') + '"/></a:solidFill>' +
      (ln.dash ? '<a:prstDash val="' + ln.dash + '"/>' : '') + '</a:ln>';
  }

  function runXml(run, fonts) {
    var face = fonts[run.font || 'zh'] || fonts.zh;
    var lang = run.font === 'en' || run.font === 'py' ? 'en-US' : 'zh-CN';
    var attrs = ' lang="' + lang + '" altLang="' + (lang === 'zh-CN' ? 'en-US' : 'zh-CN') + '" sz="' + Math.round((run.size || 24) * 100) + '"' +
      (run.bold ? ' b="1"' : ' b="0"') + (run.italic ? ' i="1"' : '') + ' dirty="0"';
    // East-Asian text uses <a:ea>; Latin (pinyin / English) uses <a:latin>. Set both so a teacher's
    // edit in either script keeps the intended face.
    return '<a:r><a:rPr' + attrs + '><a:solidFill><a:srgbClr val="' + hex(run.color, '1F2D27') + '"/></a:solidFill>' +
      '<a:latin typeface="' + esc(face) + '"/><a:ea typeface="' + esc(run.font === 'zh' || !run.font ? face : fonts.zh) + '"/><a:cs typeface="' + esc(face) + '"/>' +
      '</a:rPr><a:t>' + esc(run.t) + '</a:t></a:r>';
  }

  function txBody(el, fonts) {
    var inset = emu(el.inset == null ? 0.08 : el.inset);
    var anchor = el.anchor || 'ctr';
    var paras = (el.paras && el.paras.length ? el.paras : [{ runs: [] }]).map(function (p) {
      var ppr = '<a:pPr algn="' + (p.align || 'ctr') + '">' +
        '<a:lnSpc><a:spcPct val="' + Math.round((p.lineSpacing || 1) * 100000) + '"/></a:lnSpc>' +
        (p.spaceBefore ? '<a:spcBef><a:spcPts val="' + Math.round(p.spaceBefore * 100) + '"/></a:spcBef>' : '') +
        '<a:buNone/></a:pPr>';
      var runs = (p.runs || []).filter(function (r) { return r && r.t !== ''; });
      var end = runs.length ? runs[runs.length - 1] : (p.runs && p.runs[0]) || { size: 18 };
      return '<a:p>' + ppr + runs.map(function (r) { return runXml(r, fonts); }).join('') +
        '<a:endParaRPr lang="zh-CN" altLang="en-US" sz="' + Math.round((end.size || 18) * 100) + '" dirty="0"/></a:p>';
    }).join('');
    return '<p:txBody><a:bodyPr wrap="square" lIns="' + inset + '" tIns="' + inset + '" rIns="' + inset + '" bIns="' + inset + '" rtlCol="0" anchor="' + anchor + '"><a:noAutofit/></a:bodyPr><a:lstStyle/>' + paras + '</p:txBody>';
  }

  function spXml(el, id, fonts) {
    var name = esc(el.name || (el.type === 'text' ? 'Text ' : 'Shape ') + id);
    var isText = el.type === 'text';
    return '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="' + name + '"/><p:cNvSpPr' + (isText && !el.fill && !el.line ? ' txBox="1"' : '') + '/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr>' + xfrm(el) + geom(el) + fillXml(el) + lineXml(el) + '</p:spPr>' +
      (el.type === 'line' ? '' : txBody(el, fonts)) + '</p:sp>';
  }

  function picXml(el, id, relId) {
    return '<p:pic><p:nvPicPr><p:cNvPr id="' + id + '" name="' + esc(el.name || 'Picture ' + id) + '" descr="' + esc(el.descr || '') + '"/>' +
      '<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>' +
      '<p:blipFill><a:blip r:embed="' + relId + '"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
      '<p:spPr>' + xfrm(el) + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
      (el.line ? lineXml(el) : '') + '</p:spPr></p:pic>';
  }

  /* ---------- animations ---------- */

  var PRESET = {
    appear: { id: 1, cls: 'entr', sub: 0 },
    fade: { id: 10, cls: 'entr', sub: 0 },
    fly: { id: 2, cls: 'entr', sub: 4 },
    disappear: { id: 1, cls: 'exit', sub: 0 },
    fadeOut: { id: 10, cls: 'exit', sub: 0 },
    teeter: { id: 32, cls: 'emph', sub: 0 },
    path: { id: 0, cls: 'path', sub: 0 },
    fall: { id: 2, cls: 'entr', sub: 1 }
  };

  function timing(effects, triggers) {
    // effects: [{ spid, step | on, fx, grpId, isSp, ... }]; triggers: key → spid
    if (!effects.length) return '';
    var n = 2;
    function next() { n += 1; return n; }
    function tgt(spid) { return '<p:tgtEl><p:spTgt spid="' + spid + '"/></p:tgtEl>'; }
    function setVis(spid, val, delay) {
      return '<p:set><p:cBhvr><p:cTn id="' + next() + '" dur="1" fill="hold"><p:stCondLst><p:cond delay="' + (delay || 0) + '"/></p:stCondLst></p:cTn>' +
        tgt(spid) + '<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="' + val + '"/></p:to></p:set>';
    }
    function fadeFx(spid, dir) {
      return '<p:animEffect transition="' + dir + '" filter="fade"><p:cBhvr><p:cTn id="' + next() + '" dur="500"/>' + tgt(spid) + '</p:cBhvr></p:animEffect>';
    }
    function animProp(spid, attr, from, to, dur) {
      return '<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="' + next() + '" dur="' + (dur || 500) + '" fill="hold"/>' + tgt(spid) +
        '<p:attrNameLst><p:attrName>' + attr + '</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst>' +
        '<p:tav tm="0"><p:val><p:strVal val="' + from + '"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="' + to + '"/></p:val></p:tav></p:tavLst></p:anim>';
    }
    function behaviours(e) {
      switch (e.fx) {
        case 'fade': return setVis(e.spid, 'visible') + fadeFx(e.spid, 'in');
        case 'fly': return setVis(e.spid, 'visible') + animProp(e.spid, 'ppt_x', '#ppt_x', '#ppt_x') + animProp(e.spid, 'ppt_y', '1+#ppt_h/2', '#ppt_y');
        case 'fall': return setVis(e.spid, 'visible') + animProp(e.spid, 'ppt_x', '#ppt_x', '#ppt_x', e.dur || 2000) + animProp(e.spid, 'ppt_y', e.rise ? '#ppt_y-' + (e.rise / 7.5).toFixed(4) : '0-#ppt_h/2', '#ppt_y', e.dur || 2000);
        case 'teeter': return [[0, 100, 120000], [200, 200, -240000], [400, 200, 240000], [600, 200, -240000], [800, 200, 120000]].map(function (r) {
          return '<p:animRot by="' + r[2] + '"><p:cBhvr><p:cTn id="' + next() + '" dur="' + r[1] + '" fill="hold"><p:stCondLst><p:cond delay="' + r[0] + '"/></p:stCondLst></p:cTn>' +
            tgt(e.spid) + '<p:attrNameLst><p:attrName>r</p:attrName></p:attrNameLst></p:cBhvr></p:animRot>';
        }).join('');
        case 'path': {
          var pt = function (v) { return (v[0] / 13.333).toFixed(5) + ' ' + (v[1] / 7.5).toFixed(5); };
          return '<p:animMotion origin="layout" path="M ' + pt(e.from || [0, 0]) + ' L ' + pt(e.to || [0, 0]) + ' E" pathEditMode="relative" ptsTypes="">' +
            '<p:cBhvr><p:cTn id="' + next() + '" dur="' + (e.dur || 1000) + '" fill="hold"/>' + tgt(e.spid) +
            '<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr></p:animMotion>';
        }
        case 'disappear': return setVis(e.spid, 'hidden');
        case 'fadeOut': return fadeFx(e.spid, 'out') + setVis(e.spid, 'hidden', 499);
        default: return setVis(e.spid, 'visible');
      }
    }

    function effectsXml(group) {
      return group.map(function (e, i) {
        var p = PRESET[e.fx] || PRESET.appear;
        var id = next();
        return '<p:par><p:cTn id="' + id + '" presetID="' + p.id + '" presetClass="' + p.cls + '" presetSubtype="' + p.sub + '" fill="hold" grpId="' + e.grpId + '" nodeType="' + (i === 0 ? 'clickEffect' : 'withEffect') + '">' +
          '<p:stCondLst><p:cond delay="' + (e.delay || 0) + '"/></p:stCondLst><p:childTnLst>' + behaviours(e) + '</p:childTnLst></p:cTn></p:par>';
      }).join('');
    }

    var steps = [];
    effects.forEach(function (e) { if (e.step) (steps[e.step] = steps[e.step] || []).push(e); });
    var clicks = steps.filter(Boolean).map(function (group) {
      var outer = next();
      var inner = next();
      var body = effectsXml(group);
      return '<p:par><p:cTn id="' + outer + '" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>' +
        '<p:par><p:cTn id="' + inner + '" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>' + body + '</p:childTnLst></p:cTn></p:par>' +
        '</p:childTnLst></p:cTn></p:par>';
    }).join('');

    // One interactive sequence per trigger shape, as PowerPoint writes them.
    var byTrigger = {};
    effects.forEach(function (e) { if (!e.step && e.on && triggers[e.on]) (byTrigger[e.on] = byTrigger[e.on] || []).push(e); });
    var interactive = Object.keys(byTrigger).map(function (key) {
      var spid = triggers[key];
      var click = '<p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="' + spid + '"/></p:tgtEl></p:cond>';
      var seqId = next();
      var outer = next();
      var inner = next();
      return '<p:seq concurrent="1" nextAc="seek"><p:cTn id="' + seqId + '" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq">' +
        '<p:stCondLst>' + click + '</p:stCondLst><p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync><p:childTnLst>' +
        '<p:par><p:cTn id="' + outer + '" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>' +
        '<p:par><p:cTn id="' + inner + '" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>' + effectsXml(byTrigger[key]) + '</p:childTnLst></p:cTn></p:par>' +
        '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn><p:nextCondLst>' + click + '</p:nextCondLst></p:seq>';
    }).join('');
    if (!clicks && !interactive) return '';

    var builds = {};
    effects.forEach(function (e) { if (e.isSp && (e.step || triggers[e.on])) builds[e.spid + ':' + e.grpId] = '<p:bldP spid="' + e.spid + '" grpId="' + e.grpId + '" animBg="1"/>'; });
    var bld = Object.keys(builds).map(function (k) { return builds[k]; }).join('');

    return '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>' +
      (clicks ? '<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>' + clicks + '</p:childTnLst></p:cTn>' +
      '<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>' +
      '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>' : '') + interactive +
      '</p:childTnLst></p:cTn></p:par></p:tnLst>' + (bld ? '<p:bldLst>' + bld + '</p:bldLst>' : '') + '</p:timing>';
  }

  /* ---------- slide ---------- */

  function slideXml(slide, fonts, media) {
    var id = 1;
    var effects = [];
    var triggers = {};
    var relList = [{ id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }];
    var shapes = (slide.els || []).map(function (el) {
      id += 1;
      var xml;
      if (el.type === 'image') {
        if (!el.data) return '';
        var m = media.add(el.data, el.ext);
        var relId = 'rId' + (relList.length + 1);
        relList.push({ id: relId, type: 'image', target: '../media/' + m });
        xml = picXml(el, id, relId);
      } else {
        xml = spXml(el, id, fonts);
      }
      var groups = 0;
      // A picture without data is left out, so it must not get an animation either.
      if (xml && el.key) triggers[el.key] = id;
      if (xml) (el.anims || []).forEach(function (a) {
        effects.push({ spid: id, step: a.step, on: a.on, fx: a.fx, dur: a.dur, delay: a.delay, rise: a.rise, from: a.from, to: a.to, grpId: groups, isSp: el.type !== 'image' });
        groups += 1;
      });
      return xml;
    }).join('');
    // Stable order: by click, then by the order elements were declared.
    effects.sort(function (a, b) { return (a.step || 0) - (b.step || 0); });
    var bg = slide.bg ? '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="' + hex(slide.bg) + '"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>' : '';
    var xml = HEAD + '<p:sld ' + NS + '><p:cSld>' + bg + '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
      '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
      shapes + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>' + timing(effects, triggers) + '</p:sld>';
    return { xml: xml, rels: rels(relList) };
  }

  /* ---------- fixed parts ---------- */

  function themeXml(fonts) {
    var fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
    var ln = function (w) { return '<a:ln w="' + w + '" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:miter lim="800000"/></a:ln>'; };
    return HEAD + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="CLS Teaching Tools">' +
      '<a:themeElements><a:clrScheme name="CLS">' +
      '<a:dk1><a:srgbClr val="1F2D27"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>' +
      '<a:dk2><a:srgbClr val="194F45"/></a:dk2><a:lt2><a:srgbClr val="F6F3EA"/></a:lt2>' +
      '<a:accent1><a:srgbClr val="356E57"/></a:accent1><a:accent2><a:srgbClr val="C8553D"/></a:accent2>' +
      '<a:accent3><a:srgbClr val="E0A43B"/></a:accent3><a:accent4><a:srgbClr val="3D6FA8"/></a:accent4>' +
      '<a:accent5><a:srgbClr val="8A5BA8"/></a:accent5><a:accent6><a:srgbClr val="2E9C8F"/></a:accent6>' +
      '<a:hlink><a:srgbClr val="3D6FA8"/></a:hlink><a:folHlink><a:srgbClr val="8A5BA8"/></a:folHlink></a:clrScheme>' +
      '<a:fontScheme name="CLS"><a:majorFont><a:latin typeface="' + esc(fonts.en) + '"/><a:ea typeface="' + esc(fonts.zh) + '"/><a:cs typeface=""/></a:majorFont>' +
      '<a:minorFont><a:latin typeface="' + esc(fonts.en) + '"/><a:ea typeface="' + esc(fonts.zh) + '"/><a:cs typeface=""/></a:minorFont></a:fontScheme>' +
      '<a:fmtScheme name="CLS"><a:fillStyleLst>' + fill + fill + fill + '</a:fillStyleLst>' +
      '<a:lnStyleLst>' + ln(6350) + ln(12700) + ln(19050) + '</a:lnStyleLst>' +
      '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
      '<a:bgFillStyleLst>' + fill + fill + fill + '</a:bgFillStyleLst></a:fmtScheme></a:themeElements>' +
      '<a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';
  }

  var EMPTY_TREE = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>';

  function masterXml() {
    var lvl = '<a:lvl1pPr><a:defRPr sz="2400"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr>';
    return HEAD + '<p:sldMaster ' + NS + '><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>' + EMPTY_TREE + '</p:cSld>' +
      '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
      '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' +
      '<p:txStyles><p:titleStyle>' + lvl + '</p:titleStyle><p:bodyStyle>' + lvl + '</p:bodyStyle><p:otherStyle>' + lvl + '</p:otherStyle></p:txStyles></p:sldMaster>';
  }

  function layoutXml() {
    return HEAD + '<p:sldLayout ' + NS + ' type="blank" preserve="1"><p:cSld name="Blank">' + EMPTY_TREE + '</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';
  }

  function contentTypes(slideCount, exts) {
    var defaults = { rels: 'application/vnd.openxmlformats-package.relationships+xml', xml: 'application/xml' };
    if (exts.png) defaults.png = 'image/png';
    if (exts.jpeg) defaults.jpeg = 'image/jpeg';
    var x = HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      Object.keys(defaults).map(function (k) { return '<Default Extension="' + k + '" ContentType="' + defaults[k] + '"/>'; }).join('');
    var pml = 'application/vnd.openxmlformats-officedocument.presentationml.';
    x += '<Override PartName="/ppt/presentation.xml" ContentType="' + pml + 'presentation.main+xml"/>' +
      '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="' + pml + 'slideMaster+xml"/>' +
      '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="' + pml + 'slideLayout+xml"/>' +
      '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
      '<Override PartName="/ppt/presProps.xml" ContentType="' + pml + 'presProps+xml"/>' +
      '<Override PartName="/ppt/viewProps.xml" ContentType="' + pml + 'viewProps+xml"/>' +
      '<Override PartName="/ppt/tableStyles.xml" ContentType="' + pml + 'tableStyles+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>';
    for (var i = 1; i <= slideCount; i++) x += '<Override PartName="/ppt/slides/slide' + i + '.xml" ContentType="' + pml + 'slide+xml"/>';
    return x + '</Types>';
  }

  /**
   * Wraps an unmodified TrueType font in an uncompressed Embedded OpenType (EOT 2.1) header,
   * the form PowerPoint keeps in ppt/fonts/*.fntdata. The font bytes themselves are untouched.
   */
  function toEot(ttf) {
    var src = ttf instanceof Uint8Array ? ttf : new Uint8Array(ttf);
    var dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
    var tables = {};
    for (var i = 0, n = dv.getUint16(4); i < n; i++) {
      var rec = 12 + i * 16;
      var tag = String.fromCharCode(src[rec], src[rec + 1], src[rec + 2], src[rec + 3]);
      tables[tag] = { off: dv.getUint32(rec + 8), len: dv.getUint32(rec + 12) };
    }
    var os2 = tables['OS/2'].off;
    var head = tables.head.off;
    var name = tables.name.off;
    function nameStr(id) {
      var count = dv.getUint16(name + 2);
      var strOff = name + dv.getUint16(name + 4);
      var fallback = null;
      for (var k = 0; k < count; k++) {
        var r = name + 6 + k * 12;
        if (dv.getUint16(r) !== 3 || dv.getUint16(r + 6) !== id) continue;
        var s = { off: strOff + dv.getUint16(r + 10), len: dv.getUint16(r + 8) };
        if (dv.getUint16(r + 4) === 0x409) { fallback = s; break; }
        fallback = fallback || s;
      }
      if (!fallback) return new Uint8Array(2);
      var out = new Uint8Array(fallback.len + 2); // PowerPoint stores names with a UTF-16 null terminator
      for (var b = 0; b + 1 < fallback.len; b += 2) { out[b] = src[fallback.off + b + 1]; out[b + 1] = src[fallback.off + b]; } // UTF-16BE → LE
      return out;
    }
    var names = [nameStr(1), nameStr(2), nameStr(5), nameStr(4)]; // family, style, version, full name
    // 82 fixed bytes; each name = size + bytes, with a padding word before names 2–4; then padding5 +
    // empty root string; then the EOT 2.2 tail (root checksum, EUDC code page, padding, signature, EUDC) as PowerPoint writes it.
    var headerSize = 82 + names.reduce(function (a, s) { return a + 2 + s.length; }, 0) + 3 * 2 + 4 + 20;
    var total = headerSize + src.length;
    var out = new Uint8Array(total);
    var o = new DataView(out.buffer);
    var p = 0;
    function u32(v) { o.setUint32(p, v >>> 0, true); p += 4; }
    function u16(v) { o.setUint16(p, v, true); p += 2; }
    function u8(v) { o.setUint8(p, v); p += 1; }
    u32(total);
    u32(src.length);
    u32(0x00020002);
    u32(0); // flags: not compressed, not obfuscated
    for (var q = 0; q < 10; q++) u8(src[os2 + 32 + q]); // PANOSE
    u8(0); // charset (ANSI), as PowerPoint writes it
    u8(dv.getUint16(os2 + 62) & 1); // italic
    u32(dv.getUint16(os2 + 4)); // weight
    u16(dv.getUint16(os2 + 8)); // fsType
    u16(0x504C); // magic
    for (q = 0; q < 4; q++) u32(dv.getUint32(os2 + 42 + q * 4));
    var os2Version = dv.getUint16(os2);
    u32(os2Version >= 1 ? dv.getUint32(os2 + 78) : 0);
    u32(os2Version >= 1 ? dv.getUint32(os2 + 82) : 0);
    u32(dv.getUint32(head + 8)); // checkSumAdjustment
    u32(0); u32(0); u32(0); u32(0); // reserved
    u16(0); // padding1
    names.forEach(function (s, idx) {
      if (idx) u16(0); // padding2..4
      u16(s.length);
      out.set(s, p); p += s.length;
    });
    u16(0); // padding5
    u16(0); // root string size
    u32(0x50475342); // root string checksum (empty root string), as PowerPoint writes it
    u32(1252); // EUDC code page
    u16(0); // padding6
    u16(0); // signature size
    u32(0); // EUDC flags
    u32(0); // EUDC font size
    out.set(src, p);
    return out;
  }

  /** Returns { path: string | Uint8Array } for every part of the package. */
  function buildFiles(deck) {
    var fonts = Object.assign({ zh: 'KaiTi', py: 'Arial', en: 'Arial' }, deck.fonts || {});
    var files = {};
    var exts = {};
    var mediaCount = 0;
    var stored = []; // [{ data, name }]: the same picture (e.g. one emoji on many slides) is stored once
    var media = {
      add: function (data, ext) {
        var e = ext === 'jpeg' || ext === 'jpg' ? 'jpeg' : 'png';
        var hit = stored.find(function (m) { return m.data === data; });
        if (hit) return hit.name;
        exts[e] = true;
        mediaCount += 1;
        var name = 'image' + mediaCount + '.' + e;
        files['ppt/media/' + name] = data;
        stored.push({ data: data, name: name });
        return name;
      }
    };
    var slides = deck.slides || [];
    slides.forEach(function (slide, i) {
      var s = slideXml(slide, fonts, media);
      files['ppt/slides/slide' + (i + 1) + '.xml'] = s.xml;
      files['ppt/slides/_rels/slide' + (i + 1) + '.xml.rels'] = s.rels;
    });

    files['[Content_Types].xml'] = contentTypes(slides.length, exts);
    files['_rels/.rels'] = rels([
      { id: 'rId1', type: 'officeDocument', target: 'ppt/presentation.xml' },
      { id: 'rId2', type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', target: 'docProps/core.xml' },
      { id: 'rId3', type: 'extended-properties', target: 'docProps/app.xml' }
    ]);

    var now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    files['docProps/core.xml'] = HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + esc(deck.title || 'Vocabulary') + '</dc:title><dc:creator>CLS Teaching Tools</dc:creator>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>';
    files['docProps/app.xml'] = HEAD + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
      '<Application>Microsoft Office PowerPoint</Application><PresentationFormat>Widescreen</PresentationFormat><Slides>' + slides.length + '</Slides></Properties>';

    var presRels = [
      { id: 'rId1', type: 'slideMaster', target: 'slideMasters/slideMaster1.xml' },
      { id: 'rId2', type: 'theme', target: 'theme/theme1.xml' },
      { id: 'rId3', type: 'presProps', target: 'presProps.xml' },
      { id: 'rId4', type: 'viewProps', target: 'viewProps.xml' },
      { id: 'rId5', type: 'tableStyles', target: 'tableStyles.xml' }
    ];
    var sldIds = slides.map(function (s, i) {
      presRels.push({ id: 'rId' + (6 + i), type: 'slide', target: 'slides/slide' + (i + 1) + '.xml' });
      return '<p:sldId id="' + (256 + i) + '" r:id="rId' + (6 + i) + '"/>';
    }).join('');
    // Embedded fonts (e.g. Andika for pinyin): ppt/fonts/fontN.fntdata, referenced from presentation.xml.
    var fontXml = '';
    var fontNo = 0;
    (deck.embeddedFonts || []).forEach(function (f) {
      var styles = '';
      ['regular', 'bold', 'italic', 'boldItalic'].forEach(function (style) {
        if (!f[style]) return;
        fontNo += 1;
        var rid = 'rId' + (6 + slides.length + fontNo - 1);
        var data = toEot(f[style]); // PowerPoint's .fntdata is EOT (checked against a PowerPoint-saved file)
        files['ppt/fonts/font' + fontNo + '.fntdata'] = data;
        presRels.push({ id: rid, type: 'font', target: 'fonts/font' + fontNo + '.fntdata' });
        styles += '<p:' + style + ' r:id="' + rid + '"/>';
      });
      if (styles) fontXml += '<p:embeddedFont><p:font typeface="' + esc(f.typeface) + '"' + (f.panose ? ' panose="' + esc(f.panose) + '"' : '') + ' pitchFamily="' + (f.pitchFamily || 2) + '" charset="0"/>' + styles + '</p:embeddedFont>';
    });
    if (fontNo) {
      files['[Content_Types].xml'] = files['[Content_Types].xml'].replace('<Default Extension="xml"', '<Default Extension="fntdata" ContentType="application/x-fontdata"/><Default Extension="xml"');
    }
    // With an embedded font, keep the whole font when the teacher re-saves (no subsetting), so pinyin
    // typed later on a computer without the font still has every glyph.
    files['ppt/presentation.xml'] = HEAD + '<p:presentation ' + NS + (fontNo ? ' embedTrueTypeFonts="1"' : ' saveSubsetFonts="1"') + '>' +
      '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
      (sldIds ? '<p:sldIdLst>' + sldIds + '</p:sldIdLst>' : '') +
      '<p:sldSz cx="' + SLIDE_W + '" cy="' + SLIDE_H + '"/><p:notesSz cx="6858000" cy="9144000"/>' +
      (fontXml ? '<p:embeddedFontLst>' + fontXml + '</p:embeddedFontLst>' : '') + '</p:presentation>';
    files['ppt/_rels/presentation.xml.rels'] = rels(presRels);
    files['ppt/presProps.xml'] = HEAD + '<p:presentationPr ' + NS + '/>';
    files['ppt/viewProps.xml'] = HEAD + '<p:viewPr ' + NS + '><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>';
    files['ppt/tableStyles.xml'] = HEAD + '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>';
    files['ppt/theme/theme1.xml'] = themeXml(fonts);
    files['ppt/slideMasters/slideMaster1.xml'] = masterXml();
    files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = rels([
      { id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' },
      { id: 'rId2', type: 'theme', target: '../theme/theme1.xml' }
    ]);
    files['ppt/slideLayouts/slideLayout1.xml'] = layoutXml();
    files['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = rels([{ id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' }]);
    return files;
  }

  /** Zips the package. `JSZip` is passed in so the library loads only when a teacher downloads. */
  function buildPptx(deck, JSZip, type) {
    var files = buildFiles(deck);
    var zip = new JSZip();
    // [Content_Types].xml first, as Office writes it.
    zip.file('[Content_Types].xml', files['[Content_Types].xml']);
    Object.keys(files).forEach(function (path) {
      if (path !== '[Content_Types].xml') zip.file(path, files[path]);
    });
    return zip.generateAsync({
      type: type || 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      compression: 'DEFLATE'
    });
  }

  var api = { buildFiles: buildFiles, buildPptx: buildPptx, toEot: toEot, SLIDE_W_IN: 13.333, SLIDE_H_IN: 7.5 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VocabPptWriter = api;
})(typeof window !== 'undefined' ? window : this);
