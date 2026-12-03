(() => {
  'use strict';

  // Save & share for printable generators without per-tool code. Load after game-template.js and add:
  //   <button type="button" data-form-template="bingo-generator" data-template-root="#form"
  //           data-template-main="#terms" data-template-title="#title"
  //           data-template-generate="#form" data-template-toggles="[data-mode]">
  // The button snapshots every input/select/textarea under the root (skip a block with data-template-skip)
  // and restores them from ?template= / ?localTemplate=. Server side: services/games/formTemplateGame.js.
  const zh = document.documentElement.lang.startsWith('zh');
  const tr = (chinese, english) => zh ? chinese : english;
  const SKIP = new Set(['file', 'search', 'password', 'hidden', 'button', 'submit', 'reset', 'image', 'color']);

  function controls(root) {
    let anonymous = 0;
    return [...root.querySelectorAll('input, select, textarea')]
      .filter((el) => !SKIP.has(el.type) && !el.readOnly && !el.closest('[data-template-skip], dialog'))
      .map((el) => {
        let key;
        if (el.id) key = '#' + el.id;
        else if (el.name && (el.type === 'checkbox' || el.type === 'radio')) key = el.name + '=' + el.value;
        else if (el.name) key = el.name;
        else key = '@' + anonymous++;
        return { el, key };
      });
  }

  function keyOf(root, selector) {
    const target = selector && document.querySelector(selector);
    return target ? controls(root).find((item) => item.el === target)?.key || '' : '';
  }

  function isOn(button) {
    return button.getAttribute('aria-pressed') === 'true' || button.getAttribute('aria-selected') === 'true'
      || button.classList.contains('active') || button.classList.contains('is-selected') || button.classList.contains('is-active');
  }

  function fire(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function bindButton(button) {
    const root = document.querySelector(button.dataset.templateRoot || 'main') || document.body;
    const toggleSelectors = (button.dataset.templateToggles || '').split('||').map((s) => s.trim()).filter(Boolean);

    function getData() {
      const fields = {};
      controls(root).forEach(({ el, key }) => {
        if (el.disabled) return;
        fields[key] = el.type === 'checkbox' || el.type === 'radio' ? el.checked : String(el.value || '');
      });
      const main = keyOf(root, button.dataset.templateMain);
      if (!main || !String(fields[main] || '').trim()) {
        throw new Error(tr('请先输入词语或内容，再保存模板。', 'Add your words or content before saving the template.'));
      }
      const toggles = {};
      toggleSelectors.forEach((selector) => {
        const index = [...root.querySelectorAll(selector)].findIndex(isOn);
        if (index >= 0) toggles[selector] = index;
      });
      const titleField = button.dataset.templateTitle && document.querySelector(button.dataset.templateTitle);
      const title = (titleField?.value || '').trim() || document.title.split(/[·|-]/)[0].trim();
      return { title, main, fields, toggles };
    }

    function restore(data) {
      if (!data || !data.fields) return;
      // Toggles first: they can show or hide the fields that follow (e.g. vocabulary vs Q&A mode).
      toggleSelectors.forEach((selector) => {
        const index = data.toggles?.[selector];
        const target = Number.isInteger(index) ? root.querySelectorAll(selector)[index] : null;
        if (target && !isOn(target)) target.click();
      });
      controls(root).forEach(({ el, key }) => {
        if (!Object.prototype.hasOwnProperty.call(data.fields, key)) return;
        const value = data.fields[key];
        if (el.type === 'checkbox' || el.type === 'radio') {
          if (typeof value !== 'boolean' || el.checked === value) return;
          el.checked = value;
        } else {
          if (typeof value !== 'string') return;
          if (el.tagName === 'SELECT' && ![...el.options].some((option) => option.value === value)) return;
          el.value = value;
        }
        fire(el);
      });
      const generate = button.dataset.templateGenerate && document.querySelector(button.dataset.templateGenerate);
      if (generate) {
        setTimeout(() => {
          if (generate.tagName === 'FORM') generate.requestSubmit();
          else if (!generate.disabled) generate.click();
        }, 60);
      }
    }

    button.disabled = false;
    window.TeacherGameTemplate.bind({ button, gameType: button.dataset.formTemplate, version: 1, getData, restore });
  }

  function start() {
    if (!window.TeacherGameTemplate) return;
    document.querySelectorAll('[data-form-template]').forEach(bindButton);
  }

  // Wait for the page's own scripts to finish setting up before restoring a template over them.
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
})();
