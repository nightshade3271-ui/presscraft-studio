/**
 * PressCraft EPUB Studio - Chapter Rich Text Editor & Toolbar Controller
 */

const PressCraftEditor = {
  paperEl: null,
  titleInputEl: null,
  numberInputEl: null,
  typeSelectEl: null,
  dropCapCheckbox: null,
  tocCheckbox: null,
  pageBreakCheckbox: null,
  showHeaderCheckbox: null,
  chapterStatsEl: null,
  saveTimeout: null,
  selectedFigureEl: null,
  stagedImages: [],
  editingExistingFigure: false,
  sectionHistory: {},
  _applyingHistory: false,

  recordSectionSnapshot(secId, html) {
    if (!secId || typeof html !== 'string') return;
    if (!this.sectionHistory[secId]) {
      this.sectionHistory[secId] = { undo: [html], redo: [] };
      return;
    }
    const h = this.sectionHistory[secId];
    if (h.undo[h.undo.length - 1] !== html) {
      h.undo.push(html);
      if (h.undo.length > 30) h.undo.shift();
      h.redo = [];
    }
  },

  undoEdit() {
    const sec = PressCraftState.getActiveSection();
    if (!sec || !this.paperEl) return;
    const h = this.sectionHistory[sec.id];
    const currentHtml = this.paperEl.innerHTML;
    if (h && h.redo.length === 0 && h.undo[h.undo.length - 1] !== currentHtml) {
      h.undo.push(currentHtml);
    }
    if (h && h.undo.length > 1) {
      const cur = h.undo.pop();
      h.redo.push(cur);
      const prev = h.undo[h.undo.length - 1];
      this._applyingHistory = true;
      this.paperEl.innerHTML = prev;
      sec.content = prev;
      this.clearSelectedFigure();
      this.handleContentChange();
      PressCraftPreview.update();
      this._applyingHistory = false;
      PressCraftApp.showToast('↶ Stepped back');
      return;
    }
    this.paperEl.focus();
    document.execCommand('undo', false, null);
    this.handleContentChange();
  },

  redoEdit() {
    const sec = PressCraftState.getActiveSection();
    if (!sec || !this.paperEl) return;
    const h = this.sectionHistory[sec.id];
    if (h && h.redo.length > 0) {
      const next = h.redo.pop();
      h.undo.push(next);
      this._applyingHistory = true;
      this.paperEl.innerHTML = next;
      sec.content = next;
      this.clearSelectedFigure();
      this.handleContentChange();
      PressCraftPreview.update();
      this._applyingHistory = false;
      PressCraftApp.showToast('↷ Redid change');
      return;
    }
    this.paperEl.focus();
    document.execCommand('redo', false, null);
    this.handleContentChange();
  },

  init() {
    this.paperEl = document.getElementById('editorPaper');
    this.titleInputEl = document.getElementById('chapterTitleInput');
    this.numberInputEl = document.getElementById('chapterNumberInput');
    this.typeSelectEl = document.getElementById('chapterTypeSelect');
    this.dropCapCheckbox = document.getElementById('editorDropCapCheck');
    this.tocCheckbox = document.getElementById('editorTocCheck');
    this.pageBreakCheckbox = document.getElementById('editorPageBreakCheck');
    this.showHeaderCheckbox = document.getElementById('editorShowHeaderCheck');
    this.chapterStatsEl = document.getElementById('chapterStatsReadout');

    if (!this.paperEl) return;

    // Listen to typing & editing
    this.paperEl.addEventListener('input', () => this.handleContentChange());

    // Hyperlinked TOC navigation inside the editor
    this.paperEl.addEventListener('click', (e) => {
      const link = e.target.closest('a.toc-page-link, a[data-toc-sec-id]');
      if (!link || !this.paperEl.contains(link)) return;
      const clickedBadge = !!e.target.closest('.toc-row-page');
      const isAutoToc = !!link.closest('[data-auto-toc="true"]');
      const sel = window.getSelection();
      const hasRangeSelection = sel && !sel.isCollapsed;
      if (hasRangeSelection) return;

      if (clickedBadge || e.ctrlKey || e.metaKey || isAutoToc) {
        const targetId = link.getAttribute('data-toc-sec-id') || (link.getAttribute('href') || '').replace(/^#/, '');
        const findQuery = link.getAttribute('data-toc-find') || '';
        if (targetId && PressCraftState.currentBook?.sections?.some(s => s.id === targetId)) {
          e.preventDefault();
          PressCraftApp.selectSection(targetId, findQuery);
        }
      }
    });

    // Intercept paste: support direct image/screenshot paste AND clean Word/Docs HTML paste
    this.paperEl.addEventListener('paste', async (e) => {
      const cb = e.clipboardData || window.clipboardData;
      if (cb && cb.items) {
        const imgFiles = [];
        for (let i = 0; i < cb.items.length; i++) {
          const item = cb.items[i];
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            const f = item.getAsFile();
            if (f) imgFiles.push(f);
          }
        }
        if (imgFiles.length > 0) {
          e.preventDefault();
          for (const f of imgFiles) {
            const processed = await this.processImageFile(f);
            this.insertFigureHtml(processed.dataUrl, processed.defaultAlt, '', 'img-size-medium');
          }
          PressCraftApp.showToast(`🖼️ Pasted ${imgFiles.length} image${imgFiles.length > 1 ? 's' : ''}!`);
          return;
        }
      }

      e.preventDefault();
      const text = cb ? cb.getData('text/plain') : '';
      const html = cb ? cb.getData('text/html') : '';

      if (html) {
        const cleanHtml = this.sanitizeManuscriptContent(html);
        document.execCommand('insertHTML', false, cleanHtml);
      } else {
        document.execCommand('insertText', false, text);
      }
      this.handleContentChange();
    });

    // Drag & Drop images directly onto the editor paper
    this.paperEl.addEventListener('dragover', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
        this.paperEl.classList.add('drag-over-paper');
      }
    });
    this.paperEl.addEventListener('dragleave', () => {
      this.paperEl.classList.remove('drag-over-paper');
    });
    this.paperEl.addEventListener('drop', async (e) => {
      this.paperEl.classList.remove('drag-over-paper');
      const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
      if (files.length === 0) return;
      e.preventDefault();
      for (const f of files) {
        const processed = await this.processImageFile(f);
        this.insertFigureHtml(processed.dataUrl, processed.defaultAlt, '', 'img-size-medium');
      }
      PressCraftApp.showToast(`🖼️ Inserted ${files.length} image${files.length > 1 ? 's' : ''}!`);
    });
    this.titleInputEl.addEventListener('input', () => this.handleTitleChange());
    this.numberInputEl?.addEventListener('input', () => this.handleNumberChange());
    document.getElementById('topBarRenameBtn')?.addEventListener('click', () => {
      const sec = PressCraftState.getActiveSection();
      if (sec) PressCraftApp.renameSectionPrompt(sec.id);
    });
    document.getElementById('topBarDeleteSecBtn')?.addEventListener('click', () => {
      const sec = PressCraftState.getActiveSection();
      if (sec) PressCraftApp.deleteSection(sec.id);
    });
    document.getElementById('toolbarUndoBtn')?.addEventListener('click', () => this.undoEdit());
    document.getElementById('toolbarRedoBtn')?.addEventListener('click', () => this.redoEdit());
    document.getElementById('openVideoModalBtn')?.addEventListener('click', () => this.promptInsertVideo());
    this.typeSelectEl.addEventListener('change', () => this.handleTypeChange());
    this.dropCapCheckbox.addEventListener('change', () => this.handleOptionChange());
    this.tocCheckbox.addEventListener('change', () => this.handleOptionChange());
    this.pageBreakCheckbox.addEventListener('change', () => this.handleOptionChange());
    this.showHeaderCheckbox?.addEventListener('change', () => this.handleOptionChange());

    // Manual Save button & Ctrl+S shortcut
    document.getElementById('manualSaveBtn')?.addEventListener('click', () => this.saveNow());
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.saveNow();
      }
    });

    // Toolbar buttons
    document.querySelectorAll('.tool-btn[data-cmd]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const cmd = btn.getAttribute('data-cmd');
        const val = btn.getAttribute('data-val') || null;
        this.execFormat(cmd, val);
      });
    });

    // Template insert button
    document.getElementById('applyTemplateBtn')?.addEventListener('click', () => {
      const sec = PressCraftState.getActiveSection();
      if (!sec) return;
      const val = this.typeSelectEl.value;
      const cfg = this.getPageTypeConfig(val);
      if (confirm(`Apply the standard "${cfg.label}" publishing template?\n\nThis will format the page with your current book metadata and standard layout.`)) {
        this.applyTemplateConfig(sec, cfg);
      }
    });

    // Special insert buttons (flourishes, callouts)
    document.querySelectorAll('[data-insert]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const insertType = btn.getAttribute('data-insert');
        this.insertSpecial(insertType);
      });
    });

    // Font family selector in toolbar
    const fontSelect = document.getElementById('toolbarFontSelect');
    if (fontSelect) {
      fontSelect.addEventListener('change', (e) => {
        const fontClass = e.target.value;
        if (fontClass) {
          this.applyFontClass(fontClass);
          e.target.value = '';
        }
      });
    }

    // 1-Click Split Chapter at Cursor button
    document.getElementById('splitAtCursorBtn')?.addEventListener('click', () => {
      this.splitChapterAtCursor();
    });

    // Sync active book theme onto editor paper
    this.syncEditorTheme();

    // Image Studio & Click-to-Edit Figure Tools
    this.initImageTools();
  },

  syncEditorTheme() {
    if (!this.paperEl) return;
    const allThemes = ['theme-bookerly', 'theme-garamond', 'theme-ember', 'theme-fantasy', 'theme-nonfiction'];
    this.paperEl.classList.remove(...allThemes);
    this.paperEl.classList.add(PressCraftState.activeTheme || 'theme-bookerly');
  },

  applyFontClass(fontClass) {
    if (!this.paperEl) return;
    this.paperEl.focus();
    const fontClasses = ['font-cinzel', 'font-garamond', 'font-serif', 'font-sans', 'font-mono'];
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!this.paperEl.contains(range.commonAncestorContainer)) return;

    // Case 1: Cursor collapsed inside a block -> apply font class to that block
    if (range.collapsed) {
      let node = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
      const block = node?.closest('p, h1, h2, h3, h4, blockquote, li, figcaption');
      if (block && this.paperEl.contains(block)) {
        block.classList.remove(...fontClasses);
        if (fontClass !== 'clear-font') {
          block.classList.add(fontClass);
        }
        this.handleContentChange();
        PressCraftPreview.update();
      }
      return;
    }

    // Case 2: Text range selected -> wrap selection in clean EPUB-compliant <span class="font-...">
    const selectedText = range.toString();
    if (!selectedText) return;
    if (fontClass === 'clear-font') {
      const parentSpan = (range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement)?.closest('span');
      if (parentSpan && this.paperEl.contains(parentSpan)) {
        parentSpan.classList.remove(...fontClasses);
      }
    } else {
      const frag = range.extractContents();
      const span = document.createElement('span');
      span.className = fontClass;
      span.appendChild(frag);
      range.insertNode(span);
      sel.removeAllRanges();
      const newRange = document.createRange();
      newRange.selectNodeContents(span);
      sel.addRange(newRange);
    }
    this.handleContentChange();
    PressCraftPreview.update();
  },

  // Break the current section into a brand-new named Chapter starting right at the cursor block
  async splitChapterAtCursor() {
    const curSec = PressCraftState.getActiveSection();
    if (!curSec || !this.paperEl) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !this.paperEl.contains(sel.anchorNode)) {
      alert('Click inside the text right where you want the new chapter to start, then click "✂️ New Chapter Here".');
      return;
    }

    // Find top-level child of #editorPaper containing cursor
    let topBlock = sel.anchorNode;
    if (topBlock.nodeType === Node.TEXT_NODE) topBlock = topBlock.parentElement;
    while (topBlock && topBlock.parentElement && topBlock.parentElement !== this.paperEl) {
      topBlock = topBlock.parentElement;
    }

    if (!topBlock || topBlock === this.paperEl) {
      alert('Click on the heading or first paragraph where the new chapter begins, then click "✂️ New Chapter Here".');
      return;
    }

    const children = Array.from(this.paperEl.children);
    const splitIdx = children.indexOf(topBlock);
    if (splitIdx <= 0) {
      PressCraftApp.renameSectionPrompt(curSec.id);
      return;
    }

    const candidateText = (topBlock.textContent || '').trim();
    const existingChapCount = PressCraftState.currentBook.sections.filter(s => s.type === 'chapter' && s.subType !== 'part_divider').length;
    const defaultLabel = PressCraftState.formatChapterLabel(existingChapCount, PressCraftState.currentBook.numberingConfig);
    const suggestedName = (candidateText.length > 0 && candidateText.length <= 80 && !/[.?!]$/.test(candidateText))
      ? candidateText
      : (defaultLabel || `Chapter ${existingChapCount + 1}`);

    const res = await PressCraftApp.openPromptModal({
      title: '✂️ Name Your New Chapter',
      label: 'Chapter Name (shown in e-reader Table of Contents)',
      value: suggestedName,
      placeholder: 'Type chapter name...',
      showSecondary: false,
      confirmText: 'Create Chapter'
    });
    if (!res) return;
    const finalTitle = (res.value || '').trim() || suggestedName;

    const beforeNodes = children.slice(0, splitIdx);
    let afterNodes = children.slice(splitIdx);

    // If the top block where the user split was just the chapter title line itself, strip it so it doesn't appear twice
    if (afterNodes.length > 1 && (afterNodes[0].textContent || '').trim().toLowerCase() === finalTitle.toLowerCase()) {
      afterNodes = afterNodes.slice(1);
    }

    const beforeHtml = beforeNodes.map(n => n.outerHTML).join('\n').trim() || '<p></p>';
    const afterHtml = afterNodes.map(n => n.outerHTML).join('\n').trim() || '<p></p>';

    curSec.content = beforeHtml;

    const newChapNum = PressCraftState.formatChapterLabel(existingChapCount, PressCraftState.currentBook.numberingConfig);
    const newSec = {
      id: 'sec_ch_' + Math.random().toString(36).substring(2, 8),
      title: finalTitle,
      subtitle: '',
      chapterNumber: newChapNum,
      type: 'chapter',
      subType: '',
      hasDropCap: curSec.hasDropCap !== false,
      includeInToc: true,
      pageBreakBefore: true,
      showHeader: true,
      content: afterHtml
    };

    const secs = PressCraftState.currentBook.sections;
    const curSecIdx = secs.findIndex(s => s.id === curSec.id);
    secs.splice(curSecIdx + 1, 0, newSec);

    PressCraftState.syncBookTocSection(PressCraftState.currentBook);
    PressCraftState.activeSectionId = newSec.id;
    PressCraftState.saveToStorage();
    PressCraftApp.renderOutlineTree();
    this.loadSection(newSec);
    PressCraftPreview.update();
    PressCraftApp.showToast(`✂️ Created new chapter: "${finalTitle}"!`);
  },

  // Load section into editor
  loadSection(section) {
    if (!section) return;
    this.clearSelectedFigure();
    this.titleInputEl.value = section.title || '';
    if (this.numberInputEl) {
      this.numberInputEl.value = section.chapterNumber || '';
      // Show label input for chapters & part dividers (and whenever a custom label exists)
      this.numberInputEl.style.display = (section.type === 'chapter' || section.chapterNumber) ? 'block' : 'none';
    }

    const validSelectValues = new Set([
      'title_page', 'copyright', 'license', 'toc', 'dedication', 'epigraph', 'foreword', 'preface', 'prologue', 'introduction',
      'chapter', 'part_divider',
      'epilogue', 'conclusion', 'afterword', 'appendix', 'bibliography', 'acknowledgments', 'also_by', 'about_author'
    ]);

    if (section.subType && validSelectValues.has(section.subType)) {
      this.typeSelectEl.value = section.subType;
    } else if (section.type === 'chapter') {
      this.typeSelectEl.value = 'chapter';
    } else if (section.type === 'frontmatter') {
      const lower = (section.title || '').toLowerCase();
      if (PressCraftState.isTocSection(section)) this.typeSelectEl.value = 'toc';
      else if (lower.includes('preface')) this.typeSelectEl.value = 'preface';
      else if (lower.includes('foreword')) this.typeSelectEl.value = 'foreword';
      else if (lower.includes('prologue')) this.typeSelectEl.value = 'prologue';
      else if (lower.includes('intro')) this.typeSelectEl.value = 'introduction';
      else this.typeSelectEl.value = 'title_page';
    } else {
      const lower = (section.title || '').toLowerCase();
      if (lower.includes('epilogue')) this.typeSelectEl.value = 'epilogue';
      else if (lower.includes('afterword')) this.typeSelectEl.value = 'afterword';
      else if (lower.includes('conclusion')) this.typeSelectEl.value = 'conclusion';
      else if (lower.includes('appendix')) this.typeSelectEl.value = 'appendix';
      else if (lower.includes('bibliograph') || lower.includes('source')) this.typeSelectEl.value = 'bibliography';
      else this.typeSelectEl.value = 'about_author';
    }

    this.dropCapCheckbox.checked = !!section.hasDropCap;
    this.tocCheckbox.checked = section.includeInToc !== false;
    this.pageBreakCheckbox.checked = section.pageBreakBefore !== false;
    if (this.showHeaderCheckbox) {
      this.showHeaderCheckbox.checked = section.showHeader !== false;
    }

    const ind = document.getElementById('saveStatusIndicator');
    if (ind) {
      ind.innerHTML = '<span style="color: #10b981;">●</span> <span style="color: #10b981;">Saved</span>';
    }

    if (PressCraftState.isTocSection(section) && PressCraftState.currentBook) {
      PressCraftState.syncBookTocSection(PressCraftState.currentBook);
    }

    const cleanContent = this.sanitizeManuscriptContent(section.content || '<p>Begin drafting chapter...</p>');
    section.content = cleanContent;
    this.paperEl.innerHTML = cleanContent;
    this.recordSectionSnapshot(section.id, cleanContent);
    this.updateStats();
  },

  // Get publishing configuration and boilerplate HTML for any section type
  getPageTypeConfig(val) {
    const book = PressCraftState.currentBook || {};
    const title = book.title || 'Untitled Book';
    const rawAuthor = String(book.author || '').trim();
    const cleanedAuthor = /^(author(\s+name)?|unknown\s+author)$/i.test(rawAuthor) ? '' : rawAuthor;
    const licenseLabel = (book.licenseType && book.licenseType !== 'none' && typeof PressCraftState !== 'undefined' && typeof PressCraftState.getLicenseSpec === 'function')
      ? (PressCraftState.getLicenseSpec(book.licenseType)?.shortLabel || '')
      : '';
    const author = cleanedAuthor || licenseLabel || '';
    const authorOrFallback = author || (book.publisher || 'PressCraft Studio');
    const subtitle = book.subtitle || '';
    const publisher = book.publisher || '';
    const isbn = book.isbn || '';
    const year = new Date().getFullYear();
    const monthYear = new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' });

    const configs = {
      title_page: {
        type: 'frontmatter',
        subType: 'title_page',
        label: 'Title Page',
        defaultTitle: 'Title Page',
        showHeader: false,
        hasDropCap: false,
        includeInToc: false,
        content: `
<div class="frontmatter-title-page">
  <h1 class="book-main-title">${PressCraftState.escapeXml(title)}</h1>
  ${subtitle ? `<div class="book-main-subtitle">${PressCraftState.escapeXml(subtitle)}</div>` : ''}
  <div class="book-main-author">${PressCraftState.escapeXml(author)}</div>
  ${publisher ? `<div class="book-main-publisher">${PressCraftState.escapeXml(publisher)}</div>` : ''}
</div>`
      },
      copyright: {
        type: 'frontmatter',
        subType: 'copyright',
        label: 'Copyright',
        defaultTitle: 'Copyright',
        hasDropCap: false,
        includeInToc: false,
        content: `
<div class="copyright-page">
  <p><strong>${PressCraftState.escapeXml(title)}</strong></p>
  ${subtitle ? `<p><em>${PressCraftState.escapeXml(subtitle)}</em></p>` : ''}
  <p>Copyright © ${year} by ${PressCraftState.escapeXml(authorOrFallback)}</p>
  <p>All rights reserved. No part of this publication may be reproduced, distributed, or transmitted in any form or by any means without prior written permission of the publisher, except in the case of brief quotations embodied in critical reviews.</p>
  ${isbn ? `<p>ISBN: ${isbn}</p>` : ''}
  ${publisher ? `<p>Published by ${publisher}</p>` : ''}
  <p>First Edition: ${monthYear}</p>
</div>`
      },
      license: {
        type: 'frontmatter',
        subType: 'license',
        label: 'Product License',
        defaultTitle: `License: ${PressCraftState.getLicenseSpec(book.licenseType && book.licenseType !== 'none' ? book.licenseType : 'personal').shortLabel}`,
        showHeader: false,
        hasDropCap: false,
        includeInToc: true,
        content: PressCraftState.buildLicensePageHtml(book, book.licenseType && book.licenseType !== 'none' ? book.licenseType : 'personal')
      },
      toc: {
        type: 'frontmatter',
        subType: 'toc',
        label: 'Table of Contents (Hyperlinked)',
        defaultTitle: 'Table of Contents',
        showHeader: false,
        hasDropCap: false,
        includeInToc: false,
        content: PressCraftState.buildTocPageHtml(book)
      },
      dedication: {
        type: 'frontmatter',
        subType: 'dedication',
        label: 'Dedication',
        defaultTitle: 'Dedication',
        hasDropCap: false,
        includeInToc: false,
        content: `
<div class="dedication-page">
  <p>For those who believed in this story from the beginning,</p>
  <p>and for every reader who turns these pages.</p>
</div>`
      },
      epigraph: {
        type: 'frontmatter',
        subType: 'epigraph',
        label: 'Epigraph',
        defaultTitle: 'Epigraph',
        hasDropCap: false,
        includeInToc: false,
        content: `
<div class="epigraph-page" style="text-align: center; padding-top: 4rem;">
  <blockquote style="border: none; font-style: italic; display: inline-block;">
    <p>“A room without books is like a body without a soul.”</p>
    <cite style="display: block; margin-top: 1rem; font-style: normal; color: #777;">— Marcus Tullius Cicero</cite>
  </blockquote>
</div>`
      },
      foreword: {
        type: 'frontmatter',
        subType: 'foreword',
        label: 'Foreword',
        defaultTitle: 'Foreword',
        hasDropCap: true,
        includeInToc: true,
        content: `<p>Write or paste the guest foreword introducing <em>${title}</em> and its significance...</p>`
      },
      preface: {
        type: 'frontmatter',
        subType: 'preface',
        label: 'Preface',
        defaultTitle: 'Preface',
        hasDropCap: true,
        includeInToc: true,
        content: `<p>Share why you wrote <em>${title}</em>, the personal or historical backstory behind this work, and how the manuscript came together...</p>`
      },
      prologue: {
        type: 'frontmatter',
        subType: 'prologue',
        label: 'Prologue',
        defaultTitle: 'Prologue',
        hasDropCap: true,
        includeInToc: true,
        content: `<p>Set the opening scene or critical turning point before Chapter 1 begins...</p>`
      },
      introduction: {
        type: 'frontmatter',
        subType: 'introduction',
        label: 'Introduction',
        defaultTitle: 'Introduction',
        hasDropCap: true,
        includeInToc: true,
        content: `<p>Welcome to <em>${title}</em>. Introduce the premise, objectives, and journey of this book...</p>`
      },
      chapter: {
        type: 'chapter',
        subType: '',
        label: 'Chapter',
        defaultTitle: 'New Chapter',
        hasDropCap: true,
        includeInToc: true,
        content: '<p>Begin drafting chapter...</p>'
      },
      part_divider: {
        type: 'chapter',
        subType: 'part_divider',
        label: 'Part / Book Divider',
        defaultTitle: 'Part I: The Beginning',
        hasDropCap: false,
        includeInToc: true,
        content: `
<div class="part-divider-page">
  <p style="font-style: italic;">Optional epigraph or subtitle for this part of the book...</p>
</div>`
      },
      epilogue: {
        type: 'backmatter',
        subType: 'epilogue',
        label: 'Epilogue',
        defaultTitle: 'Epilogue',
        hasDropCap: true,
        includeInToc: true,
        content: '<p>The aftermath and closing scene following the main narrative...</p>'
      },
      conclusion: {
        type: 'backmatter',
        subType: 'conclusion',
        label: 'Conclusion',
        defaultTitle: 'Conclusion',
        hasDropCap: true,
        includeInToc: true,
        content: '<p>Summarize key discoveries, closing arguments, or the lasting impact of this work...</p>'
      },
      afterword: {
        type: 'backmatter',
        subType: 'afterword',
        label: 'Afterword',
        defaultTitle: 'Afterword',
        hasDropCap: true,
        includeInToc: true,
        content: '<p>Final reflections on how this book came to be and lingering thoughts for the reader...</p>'
      },
      appendix: {
        type: 'backmatter',
        subType: 'appendix',
        label: 'Appendix / Notes',
        defaultTitle: 'Appendix',
        hasDropCap: false,
        includeInToc: true,
        content: '<p>Supplementary tables, timelines, glossary entries, or endnotes...</p>'
      },
      bibliography: {
        type: 'backmatter',
        subType: 'bibliography',
        label: 'Bibliography / Sources',
        defaultTitle: 'Selected Bibliography',
        hasDropCap: false,
        includeInToc: true,
        content: '<p>Primary and secondary sources referenced in this work...</p>'
      },
      about_author: {
        type: 'backmatter',
        subType: 'about_author',
        label: 'About the Author',
        defaultTitle: 'About the Author',
        hasDropCap: false,
        includeInToc: true,
        content: `
<div class="about-author-page">
  <div class="about-author-header">
    <h2>About ${PressCraftState.escapeXml(authorOrFallback)}</h2>
  </div>
  <p>${PressCraftState.escapeXml(authorOrFallback)} is a writer and storyteller. When not writing, they enjoy exploring new ideas, reading, and connecting with readers.</p>
  <p>Connect with the author online or sign up for announcements regarding upcoming releases.</p>
</div>`
      },
      acknowledgments: {
        type: 'backmatter',
        subType: 'acknowledgments',
        label: 'Acknowledgments',
        defaultTitle: 'Acknowledgments',
        hasDropCap: false,
        includeInToc: true,
        content: `
<div class="acknowledgments-page">
  <h2>Acknowledgments</h2>
  <p>I would like to express my deepest gratitude to everyone who helped bring this book to life...</p>
</div>`
      },
      also_by: {
        type: 'backmatter',
        subType: 'also_by',
        label: 'Also by the Author',
        defaultTitle: `Also by ${authorOrFallback}`,
        hasDropCap: false,
        includeInToc: true,
        content: `
<div class="also-by-page">
  <h2>Also by ${PressCraftState.escapeXml(authorOrFallback)}</h2>
  <ul style="list-style: none; padding-left: 0; line-height: 2;">
    <li><em>Book Title 1</em></li>
    <li><em>Book Title 2</em></li>
  </ul>
</div>`
      }
    };

    return configs[val] || configs.chapter;
  },

  // Apply a template directly to a section
  applyTemplateConfig(sec, cfg) {
    this.recordSectionSnapshot(sec.id, this.paperEl.innerHTML);
    sec.type = cfg.type;
    sec.subType = cfg.subType;
    sec.title = cfg.defaultTitle;
    this.titleInputEl.value = cfg.defaultTitle;

    sec.content = cfg.content.trim();
    this.paperEl.innerHTML = sec.content;
    this.recordSectionSnapshot(sec.id, sec.content);

    sec.hasDropCap = cfg.hasDropCap;
    this.dropCapCheckbox.checked = cfg.hasDropCap;

    sec.includeInToc = cfg.includeInToc;
    this.tocCheckbox.checked = cfg.includeInToc;

    if (cfg.showHeader !== undefined) {
      sec.showHeader = cfg.showHeader;
      if (this.showHeaderCheckbox) this.showHeaderCheckbox.checked = sec.showHeader !== false;
    }

    if (this.numberInputEl) {
      if (cfg.type === 'chapter') {
        this.numberInputEl.style.display = 'block';
        if (!sec.chapterNumber) {
          const num = PressCraftState.currentBook.sections.filter(s => s.type === 'chapter').indexOf(sec) + 1;
          sec.chapterNumber = `Chapter ${num > 0 ? num : 1}`;
        }
        this.numberInputEl.value = sec.chapterNumber || '';
      } else {
        this.numberInputEl.style.display = 'none';
        sec.chapterNumber = '';
      }
    }

    this.repositionSectionIfNeeded(sec);
    PressCraftState.syncBookTocSection(PressCraftState.currentBook);
    PressCraftState.saveToStorage();
    PressCraftApp.renderOutlineTree();
    PressCraftPreview.update();
    this.updateStats();
    PressCraftApp.showToast(`Applied ${cfg.label} template!`);
  },

  // Reposition section in book.sections array when type changes
  repositionSectionIfNeeded(sec) {
    const sections = PressCraftState.currentBook.sections;
    const curIdx = sections.indexOf(sec);
    if (curIdx === -1) return;

    if (sec.type === 'frontmatter') {
      if (sec.subType === 'title_page') {
        if (curIdx !== 0) {
          sections.splice(curIdx, 1);
          sections.unshift(sec);
        }
        return;
      }
      const firstNonFront = sections.findIndex(s => s.type !== 'frontmatter');
      if (firstNonFront !== -1 && curIdx > firstNonFront) {
        sections.splice(curIdx, 1);
        sections.splice(firstNonFront, 0, sec);
      }
    } else if (sec.type === 'backmatter') {
      const lastBodyIdx = sections.reduce((last, s, i) => s.type !== 'backmatter' ? i : last, -1);
      if (lastBodyIdx !== -1 && curIdx <= lastBodyIdx) {
        sections.splice(curIdx, 1);
        sections.push(sec);
      }
    } else if (sec.type === 'chapter') {
      const lastFrontIdx = sections.reduce((last, s, i) => s.type === 'frontmatter' ? i : last, -1);
      if (lastFrontIdx !== -1 && curIdx <= lastFrontIdx) {
        sections.splice(curIdx, 1);
        sections.splice(lastFrontIdx + 1, 0, sec);
      }
    }
  },

  // Handle section type dropdown change
  handleTypeChange() {
    const sec = PressCraftState.getActiveSection();
    if (!sec) return;

    const val = this.typeSelectEl.value;
    const cfg = this.getPageTypeConfig(val);

    sec.type = cfg.type;
    sec.subType = cfg.subType;

    // Show/hide chapter number input
    if (this.numberInputEl) {
      if (cfg.type === 'chapter') {
        this.numberInputEl.style.display = 'block';
        if (!sec.chapterNumber) {
          const num = PressCraftState.currentBook.sections.filter(s => s.type === 'chapter').indexOf(sec) + 1;
          sec.chapterNumber = `Chapter ${num > 0 ? num : 1}`;
        }
        this.numberInputEl.value = sec.chapterNumber || '';
      } else {
        this.numberInputEl.style.display = 'none';
        sec.chapterNumber = '';
      }
    }

    // Check if paper content is placeholder or empty
    const plainText = (this.paperEl.innerText || '').trim();
    const isPlaceholderOrEmpty = plainText.length === 0 ||
      plainText.startsWith('Begin drafting') ||
      plainText.startsWith('Write your section content') ||
      plainText.startsWith('Start writing Chapter') ||
      plainText.startsWith('Start drafting');

    let shouldApplyTemplate = isPlaceholderOrEmpty;
    if (!isPlaceholderOrEmpty && val !== 'chapter') {
      shouldApplyTemplate = confirm(`Convert to "${cfg.label}" layout?\n\nClick OK to replace content with a formatted ${cfg.label} template, or Cancel to keep your existing text.`);
    }

    if (shouldApplyTemplate) {
      this.applyTemplateConfig(sec, cfg);
      return;
    }

    // Keep existing text, but update flags and default title if generic
    if (/^chapter\s*\d*$/i.test(sec.title) || sec.title === 'New Chapter' || sec.title === 'Untitled Section') {
      sec.title = cfg.defaultTitle;
      this.titleInputEl.value = cfg.defaultTitle;
    }
    sec.hasDropCap = cfg.hasDropCap;
    sec.includeInToc = cfg.includeInToc;
    this.dropCapCheckbox.checked = !!sec.hasDropCap;
    this.tocCheckbox.checked = !!sec.includeInToc;

    this.repositionSectionIfNeeded(sec);
    PressCraftState.syncBookTocSection(PressCraftState.currentBook);
    PressCraftState.saveToStorage();
    PressCraftApp.renderOutlineTree();
    PressCraftPreview.update();
    this.updateStats();
    PressCraftApp.showToast(`Updated to ${cfg.label}`);
  },

  // Save changes from paper into state with live indicator
  handleContentChange() {
    const sec = PressCraftState.getActiveSection();
    if (!sec) return;

    sec.content = this.paperEl.innerHTML;
    this.updateStats();

    const ind = document.getElementById('saveStatusIndicator');
    if (ind) {
      ind.innerHTML = '<span style="color: #e5b358;">●</span> <span style="color: #8e9bb0;">Saving...</span>';
    }

    const capturingHistory = !this._applyingHistory;
    clearTimeout(this.saveTimeout);
    this.saveTimeout = setTimeout(() => {
      if (capturingHistory) {
        this.recordSectionSnapshot(sec.id, sec.content);
        // Two-way sync: if user edited .book-main-author directly on the Title Page, update Book Metadata too!
        if (sec.subType === 'title_page' && PressCraftState.currentBook) {
          const authEl = this.paperEl.querySelector('.book-main-author');
          if (authEl) {
            const typedAuth = (authEl.textContent || '').trim();
            if (typedAuth && !/^(author(\s+name)?|unknown\s+author)$/i.test(typedAuth) &&
                !(typeof PressCraftState.isAutoLicenseAuthor === 'function' && PressCraftState.isAutoLicenseAuthor(typedAuth)) &&
                PressCraftState.currentBook.author !== typedAuth) {
              PressCraftState.currentBook.author = typedAuth;
              const metaAuthInput = document.getElementById('metaAuthor');
              if (metaAuthInput) metaAuthInput.value = typedAuth;
              PressCraftApp.renderHeaderInfo();
            }
          }
        }
      }
      PressCraftState.saveToStorage();
      PressCraftApp.renderOutlineTree();
      PressCraftPreview.update();
      if (ind) {
        ind.innerHTML = '<span style="color: #10b981;">●</span> <span style="color: #10b981;">Saved</span>';
      }
    }, 250);
  },

  handleTitleChange() {
    const sec = PressCraftState.getActiveSection();
    if (!sec) return;

    sec.title = this.titleInputEl.value.trim() || 'Untitled Section';
    PressCraftState.syncBookTocSection(PressCraftState.currentBook);
    PressCraftState.saveToStorage();
    PressCraftApp.renderOutlineTree();
    PressCraftPreview.update();
  },

  handleNumberChange() {
    const sec = PressCraftState.getActiveSection();
    if (!sec) return;

    sec.chapterNumber = this.numberInputEl ? this.numberInputEl.value.trim() : '';
    sec.customNumberLocked = true; // Respect manual numbering (e.g. Chapter 0 or blank)
    PressCraftState.syncBookTocSection(PressCraftState.currentBook);
    PressCraftState.saveToStorage();
    PressCraftApp.renderOutlineTree();
    PressCraftPreview.update();
  },

  handleOptionChange() {
    const sec = PressCraftState.getActiveSection();
    if (!sec) return;

    sec.hasDropCap = this.dropCapCheckbox.checked;
    sec.includeInToc = this.tocCheckbox.checked;
    sec.pageBreakBefore = this.pageBreakCheckbox.checked;
    if (this.showHeaderCheckbox) {
      sec.showHeader = this.showHeaderCheckbox.checked;
    }

    PressCraftState.syncBookTocSection(PressCraftState.currentBook);

    PressCraftState.saveToStorage();
    PressCraftPreview.update();
  },

  // Instant Manual Save (button or Ctrl+S)
  saveNow() {
    const sec = PressCraftState.getActiveSection();
    if (sec) {
      sec.content = this.paperEl.innerHTML;
      sec.title = this.titleInputEl.value.trim() || 'Untitled Section';
      if (this.numberInputEl && sec.type === 'chapter') {
        sec.chapterNumber = this.numberInputEl.value.trim();
      }
      sec.hasDropCap = this.dropCapCheckbox.checked;
      sec.includeInToc = this.tocCheckbox.checked;
      sec.pageBreakBefore = this.pageBreakCheckbox.checked;
      if (this.showHeaderCheckbox) {
        sec.showHeader = this.showHeaderCheckbox.checked;
      }
    }

    PressCraftState.saveToStorage();
    PressCraftApp.renderOutlineTree();
    PressCraftPreview.update();
    this.updateStats();

    const ind = document.getElementById('saveStatusIndicator');
    if (ind) {
      ind.innerHTML = '<span style="color: #10b981;">✓</span> <span style="color: #10b981; font-weight: 600;">Saved</span>';
    }
    PressCraftApp.showToast('Project saved!');
  },

  // Execute standard formatting commands
  execFormat(cmd, val = null) {
    this.paperEl.focus();
    if (cmd === 'removeFormat') {
      this.cleanCurrentChapter();
      return;
    }
    if (cmd === 'formatBlock') {
      document.execCommand('formatBlock', false, val);
    } else {
      document.execCommand(cmd, false, val);
    }
    this.handleContentChange();
    PressCraftPreview.update();
  },

  // Strip all invisible colors, white boxes, and empty ghost blocks from current chapter
  cleanCurrentChapter() {
    this.paperEl.focus();
    const cleanHtml = this.sanitizeManuscriptContent(this.paperEl.innerHTML);
    this.paperEl.innerHTML = cleanHtml;
    this.handleContentChange();
    PressCraftApp.showToast('🧹 Cleaned formatting and removed ghost blocks!');
  },

  // Deep sanitize HTML to eliminate pasted Word/Docs background colors & empty blocks
  sanitizeManuscriptContent(html) {
    if (!html) return '<p></p>';

    let cleaned = html
      // Strip inline background, background-color, and color properties
      .replace(/style\s*=\s*(["'])([\s\S]*?)\1/gi, (match, quote, styleStr) => {
        const withoutColors = styleStr
          .replace(/(?:background(?:-color)?|color)\s*:[^;]+;?/gi, '')
          .trim();
        return withoutColors ? `style="${withoutColors}"` : '';
      })
      // Convert legacy <font face="..."> tags into semantic spans instead of stripping fonts
      .replace(/<font\b[^>]*face=(["'])([^"']+)\1[^>]*>([\s\S]*?)<\/font>/gi, '<span style="font-family: $2;">$3</span>')
      .replace(/<font\b[^>]*>/gi, '')
      .replace(/<\/font>/gi, '')
      // Remove empty ghost blocks with &nbsp; or whitespace or <br>
      .replace(/<(p|div|h[1-6]|section)\b[^>]*>(\s*(?:<br\s*\/?>|&nbsp;)?\s*)*<\/\1>/gi, '');

    return cleaned || '<p></p>';
  },

  // Insert specialized book elements (Flourishes, Callout Boxes)
  insertSpecial(type) {
    this.paperEl.focus();
    let html = '';

    if (type === 'flourish_leaf') {
      html = '<div class="scene-break flourish">❦</div><p></p>';
    } else if (type === 'flourish_stars') {
      html = '<div class="scene-break">✦ ✦ ✦</div><p></p>';
    } else if (type === 'flourish_diamonds') {
      html = '<div class="scene-break">❖ ❖ ❖</div><p></p>';
    } else if (type === 'flourish_asterisks') {
      html = '<div class="scene-break">* * *</div><p></p>';
    } else if (type === 'flourish_rule') {
      html = '<hr class="scene-break rule"/><p></p>';
    } else if (type === 'callout_takeaway') {
      html = `
        <div class="callout takeaway">
          <span class="callout-title">Core Takeaway</span>
          <p>Highlight the pivotal insight or principle here...</p>
        </div><p></p>
      `;
    } else if (type === 'callout_tip') {
      html = `
        <div class="callout tip">
          <span class="callout-title">Pro-Tip</span>
          <p>Actionable tactical suggestion for the reader...</p>
        </div><p></p>
      `;
    } else if (type === 'callout_warning') {
      html = `
        <div class="callout warning">
          <span class="callout-title">Important Notice</span>
          <p>Crucial caveat or pitfall to avoid...</p>
        </div><p></p>
      `;
    }

    if (html) {
      document.execCommand('insertHTML', false, html);
      this.handleContentChange();
    }
  },

  // Update live word & character stats
  updateStats() {
    const text = this.paperEl.innerText || '';
    const words = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
    const chars = text.length;
    const imgs = this.paperEl.querySelectorAll('img').length;
    const readMin = Math.max(1, Math.ceil(words / 220));

    if (this.chapterStatsEl) {
      const imgNote = imgs > 0 ? ` · ${imgs} img${imgs > 1 ? 's' : ''}` : '';
      this.chapterStatsEl.textContent = `${words.toLocaleString()} words · ${readMin} min read${imgNote}`;
    }

    const sec = PressCraftState.getActiveSection();
    if (sec) sec.wordCount = words;
  },

  // =========================================================================
  // BOOK ILLUSTRATION & IMAGE STUDIO (UPLOAD, COMPRESS, RESIZE, CAPTION)
  // =========================================================================

  initImageTools() {
    const openBtn = document.getElementById('openImageModalBtn');
    const modal = document.getElementById('imageModal');
    const closeBtn = document.getElementById('closeImageModalBtn');
    const cancelBtn = document.getElementById('cancelImageModalBtn');
    const dropzone = document.getElementById('chapterImageDropzone');
    const fileInput = document.getElementById('chapterImageFileInput');
    const previewWrap = document.getElementById('chapterImagePreviewWrap');
    const previewImg = document.getElementById('chapterImagePreviewEl');
    const infoText = document.getElementById('chapterImageInfoText');
    const sizeSelect = document.getElementById('chapterImageSizeSelect');
    const altInput = document.getElementById('chapterImageAltInput');
    const captionInput = document.getElementById('chapterImageCaptionInput');
    const confirmBtn = document.getElementById('confirmInsertImageBtn');
    const imageBar = document.getElementById('editorImageBar');

    if (!modal) return;

    const resetModal = () => {
      this.stagedImages = [];
      this.editingExistingFigure = false;
      if (fileInput) fileInput.value = '';
      if (previewWrap) previewWrap.classList.add('hidden');
      if (dropzone) dropzone.classList.remove('hidden');
      if (altInput) altInput.value = '';
      if (captionInput) captionInput.value = '';
      if (sizeSelect) sizeSelect.value = 'img-size-medium';
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Insert into Page';
      }
    };

    openBtn?.addEventListener('click', () => {
      resetModal();
      modal.classList.add('active');
    });

    closeBtn?.addEventListener('click', () => modal.classList.remove('active'));
    cancelBtn?.addEventListener('click', () => modal.classList.remove('active'));

    const loadFilesIntoModal = async (fileList) => {
      const files = Array.from(fileList || []).filter(f => f.type.startsWith('image/'));
      if (files.length === 0) return;

      this.stagedImages = [];
      for (const f of files) {
        const res = await this.processImageFile(f);
        this.stagedImages.push(res);
      }

      const first = this.stagedImages[0];
      if (previewImg) previewImg.src = first.dataUrl;
      if (previewWrap) previewWrap.classList.remove('hidden');
      if (infoText) {
        infoText.textContent = this.stagedImages.length > 1
          ? `${this.stagedImages.length} images selected (first: ${first.width} × ${first.height}px)`
          : `${first.fileName} · ${first.width} × ${first.height}px`;
      }
      if (altInput && !altInput.value) altInput.value = first.defaultAlt;
      if (confirmBtn) confirmBtn.disabled = false;
    };

    dropzone?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', (e) => loadFilesIntoModal(e.target.files));

    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      loadFilesIntoModal(e.dataTransfer?.files);
    });

    confirmBtn?.addEventListener('click', () => {
      const sizeClass = sizeSelect ? sizeSelect.value : 'img-size-medium';
      const alt = (altInput?.value || '').trim();
      const caption = (captionInput?.value || '').trim();

      if (this.editingExistingFigure && this.selectedFigureEl) {
        const fig = this.selectedFigureEl;
        fig.classList.remove('img-size-small', 'img-size-medium', 'img-size-full');
        fig.classList.add(sizeClass);

        const imgEl = fig.querySelector('img');
        if (imgEl) {
          if (this.stagedImages.length > 0) imgEl.src = this.stagedImages[0].dataUrl;
          imgEl.setAttribute('alt', alt || 'Book illustration');
        }

        let capEl = fig.querySelector('figcaption');
        if (caption) {
          if (!capEl) {
            capEl = document.createElement('figcaption');
            fig.appendChild(capEl);
          }
          capEl.textContent = caption;
        } else if (capEl) {
          capEl.remove();
        }

        this.syncImageBarButtons(fig);
        this.handleContentChange();
        modal.classList.remove('active');
        PressCraftApp.showToast('✓ Updated illustration!');
        return;
      }

      if (this.stagedImages.length === 0) return;
      this.stagedImages.forEach((imgObj, idx) => {
        const useAlt = idx === 0 ? (alt || imgObj.defaultAlt) : imgObj.defaultAlt;
        const useCap = idx === 0 ? caption : '';
        this.insertFigureHtml(imgObj.dataUrl, useAlt, useCap, sizeClass);
      });

      modal.classList.remove('active');
      PressCraftApp.showToast(`🖼️ Inserted ${this.stagedImages.length} illustration${this.stagedImages.length > 1 ? 's' : ''}!`);
    });

    // Click inside editorPaper to select/deselect inline images or embedded videos
    this.paperEl.addEventListener('click', (e) => {
      const mediaOrFig = e.target.closest('figure.book-figure, figure.book-video, img');
      if (!mediaOrFig || !this.paperEl.contains(mediaOrFig)) {
        this.clearSelectedFigure();
        return;
      }

      let fig = mediaOrFig.tagName === 'FIGURE' ? mediaOrFig : mediaOrFig.closest('figure.book-figure, figure.book-video');
      if (!fig && mediaOrFig.tagName === 'IMG') {
        // Wrap bare pasted/imported <img> into a clean KDP <figure class="book-figure">
        fig = document.createElement('figure');
        fig.className = 'book-figure img-size-medium';
        mediaOrFig.parentNode.insertBefore(fig, mediaOrFig);
        fig.appendChild(mediaOrFig);
        this.handleContentChange();
      }

      if (fig) {
        this.selectFigure(fig);
      }
    });

    // Contextual Image Bar Actions
    imageBar?.querySelectorAll('[data-img-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!this.selectedFigureEl || this.selectedFigureEl.classList.contains('book-video')) return;
        const sz = btn.getAttribute('data-img-size');
        this.selectedFigureEl.classList.remove('img-size-small', 'img-size-medium', 'img-size-full');
        this.selectedFigureEl.classList.add(sz);
        this.syncImageBarButtons(this.selectedFigureEl);
        this.handleContentChange();
        PressCraftPreview.update();
      });
    });

    document.getElementById('editSelectedImageCaptionBtn')?.addEventListener('click', () => {
      if (!this.selectedFigureEl) return;
      if (this.selectedFigureEl.classList.contains('book-video')) {
        const capEl = this.selectedFigureEl.querySelector('figcaption');
        const nextCap = prompt('Edit video caption (leave blank to remove):', capEl ? capEl.textContent : '');
        if (nextCap === null) return;
        if (nextCap.trim()) {
          const el = capEl || document.createElement('figcaption');
          el.textContent = nextCap.trim();
          if (!capEl) this.selectedFigureEl.appendChild(el);
        } else if (capEl) {
          capEl.remove();
        }
        this.handleContentChange();
        PressCraftPreview.update();
        return;
      }
      resetModal();
      this.editingExistingFigure = true;
      const imgEl = this.selectedFigureEl.querySelector('img');
      const capEl = this.selectedFigureEl.querySelector('figcaption');

      if (imgEl && previewImg && previewWrap) {
        previewImg.src = imgEl.src;
        previewWrap.classList.remove('hidden');
        if (infoText) infoText.textContent = 'Click dropzone above if you want to replace this image file';
      }
      if (altInput && imgEl) altInput.value = imgEl.getAttribute('alt') || '';
      if (captionInput) captionInput.value = capEl ? capEl.textContent : '';
      if (sizeSelect) {
        if (this.selectedFigureEl.classList.contains('img-size-small')) sizeSelect.value = 'img-size-small';
        else if (this.selectedFigureEl.classList.contains('img-size-full')) sizeSelect.value = 'img-size-full';
        else sizeSelect.value = 'img-size-medium';
      }
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Save Image Changes';
      }
      modal.classList.add('active');
    });

    document.getElementById('deleteSelectedImageBtn')?.addEventListener('click', () => {
      if (!this.selectedFigureEl) return;
      const isVid = this.selectedFigureEl.classList.contains('book-video');
      this.selectedFigureEl.remove();
      this.clearSelectedFigure();
      this.handleContentChange();
      PressCraftPreview.update();
      PressCraftApp.showToast(isVid ? '🗑️ Removed video' : '🗑️ Removed illustration');
    });

    // Also allow pressing Delete or Backspace on keyboard while an illustration or video is selected
    document.addEventListener('keydown', (e) => {
      if (!this.selectedFigureEl) return;
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
      e.preventDefault();
      const isVid = this.selectedFigureEl.classList.contains('book-video');
      this.selectedFigureEl.remove();
      this.clearSelectedFigure();
      this.handleContentChange();
      PressCraftPreview.update();
      PressCraftApp.showToast(isVid ? '🗑️ Removed video' : '🗑️ Removed illustration');
    });
  },

  selectFigure(figEl) {
    this.paperEl.querySelectorAll('.selected-figure').forEach(el => el.classList.remove('selected-figure'));
    this.selectedFigureEl = figEl;
    figEl.classList.add('selected-figure');
    const bar = document.getElementById('editorImageBar');
    if (bar) bar.classList.remove('hidden');
    this.syncImageBarButtons(figEl);
  },

  clearSelectedFigure() {
    if (this.paperEl) {
      this.paperEl.querySelectorAll('.selected-figure').forEach(el => el.classList.remove('selected-figure'));
    }
    this.selectedFigureEl = null;
    document.getElementById('editorImageBar')?.classList.add('hidden');
  },

  syncImageBarButtons(figEl) {
    const bar = document.getElementById('editorImageBar');
    if (!bar || !figEl) return;
    const isVideo = figEl.classList.contains('book-video');
    const labelEl = document.getElementById('editorImageBarLabel');
    if (labelEl) {
      labelEl.innerHTML = isVideo
        ? '🎬 <strong>Selected Video:</strong>'
        : '🖼️ <strong>Selected Illustration:</strong>';
    }
    const capBtn = document.getElementById('editSelectedImageCaptionBtn');
    if (capBtn) {
      capBtn.textContent = isVideo ? '✏️ Caption' : '✏️ Caption / Alt';
    }
    bar.querySelectorAll('[data-img-size]').forEach(btn => {
      btn.style.display = isVideo ? 'none' : '';
      const sz = btn.getAttribute('data-img-size');
      btn.classList.toggle('active', !isVideo && figEl.classList.contains(sz));
    });
  },

  insertFigureHtml(dataUrl, altText = 'Illustration', captionText = '', sizeClass = 'img-size-medium') {
    const safeAlt = PressCraftState.escapeXml(altText || 'Illustration');
    const safeCap = captionText ? `<figcaption>${PressCraftState.escapeXml(captionText)}</figcaption>` : '';
    const html = `<figure class="book-figure ${sizeClass}"><img src="${dataUrl}" alt="${safeAlt}"/>${safeCap}</figure><p><br/></p>`;

    this.paperEl.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && this.paperEl.contains(sel.anchorNode)) {
      document.execCommand('insertHTML', false, html);
    } else {
      this.paperEl.insertAdjacentHTML('beforeend', html);
    }
    this.handleContentChange();
    PressCraftPreview.update();
  },

  normalizeVideoEmbed(rawUrl) {
    const url = String(rawUrl || '').trim();
    if (!url) return null;
    const driveFileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
    const driveOpenMatch = url.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
    const driveId = (driveFileMatch && driveFileMatch[1]) || (driveOpenMatch && driveOpenMatch[1]);
    if (driveId) {
      return {
        kind: 'iframe',
        embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
        shareUrl: `https://drive.google.com/file/d/${driveId}/view`
      };
    }
    const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/i);
    if (ytMatch) {
      return {
        kind: 'iframe',
        embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}`,
        shareUrl: url
      };
    }
    const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
    if (vimeoMatch) {
      return {
        kind: 'iframe',
        embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}`,
        shareUrl: url
      };
    }
    if (/\.(mp4|webm|ogg|mov)(?:[?#]|$)/i.test(url)) {
      return { kind: 'video', embedUrl: url, shareUrl: url };
    }
    if (/^https?:\/\//i.test(url)) {
      return { kind: 'iframe', embedUrl: url, shareUrl: url };
    }
    return null;
  },

  insertVideoHtml(rawUrl, captionText = '') {
    const parsed = this.normalizeVideoEmbed(rawUrl);
    if (!parsed) {
      alert('Please enter a valid Google Drive, YouTube, Vimeo, or direct .mp4 video URL (starting with https://).');
      return false;
    }
    const safeEmbed = PressCraftState.escapeXml(parsed.embedUrl);
    const safeShare = PressCraftState.escapeXml(parsed.shareUrl);
    const safeCap = captionText ? `<figcaption>${PressCraftState.escapeXml(captionText)}</figcaption>` : '';
    const mediaTag = parsed.kind === 'video'
      ? `<video src="${safeEmbed}" controls="controls" playsinline="playsinline" preload="metadata"></video>`
      : `<iframe src="${safeEmbed}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen="allowfullscreen" loading="lazy"></iframe>`;
    const html = `<figure class="book-video" data-video-url="${safeShare}" contenteditable="false"><div class="book-video-frame">${mediaTag}</div>${safeCap}</figure><p><br/></p>`;

    this.paperEl.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && this.paperEl.contains(sel.anchorNode)) {
      document.execCommand('insertHTML', false, html);
    } else {
      this.paperEl.insertAdjacentHTML('beforeend', html);
    }
    this.handleContentChange();
    PressCraftPreview.update();
    return true;
  },

  async promptInsertVideo() {
    const res = await PressCraftApp.openPromptModal({
      title: '🎬 Embed Video (Google Drive / YouTube / MP4)',
      label: 'Video URL (Google Drive share link, YouTube, Vimeo, or .mp4)',
      value: '',
      placeholder: 'https://drive.google.com/file/d/.../view',
      showSecondary: true,
      secondaryLabel: 'Caption (optional)',
      secondaryValue: '',
      secondaryPlaceholder: 'e.g. Watch the 2-minute walkthrough'
    });
    if (!res || !res.value) return;
    if (this.insertVideoHtml(res.value, res.secondaryValue || '')) {
      PressCraftApp.showToast('🎬 Embedded video into page!');
    }
  },

  // Optimize uploaded image for crisp KDP HD e-readers (max 1600px) without bloating memory
  processImageFile(file) {
    return new Promise((resolve) => {
      const cleanBase = (file.name || 'illustration').replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const reader = new FileReader();
      reader.onload = (e) => {
        const rawDataUrl = e.target.result;
        if (file.type === 'image/svg+xml' || file.type === 'image/gif') {
          resolve({
            dataUrl: rawDataUrl,
            width: 800,
            height: 600,
            fileName: file.name,
            defaultAlt: cleanBase || 'Book illustration'
          });
          return;
        }

        const img = new Image();
        img.onload = () => {
          let w = img.naturalWidth || 800;
          let h = img.naturalHeight || 600;
          const maxDim = 1600;

          if (w <= maxDim && h <= maxDim && file.size <= 900 * 1024) {
            resolve({
              dataUrl: rawDataUrl,
              width: w,
              height: h,
              fileName: file.name,
              defaultAlt: cleanBase || 'Book illustration'
            });
            return;
          }

          if (w > maxDim || h > maxDim) {
            const scale = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);

          const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          const optimized = outMime === 'image/png'
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', 0.9);

          resolve({
            dataUrl: optimized,
            width: w,
            height: h,
            fileName: file.name,
            defaultAlt: cleanBase || 'Book illustration'
          });
        };
        img.onerror = () => {
          resolve({
            dataUrl: rawDataUrl,
            width: 800,
            height: 600,
            fileName: file.name,
            defaultAlt: cleanBase || 'Book illustration'
          });
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }
};
