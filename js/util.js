/* WishList — shared utilities. Classic script, no build step. */
(function () {
  'use strict';
  const RM = (window.RM = window.RM || {});

  RM.VERSION = '0.5.0';

  RM.uid = function () {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  };

  RM.now = function () { return new Date().toISOString(); };

  RM.escapeHtml = function (value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  const ALLOWED_TAGS = new Set([
    'A', 'B', 'BLOCKQUOTE', 'BR', 'CODE', 'DEL', 'DIV', 'EM', 'H1', 'H2', 'H3', 'H4',
    'HR', 'I', 'IMG', 'LI', 'OL', 'P', 'PRE', 'S', 'SPAN', 'STRONG', 'SUB', 'SUP',
    'TABLE', 'TBODY', 'TD', 'TH', 'THEAD', 'TR', 'U', 'UL'
  ]);
  const ALLOWED_ATTRS = new Set(['href', 'title', 'target', 'rel', 'src', 'alt', 'width', 'height', 'colspan', 'rowspan']);
  const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT']);

  /**
   * Sanitizes rich text coming from the editor or an imported project.
   * Keeps a conservative set of formatting tags, strips scripts/event handlers.
   */
  RM.sanitizeHtml = function (html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html == null ? '' : html);

    // Drop dangerous subtrees entirely.
    tpl.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button,textarea,select').forEach(function (el) {
      el.remove();
    });

    // Unwrap any element that is not on the allow list, preserving its text.
    let changed = true;
    let guard = 0;
    while (changed && guard < 12) {
      changed = false;
      guard += 1;
      tpl.content.querySelectorAll('*').forEach(function (el) {
        if (!ALLOWED_TAGS.has(el.tagName)) {
          const parent = el.parentNode;
          if (!parent) return;
          if (DROP_TAGS.has(el.tagName)) {
            el.remove();
          } else {
            while (el.firstChild) parent.insertBefore(el.firstChild, el);
            parent.removeChild(el);
          }
          changed = true;
        }
      });
    }

    tpl.content.querySelectorAll('*').forEach(function (el) {
      Array.from(el.attributes).forEach(function (attr) {
        const name = attr.name.toLowerCase();
        if (!ALLOWED_ATTRS.has(name) || name.indexOf('on') === 0) {
          el.removeAttribute(attr.name);
          return;
        }
        if ((name === 'href' || name === 'src') && /^\s*(javascript|vbscript|data:text\/html)/i.test(attr.value)) {
          el.removeAttribute(attr.name);
        }
        if (name === 'src' && el.tagName === 'IMG' && !/^(data:image\/|https?:\/\/|\.{0,2}\/)/i.test(attr.value)) {
          el.removeAttribute(attr.name);
        }
      });
      if (el.tagName === 'A') {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    });

    return tpl.innerHTML;
  };

  RM.stripHtml = function (html) {
    if (!html) return '';
    const withBreaks = String(html)
      .replace(/<\s*br\s*\/?\s*>/gi, ' ')
      .replace(/<\s*\/\s*(p|div|li|h[1-6]|tr)\s*>/gi, ' ');
    const tpl = document.createElement('template');
    tpl.innerHTML = withBreaks;
    return (tpl.content.textContent || '').replace(/\s+/g, ' ').trim();
  };

  RM.truncate = function (text, max) {
    const value = String(text == null ? '' : text);
    if (value.length <= max) return value;
    return value.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
  };

  RM.debounce = function (fn, wait) {
    let timer = null;
    return function () {
      const args = arguments;
      const ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, wait);
    };
  };

  RM.download = function (filename, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1500);
  };

  RM.formatDate = function (iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };

  RM.formatDateTime = function (iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  RM.relativeTime = function (iso) {
    if (!iso) return '—';
    const then = new Date(iso).getTime();
    if (isNaN(then)) return String(iso);
    const diff = Date.now() - then;
    const minute = 60000;
    const hour = 60 * minute;
    const day = 24 * hour;
    if (diff < minute) return 'just now';
    if (diff < hour) return Math.floor(diff / minute) + ' min ago';
    if (diff < day) return Math.floor(diff / hour) + ' h ago';
    if (diff < 7 * day) return Math.floor(diff / day) + ' d ago';
    return RM.formatDate(iso);
  };

  RM.initials = function (name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  };

  RM.csvCell = function (value) {
    let text = value == null ? '' : String(value);
    // Neutralize spreadsheet formula injection (=, +, @ and non-numeric -).
    if (/^[=+@\t\r]/.test(text) || (/^-/.test(text) && !/^-?\d+(\.\d+)?$/.test(text))) {
      text = "'" + text;
    }
    if (/[",\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  };

  RM.deepClone = function (value) {
    if (typeof structuredClone === 'function') {
      try { return structuredClone(value); } catch (e) { /* fall through */ }
    }
    return JSON.parse(JSON.stringify(value));
  };

  RM.readFileAsDataUrl = function (file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(reader.error || new Error('Cannot read file')); };
      reader.readAsDataURL(file);
    });
  };

  RM.readFileAsText = function (file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(reader.error || new Error('Cannot read file')); };
      reader.readAsText(file);
    });
  };

  RM.dataUrlToBlob = function (dataUrl) {
    const parts = String(dataUrl || '').split(',');
    const meta = parts[0] || '';
    const mimeMatch = /data:([^;]+)/.exec(meta);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const isBase64 = /;base64/i.test(meta);
    const raw = isBase64 ? atob(parts[1] || '') : decodeURIComponent(parts[1] || '');
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  };

  RM.mimeFromName = function (name) {
    const ext = String(name || '').split('.').pop().toLowerCase();
    const map = {
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
      svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon',
      pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', json: 'application/json',
      html: 'text/html', htm: 'text/html', md: 'text/markdown', zip: 'application/zip',
      doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    };
    return map[ext] || 'application/octet-stream';
  };

  RM.byteSize = function (bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  };

  RM.safeFilename = function (name, fallback) {
    const clean = String(name || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
    return clean || fallback || 'file';
  };

  RM.isImageDataUrl = function (dataUrl) {
    return /^data:image\//i.test(String(dataUrl || ''));
  };

  RM.trigger = function (el, type) {
    el.dispatchEvent(new Event(type, { bubbles: true }));
  };

  RM.clamp = function (n, min, max) { return Math.max(min, Math.min(max, n)); };

  RM.plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); };

  /* Deterministic JSON for Git-friendly folder and project files. */
  RM.stableStringify = function (value, space) {
    function sortValue(v) {
      if (Array.isArray(v)) return v.map(sortValue);
      if (v && typeof v === 'object') {
        const out = {};
        Object.keys(v).sort().forEach(function (k) { out[k] = sortValue(v[k]); });
        return out;
      }
      return v;
    }
    return JSON.stringify(sortValue(value), null, space == null ? 2 : space);
  };

  RM.escapeRegExp = function (text) {
    return String(text == null ? '' : text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  };

  RM.dataUrlToText = function (dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return '';
    const meta = parts[0] || '';
    const payload = parts.slice(1).join(',');
    try {
      if (/;base64/i.test(meta)) {
        const raw = atob(payload);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
        if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(bytes);
        return raw;
      }
      return decodeURIComponent(payload);
    } catch (err) {
      return '';
    }
  };
})();
