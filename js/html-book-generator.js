/**
 * PressCraft Studio - Zenith 3D Flipbook & Interactive HTML Book Exporter
 * Packages any book (containing DOCX chapters, PDF pages, PNG/JPG plates, tables, and cover art)
 * into a single standalone, zero-install .html file with:
 *   1. 3D Two-Page Book Spread Mode (turns pages like a physical book with spine, shadows & leaf flip)
 *   2. Chapter Reader Mode (clean scrollable view with TOC sidebar)
 *   3. Dark / Warm Sepia / Crisp Paper themes, font size controls, and keyboard/touch page turning
 */

const PressCraftHtmlBookGenerator = {
  stripDataUrlMetadata(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return dataUrl;
    if (typeof PressCraftCover !== 'undefined' && typeof PressCraftCover.stripMetadataFromDataUrl === 'function') {
      return PressCraftCover.stripMetadataFromDataUrl(dataUrl);
    }
    return dataUrl;
  },

  cleanHtmlImagesMetadata(htmlStr) {
    if (!htmlStr || typeof htmlStr !== 'string' || htmlStr.indexOf('data:image/') === -1) return htmlStr;
    return htmlStr.replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, (match) => this.stripDataUrlMetadata(match));
  },

  computePaletteFromHex(hexStr) {
    const clean = /^#[0-9a-f]{6}$/i.test(String(hexStr || '').trim()) ? hexStr.trim().toLowerCase() : '#f59e0b';
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    const darkHex = `#${toHex(r * 0.74)}${toHex(g * 0.74)}${toHex(b * 0.74)}`;
    const deeperHex = `#${toHex(r * 0.62)}${toHex(g * 0.62)}${toHex(b * 0.62)}`;
    const lightHex = `#${toHex(r + (255 - r) * 0.34)}${toHex(g + (255 - g) * 0.34)}${toHex(b + (255 - b) * 0.34)}`;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const contrast = lum > 0.58 ? '#080a0f' : '#ffffff';
    return { hex: clean, rgb: `${r}, ${g}, ${b}`, darkHex, deeperHex, lightHex, contrast };
  },

  generateHtmlBook(book, options = {}) {
    const title = String(book.title || 'Untitled Book').trim() || 'Untitled Book';
    const subtitle = String(book.subtitle || '').trim();
    const publisher = String(book.publisher || 'PressCraft Studio').trim() || 'PressCraft Studio';
    const stripMeta = options.stripMetadata !== false;
    const rawCover = options.overrideCoverImage !== undefined ? options.overrideCoverImage : (book.coverImage || '');
    const coverImage = stripMeta ? this.stripDataUrlMetadata(rawCover) : rawCover;

    // Brand Accent Color & Logo Spot (PressCraft default, switchable for PLR)
    const brandAccentColor = /^#[0-9a-f]{6}$/i.test(String(book.brandAccentColor || '').trim())
      ? String(book.brandAccentColor).trim().toLowerCase()
      : '#f9e48f';
    const pal = this.computePaletteFromHex(brandAccentColor);
    const brandLogoMode = book.brandLogoMode || 'default';
    let resolvedLogo = '';
    if (options.overrideBrandLogo !== undefined) {
      resolvedLogo = options.overrideBrandLogo;
    } else if (typeof PressCraftState !== 'undefined' && typeof PressCraftState.resolveBookBrandLogo === 'function') {
      resolvedLogo = PressCraftState.resolveBookBrandLogo(book);
    } else if (book.brandLogo) {
      resolvedLogo = book.brandLogo;
    }
    const brandLogo = (stripMeta && resolvedLogo && resolvedLogo.startsWith('data:image/') && !resolvedLogo.startsWith('data:image/svg+xml'))
      ? this.stripDataUrlMetadata(resolvedLogo)
      : resolvedLogo;
    const isBuiltInFmLogo = brandLogoMode === 'default' && (!book.brandLogo) && (typeof PressCraftState === 'undefined' || !PressCraftState.getDefaultStudioLogo());

    // Resolve Digital Product License spec (Personal / RR / MRR / PLR)
    const rawLicenseType = String(book.licenseType || 'none').trim().toLowerCase();
    const allowPlrRebrand = options.allowPlrRebrand !== undefined
      ? !!options.allowPlrRebrand
      : (rawLicenseType === 'plr' || rawLicenseType === 'plr_pass');
    const plrPassAllowed = rawLicenseType === 'plr_pass';
    let licenseBadge = '';
    let licenseShortLabel = '';
    if (rawLicenseType && rawLicenseType !== 'none' && typeof PressCraftState !== 'undefined' && typeof PressCraftState.getLicenseSpec === 'function') {
      const spec = PressCraftState.getLicenseSpec(rawLicenseType);
      if (spec && spec.code !== 'none') {
        licenseBadge = spec.badge;
        licenseShortLabel = spec.shortLabel;
      }
    }

    // Put Resell Rights / License in Author spot unless a distinct personal author name was explicitly entered
    const rawAuthorInput = String(book.author || '').trim();
    const cleanedAuthor = /^(author(\s+name)?|unknown\s+author)$/i.test(rawAuthorInput) ? '' : rawAuthorInput;
    const isAutoAuthor = !cleanedAuthor ||
      (typeof PressCraftState !== 'undefined' && typeof PressCraftState.isAutoLicenseAuthor === 'function' && PressCraftState.isAutoLicenseAuthor(cleanedAuthor));

    const author = isAutoAuthor
      ? (licenseShortLabel || cleanedAuthor || publisher || 'PressCraft Studio')
      : cleanedAuthor;
    const insideCoverAuthorSpot = isAutoAuthor
      ? (licenseBadge ? `📜 ${licenseBadge}` : author)
      : cleanedAuthor;
    const showSeparateLicensePill = !isAutoAuthor && !!licenseBadge;

    // Prepare sections data: a Copyright page is only omitted when an active License Certificate page replaces it
    const rawSourceSections = (options.overrideSections || book.sections || []).filter(s => {
      if (!s) return false;
      const isCopyright = s.subType === 'copyright' || /^copyright(\s+page)?$/i.test(String(s.title || '').trim());
      if (isCopyright && licenseShortLabel) {
        return false;
      }
      return true;
    });
    if (licenseShortLabel && !rawSourceSections.some(s => s.subType === 'license') && typeof PressCraftState !== 'undefined' && typeof PressCraftState.buildLicensePageHtml === 'function') {
      let insertAt = 0;
      while (insertAt < rawSourceSections.length && rawSourceSections[insertAt].subType === 'title_page') {
        insertAt++;
      }
      rawSourceSections.splice(insertAt, 0, {
        id: 'sec_auto_license',
        title: `License: ${licenseShortLabel}`,
        subtitle: '',
        type: 'frontmatter',
        subType: 'license',
        showHeader: false,
        includeInToc: true,
        hasDropCap: false,
        content: PressCraftState.buildLicensePageHtml(book, rawLicenseType)
      });
    }

    const escHtml = (str) => String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    const stripTagsPlain = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/gi, ' ').trim();

    const sections = rawSourceSections.map((sec, idx) => {
      const isTitlePage = sec.subType === 'title_page' ||
        /frontmatter-title-page/i.test(sec.content || '') ||
        (sec.type === 'frontmatter' && /^title\s*page$/i.test((sec.title || '').trim()));
      const isToc = !isTitlePage && (
        sec.subType === 'toc' ||
        /^(?:table\s+of\s+contents|contents)\s*[:\-–—.]?\s*$/i.test((sec.title || '').trim())
      );
      const showHeader = (isTitlePage || sec.subType === 'license' || isToc) ? false : (sec.showHeader !== false);
      const numWords = '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|[0-9ivxlcdm]+)';
      const titleAlreadyNumbered = new RegExp(`^(?:chapter|chap\\.?|ch\\.?|part|page)\\s*(${numWords}|[:\\-–—.]|$)`, 'i').test((sec.title || '').trim());
      const rawNum = (sec.chapterNumber || '').trim();
      const shouldShowNumber = showHeader && rawNum && !titleAlreadyNumbered && sec.type === 'chapter';
      let rawContent = sec.content || '';

      if (isToc && typeof PressCraftState !== 'undefined') {
        if (/data-auto-toc="true"/i.test(rawContent) || !rawContent.trim()) {
          rawContent = PressCraftState.buildTocPageHtml({ title, sections: rawSourceSections });
        } else if (!/class="[^"]*book-toc-page/i.test(rawContent)) {
          rawContent = PressCraftState.formatAndLinkImportedToc({ ...sec }, rawSourceSections, { bookTitle: title });
        }
      }

      if (isTitlePage) {
        if (!/frontmatter-title-page/i.test(rawContent)) {
          rawContent = `<div class="frontmatter-title-page">${rawContent}</div>`;
        }
        const tMatch = rawContent.match(/<(?:h1|div)\b[^>]*class="[^"]*book-main-title[^"]*"[^>]*>([\s\S]*?)<\/(?:h1|div)>/i) ||
          rawContent.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
        if (title && (!tMatch || !stripTagsPlain(tMatch[1]))) {
          rawContent = rawContent.replace(/<(?:h1|div)\b[^>]*class="[^"]*book-main-title[^"]*"[^>]*>[\s\S]*?<\/(?:h1|div)>/gi, '');
          rawContent = rawContent.replace(
            /(<div\b[^>]*class="[^"]*frontmatter-title-page[^"]*"[^>]*>)/i,
            `$1<h1 class="book-main-title">${escHtml(title)}</h1>`
          );
        }
        const authRe = /<(div|p)\b([^>]*class="[^"]*book-main-author[^"]*"[^>]*)>([\s\S]*?)<\/\1>/i;
        const authMatch = rawContent.match(authRe);
        if (authMatch) {
          const curAuth = stripTagsPlain(authMatch[3]);
          if (!curAuth || /^(author(\s+name)?|unknown\s+author)$/i.test(curAuth) || (cleanedAuthor && curAuth !== cleanedAuthor)) {
            rawContent = rawContent.replace(authRe, `<$1$2>${escHtml(author)}</$1>`);
          }
        } else if (author) {
          const pubRe = /<(?:div|p)\b[^>]*class="[^"]*book-main-publisher[^"]*"[^>]*>/i;
          if (pubRe.test(rawContent)) {
            rawContent = rawContent.replace(pubRe, `<div class="book-main-author">${escHtml(author)}</div>$&`);
          } else {
            rawContent = rawContent.replace(/<\/div>\s*$/i, `<div class="book-main-author">${escHtml(author)}</div></div>`);
          }
        }
      }

      return {
        id: sec.id || `sec_${idx + 1}`,
        title: (sec.title || `Section ${idx + 1}`).trim(),
        subtitle: (sec.subtitle || '').trim(),
        chapterNumber: shouldShowNumber ? rawNum : '',
        type: sec.type || 'chapter',
        subType: isTitlePage ? 'title_page' : (isToc ? 'toc' : (sec.subType || '')),
        showHeader: showHeader,
        includeInToc: (isTitlePage || isToc) ? false : (sec.includeInToc !== false),
        hasDropCap: (isTitlePage || isToc) ? false : !!sec.hasDropCap,
        content: stripMeta ? this.cleanHtmlImagesMetadata(rawContent) : rawContent
      };
    });

    const payloadJson = JSON.stringify({
      title,
      subtitle,
      author,
      insideCoverAuthorSpot,
      showSeparateLicensePill,
      publisher,
      licenseType: rawLicenseType,
      licenseBadge,
      licenseShortLabel,
      brandAccentColor,
      brandLogoMode,
      brandLogo,
      isBuiltInFmLogo,
      allowPlrRebrand,
      plrPassAllowed,
      watermarkText: book.watermarkEnabled ? ((book.watermarkText || '').trim() || 'PREVIEW COPY · DO NOT DISTRIBUTE') : '',
      watermarkImage: options.overrideWatermarkImage !== undefined ? options.overrideWatermarkImage : (book.watermarkEnabled ? (book.watermarkImage || '') : ''),
      coverImage,
      sections
    }).replace(/<\/script>/gi, '<\\/script>');

    return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${this.escapeHtml(title)} — Interactive Book</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=EB+Garamond:ital,wght@0,400;0,600;0,700;1,400&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&family=Merriweather:ital,wght@0,300;0,400;0,700;1,300;1,400&family=Outfit:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --brand-hex: ${pal.hex};
      --brand-rgb: ${pal.rgb};
      --brand-dark: ${pal.darkHex};
      --brand-deeper: ${pal.deeperHex};
      --brand-light: ${pal.lightHex};
      --brand-contrast: ${pal.contrast};
      --bg-outer: #080a0f;
      --bg-desk: radial-gradient(circle at 50% 20%, #161d2a 0%, #07090e 100%);
      --page-bg: #fdfbf7;
      --page-bg-alt: #f7f3eb;
      --page-text: #1c1917;
      --page-muted: #57534e;
      --page-border: #e5dec9;
      --code-bg: #f1ede4;
      --code-border: #dfd6c3;
      --code-text: #1e293b;
      --inline-code-bg: rgba(15, 23, 42, 0.07);
      --accent: var(--brand-hex);
      --accent-glow: rgba(var(--brand-rgb), 0.28);
      --toolbar-bg: rgba(15, 20, 28, 0.88);
      --toolbar-text: #f1f5f9;
      --toolbar-border: rgba(255, 255, 255, 0.12);
      --font-Scale: 1;
    }

    [data-theme="dark"] {
      --bg-outer: #06080c;
      --bg-desk: radial-gradient(circle at 50% 20%, #131924 0%, #05070a 100%);
      --page-bg: #141821;
      --page-bg-alt: #10141c;
      --page-text: #e2e8f0;
      --page-muted: #94a3b8;
      --page-border: #262f40;
      --code-bg: #0b0f17;
      --code-border: #253045;
      --code-text: #e2e8f0;
      --inline-code-bg: rgba(148, 163, 184, 0.16);
      --accent: var(--brand-hex);
    }

    [data-theme="sepia"] {
      --bg-outer: #1a1510;
      --bg-desk: radial-gradient(circle at 50% 20%, #2b2319 0%, #120e0a 100%);
      --page-bg: #f6eedc;
      --page-bg-alt: #efe4cd;
      --page-text: #3d2f24;
      --page-muted: #6e5a49;
      --page-border: #dccbb1;
      --code-bg: #ebe0c9;
      --code-border: #d3c0a3;
      --code-text: #2c2017;
      --inline-code-bg: rgba(61, 47, 36, 0.09);
      --accent: var(--brand-deeper);
    }

    [data-theme="light"] {
      --bg-outer: #cbd5e1;
      --bg-desk: radial-gradient(circle at 50% 20%, #e2e8f0 0%, #94a3b8 100%);
      --page-bg: #ffffff;
      --page-bg-alt: #f8fafc;
      --page-text: #0f172a;
      --page-muted: #64748b;
      --page-border: #e2e8f0;
      --code-bg: #f1f5f9;
      --code-border: #cbd5e1;
      --code-text: #0f172a;
      --inline-code-bg: rgba(15, 23, 42, 0.07);
      --accent: var(--brand-dark);
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    body {
      font-family: 'Merriweather', Georgia, serif;
      background: var(--bg-desk);
      background-color: var(--bg-outer);
      color: var(--page-text);
      min-height: 100vh;
      overflow-x: hidden;
      display: flex;
      flex-direction: column;
      user-select: none;
    }

    /* ======================================================================
       Top Glass Command Bar
       ====================================================================== */
    .top-bar {
      position: fixed;
      top: 0; left: 0; right: 0;
      height: 58px;
      background: var(--toolbar-bg);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border-bottom: 1px solid var(--toolbar-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 20px;
      z-index: 2000;
      color: var(--toolbar-text);
      font-family: 'Inter', sans-serif;
    }

    .bar-left, .bar-right {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .bar-title {
      font-family: 'Outfit', sans-serif;
      font-weight: 700;
      font-size: 0.98rem;
      color: #fff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 380px;
    }

    .bar-author {
      font-size: 0.78rem;
      color: #94a3b8;
      padding-left: 8px;
      border-left: 1px solid rgba(255,255,255,0.15);
    }

    .ui-btn {
      background: rgba(255,255,255,0.07);
      border: 1px solid rgba(255,255,255,0.14);
      color: #e2e8f0;
      padding: 6px 12px;
      border-radius: 8px;
      font-family: 'Inter', sans-serif;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.18s ease;
    }

    .bar-brand-logo {
      display: inline-flex;
      align-items: center;
      max-height: 30px;
      padding-right: 8px;
      border-right: 1px solid rgba(255,255,255,0.14);
    }

    .bar-brand-logo img {
      height: 28px;
      max-width: 132px;
      width: auto;
      object-fit: contain;
      display: block;
    }

    .ui-btn:hover {
      background: rgba(var(--brand-rgb), 0.18);
      border-color: var(--brand-hex);
      color: #fff;
    }

    .ui-btn.active {
      background: linear-gradient(135deg, var(--brand-hex), var(--brand-dark));
      border-color: var(--brand-hex);
      color: var(--brand-contrast);
      font-weight: 700;
    }

    .ui-btn-plr {
      border-color: rgba(var(--brand-rgb), 0.55);
      background: rgba(var(--brand-rgb), 0.14);
      color: var(--brand-light);
    }

    /* ======================================================================
       Slide-Out Table of Contents Drawer
       ====================================================================== */
    .toc-drawer {
      position: fixed;
      top: 58px;
      left: 0;
      bottom: 0;
      width: 320px;
      background: rgba(12, 16, 23, 0.96);
      backdrop-filter: blur(20px);
      border-right: 1px solid var(--toolbar-border);
      z-index: 1900;
      transform: translateX(-100%);
      transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);
      display: flex;
      flex-direction: column;
      font-family: 'Inter', sans-serif;
      color: #f1f5f9;
    }

    .toc-drawer.open {
      transform: translateX(0);
      box-shadow: 12px 0 40px rgba(0,0,0,0.6);
    }

    .toc-header {
      padding: 18px 20px;
      border-bottom: 1px solid rgba(255,255,255,0.08);
      font-weight: 700;
      font-size: 0.85rem;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--brand-hex);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .toc-list {
      flex: 1;
      overflow-y: auto;
      padding: 12px;
      list-style: none;
    }

    .toc-item {
      padding: 10px 14px;
      border-radius: 8px;
      cursor: pointer;
      font-size: 0.84rem;
      color: #cbd5e1;
      margin-bottom: 4px;
      transition: all 0.15s;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .toc-item:hover {
      background: rgba(255,255,255,0.07);
      color: #fff;
    }

    .toc-item.active {
      background: rgba(var(--brand-rgb), 0.18);
      border: 1px solid rgba(var(--brand-rgb), 0.48);
      color: var(--brand-light);
      font-weight: 600;
    }

    .toc-page-badge {
      font-size: 0.7rem;
      color: #64748b;
      font-family: monospace;
    }

    /* ======================================================================
       VIEW MODE 1: 3D Page-Turning Book Spread (Zenith Flipbook Engine)
       ====================================================================== */
    #flipbook-stage {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 76px 24px 68px;
      min-height: 100vh;
      overflow: hidden;
    }

    .book-scene {
      width: 1120px;
      height: 760px;
      position: relative;
      perspective: 3200px;
      transform: scale(var(--book-scale, 1));
      transform-origin: center center;
      transition: transform 0.25s ease;
    }

    .book-spread {
      width: 100%;
      height: 100%;
      position: relative;
      transform-style: preserve-3d;
      border-radius: 6px;
      box-shadow: 0 30px 70px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.08);
    }

    /* Center Book Spine Crease */
    .book-spread::after {
      content: '';
      position: absolute;
      top: 0;
      left: 50%;
      width: 28px;
      height: 100%;
      transform: translateX(-50%);
      background: linear-gradient(90deg,
        rgba(0,0,0,0.0) 0%,
        rgba(0,0,0,0.22) 42%,
        rgba(0,0,0,0.42) 50%,
        rgba(255,255,255,0.08) 54%,
        rgba(0,0,0,0.0) 100%);
      z-index: 1500;
      pointer-events: none;
    }

    /* Left Static Base (Inside Front Cover when on Leaf 0) */
    .inside-cover-left {
      position: absolute;
      top: 0; left: 0;
      width: 50%; height: 100%;
      background: linear-gradient(135deg, #0d1118 0%, #171f2e 100%);
      border-radius: 6px 0 0 6px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 48px;
      text-align: center;
      color: #f8fafc;
      border-right: 1px solid rgba(255,255,255,0.08);
      box-shadow: inset -12px 0 30px rgba(0,0,0,0.6);
      z-index: 0;
    }

    .inside-cover-emblem {
      width: 78px;
      height: 78px;
      border-radius: 20px;
      background: linear-gradient(135deg, var(--brand-hex), var(--brand-deeper));
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 2.2rem;
      color: var(--brand-contrast);
      font-weight: 900;
      margin-bottom: 20px;
      box-shadow: 0 14px 32px rgba(var(--brand-rgb), 0.32);
    }

    .inside-cover-logo-wrap {
      margin-bottom: 20px;
      padding: 10px 18px;
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.035);
      border: 1px solid rgba(var(--brand-rgb), 0.32);
      box-shadow: 0 14px 34px rgba(var(--brand-rgb), 0.2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      max-width: 240px;
    }

    .inside-cover-logo-img {
      max-width: 204px;
      max-height: 68px;
      width: auto;
      height: auto;
      object-fit: contain;
      display: block;
    }

    .inside-cover-title {
      font-family: 'Cinzel', serif;
      font-size: 1.5rem;
      font-weight: 700;
      color: #f8fafc;
      margin-bottom: 10px;
      line-height: 1.3;
    }

    .inside-cover-author {
      font-family: 'Outfit', sans-serif;
      font-size: 0.85rem;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      color: var(--brand-hex);
      margin-bottom: 24px;
    }

    .inside-cover-hint {
      font-family: 'Inter', sans-serif;
      font-size: 0.76rem;
      color: #94a3b8;
      max-width: 280px;
      line-height: 1.6;
      border-top: 1px solid rgba(255,255,255,0.1);
      padding-top: 16px;
    }

    /* 3D Turning Leaf */
    .page-leaf {
      width: 50%;
      height: 100%;
      position: absolute;
      top: 0;
      right: 0;
      transform-origin: left center;
      transform-style: preserve-3d;
      transition: transform 0.72s cubic-bezier(0.645, 0.045, 0.355, 1);
    }

    /* Only leaves around the open spread are painted & GPU-layered; long books otherwise exhaust GPU memory and render blank */
    .page-leaf.leaf-near {
      will-change: transform;
    }

    .page-leaf.leaf-far {
      visibility: hidden;
    }

    .page-leaf.flipped {
      transform: rotateY(-180deg);
    }

    .page-leaf.flipping {
      z-index: 1400 !important;
    }

    .page-face {
      position: absolute;
      inset: 0;
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
      background: var(--page-bg);
      color: var(--page-text);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .page-front {
      border-radius: 0 6px 6px 0;
      box-shadow: inset 10px 0 24px rgba(0,0,0,0.08);
      border-left: 1px solid var(--page-border);
    }

    .page-back {
      transform: rotateY(180deg);
      border-radius: 6px 0 0 6px;
      box-shadow: inset -10px 0 24px rgba(0,0,0,0.08);
      border-right: 1px solid var(--page-border);
    }

    .page-watermark {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%) rotate(-32deg);
      font-family: 'Outfit', sans-serif;
      font-size: 1.55rem;
      font-weight: 800;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--page-text);
      opacity: 0.18;
      white-space: nowrap;
      pointer-events: none;
      user-select: none;
      z-index: 2;
      text-align: center;
      max-width: 130%;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .page-watermark-img {
      position: absolute;
      inset: 3% 4%;
      top: 3%;
      left: 4%;
      transform: none;
      width: 92%;
      height: 94%;
      max-width: none;
      max-height: none;
      object-fit: contain;
      opacity: 0.22;
      pointer-events: none;
      user-select: none;
      z-index: 2;
    }

    .page-watermark-tile {
      position: absolute;
      inset: 0;
      background-size: 92% auto;
      background-repeat: repeat-y;
      background-position: top center;
      opacity: 0.22;
      pointer-events: none;
      user-select: none;
      z-index: 2;
    }

    [data-theme="sepia"] .page-watermark-img,
    [data-theme="light"] .page-watermark-img,
    [data-theme="sepia"] .page-watermark-tile,
    [data-theme="light"] .page-watermark-tile {
      opacity: 0.27;
    }

    /* Page Inner Layout */
    .page-running-head {
      padding: 18px 42px 8px;
      font-family: 'Inter', sans-serif;
      font-size: 0.68rem;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--page-muted);
      display: flex;
      justify-content: space-between;
      border-bottom: 1px solid rgba(128,128,128,0.12);
      flex-shrink: 0;
    }

    .page-body {
      flex: 1;
      min-height: 0;
      padding: 18px 40px;
      overflow-y: auto;
      scrollbar-width: thin;
      /* Reserve the scrollbar lane so a page never narrows (and re-wraps) when a scrollbar appears; the paginator probe gets the same lane */
      scrollbar-gutter: stable;
      font-size: calc(0.94rem * var(--font-Scale, 1));
      line-height: 1.66;
      user-select: text;
    }

    .page-body.cover-bleed {
      position: relative;
      width: 100%;
      height: 100%;
      padding: 0 !important;
      overflow: hidden !important;
      scrollbar-gutter: auto;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #090d16;
    }

    .cover-ambient-bg {
      position: absolute;
      inset: -24px;
      background-size: cover;
      background-position: center;
      filter: blur(22px) brightness(0.45) saturate(1.15);
      transform: scale(1.08);
      pointer-events: none;
      z-index: 0;
    }

    .page-body.cover-bleed img,
    .page-body.cover-bleed img.cover-main-img {
      position: relative;
      z-index: 1;
      width: 100% !important;
      height: 100% !important;
      max-width: 100% !important;
      max-height: 100% !important;
      object-fit: contain !important;
      object-position: center center !important;
      margin: 0 !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      cursor: pointer !important;
    }

    .page-footer {
      padding: 10px 42px 16px;
      font-family: 'Inter', sans-serif;
      font-size: 0.74rem;
      color: var(--page-muted);
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 1px solid rgba(128,128,128,0.1);
      flex-shrink: 0;
    }

    .page-corner-turn {
      font-size: 0.7rem;
      color: var(--accent);
      cursor: pointer;
      font-weight: 600;
      opacity: 0.75;
      transition: opacity 0.15s;
    }
    .page-corner-turn:hover { opacity: 1; }

    /* ======================================================================
       Book Typography & Visual Plates Inside Pages
       ====================================================================== */
    .chapter-banner {
      text-align: center;
      margin: 10px 0 22px;
      padding-bottom: 14px;
      border-bottom: 2px solid var(--accent);
    }

    .chapter-num-label {
      font-family: 'Outfit', sans-serif;
      font-size: 0.75rem;
      font-weight: 800;
      letter-spacing: 0.22em;
      text-transform: uppercase;
      color: var(--accent);
      display: block;
      margin-bottom: 6px;
    }

    .chapter-main-heading {
      font-family: 'Cinzel', 'Playfair Display', Georgia, serif;
      font-size: 1.45rem;
      line-height: 1.25;
      font-weight: 700;
      color: var(--page-text);
    }

    .chapter-sub-heading {
      font-style: italic;
      font-size: 0.92rem;
      color: var(--page-muted);
      margin-top: 6px;
    }

    .page-body p {
      margin-bottom: 0.95em;
      text-align: justify;
    }

    .page-body h1, .page-body h2, .page-body h3 {
      font-family: 'Outfit', sans-serif;
      color: var(--page-text);
      margin: 1.1em 0 0.5em;
      line-height: 1.3;
    }

    .page-body h2 { font-size: 1.18rem; border-bottom: 1px solid var(--page-border); padding-bottom: 4px; }
    .page-body h3 { font-size: 1.02rem; color: var(--accent); }

    .page-body ul, .page-body ol {
      margin: 0.6em 0 1em 1.4em;
    }

    .page-body li {
      margin-bottom: 0.35em;
    }

    .page-body li p {
      margin-bottom: 0.25em;
      text-align: left;
    }

    .page-body ul.task-list {
      list-style: none;
      margin-left: 0;
      padding-left: 1.65em;
    }

    .page-body li.task-list-item {
      list-style: none;
      position: relative;
    }

    .page-body li.task-list-item input.task-checkbox {
      position: absolute;
      left: -1.45em;
      top: 0.28em;
      width: 0.95em;
      height: 0.95em;
      margin: 0;
      accent-color: var(--accent);
      -webkit-appearance: none;
      appearance: none;
      border: 1.5px solid var(--page-muted);
      border-radius: 3px;
      background: transparent;
      opacity: 1;
    }

    .page-body li.task-list-item input.task-checkbox:checked {
      background: var(--accent);
      border-color: var(--accent);
    }

    .page-body code {
      font-family: 'JetBrains Mono', Consolas, 'Courier New', monospace;
      font-size: 0.84em;
      background: var(--inline-code-bg);
      color: var(--code-text);
      border: 1px solid var(--code-border);
      border-radius: 4px;
      padding: 0.1em 0.38em;
      overflow-wrap: break-word;
    }

    .page-body pre {
      font-family: 'JetBrains Mono', Consolas, 'Courier New', monospace;
      font-size: 0.78rem;
      line-height: 1.48;
      background: var(--code-bg);
      color: var(--code-text);
      border: 1px solid var(--code-border);
      border-left: 3px solid var(--accent);
      border-radius: 6px;
      padding: 11px 14px;
      margin: 12px 0;
      white-space: pre-wrap;
      overflow-wrap: break-word;
      word-break: normal;
      overflow-x: auto;
      text-align: left;
      text-indent: 0;
    }

    .page-body pre code {
      background: transparent;
      border: none;
      border-radius: 0;
      padding: 0;
      font-size: inherit;
      color: inherit;
      white-space: inherit;
    }

    .page-body figure, .book-figure {
      margin: 14px auto;
      text-align: center;
    }

    .page-body:not(.cover-bleed) img {
      max-width: 100%;
      max-height: 390px;
      width: auto;
      height: auto;
      object-fit: contain;
      border-radius: 8px;
      display: block;
      margin: 8px auto;
      box-shadow: 0 8px 24px rgba(0,0,0,0.22);
      cursor: zoom-in;
    }

    .page-body.plate-page:not(.cover-bleed) img {
      max-height: 550px;
    }

    .page-body figcaption {
      font-size: 0.78rem;
      font-style: italic;
      color: var(--page-muted);
      margin-top: 6px;
    }

    .page-body .book-video {
      margin: 12px auto;
      width: 100%;
      text-align: center;
      position: relative;
      z-index: 3;
    }

    .page-body .book-video-frame {
      width: 100%;
      aspect-ratio: 16 / 9;
      max-height: 290px;
      border-radius: 8px;
      overflow: hidden;
      background: #0b0f19;
      box-shadow: 0 8px 24px rgba(0,0,0,0.22);
    }

    .page-body .book-video-frame iframe,
    .page-body .book-video-frame video {
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
    }

    .page-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 14px 0;
      font-size: 0.82rem;
      font-family: 'Inter', sans-serif;
    }

    .page-body th, .page-body td {
      border: 1px solid var(--page-border);
      padding: 7px 10px;
      text-align: left;
      vertical-align: top;
    }

    .page-body th {
      background: var(--page-bg-alt);
      font-weight: 700;
      color: var(--accent);
    }

    .page-body th p, .page-body td p {
      text-align: left;
      margin: 0 0 0.35em;
    }

    .page-body th p:last-child, .page-body td p:last-child {
      margin-bottom: 0;
    }

    .page-body .callout {
      margin: 1.1em 0;
      padding: 0.75em 1em 0.8em;
      border: 1px solid var(--page-border);
      border-left: 4px solid var(--accent);
      border-radius: 6px;
      background: var(--page-bg-alt);
    }

    .page-body .callout p {
      margin: 0.3em 0 0;
      text-align: left;
    }

    .page-body .callout-title {
      display: block;
      font-family: 'Inter', sans-serif;
      font-size: 0.7rem;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--accent);
    }

    .page-body .callout.tip { border-left-color: #2b7a4b; }
    .page-body .callout.tip .callout-title { color: #2b7a4b; }
    .page-body .callout.warning { border-left-color: #c05621; }
    .page-body .callout.warning .callout-title { color: #c05621; }
    .page-body .callout.takeaway { border-left-color: #3182ce; }
    .page-body .callout.takeaway .callout-title { color: #3182ce; }

    .page-body .scene-break {
      text-align: center;
      margin: 1.4em auto;
      letter-spacing: 0.4em;
      color: var(--page-muted);
    }

    .page-body blockquote {
      border-left: 3px solid var(--accent);
      padding: 8px 16px;
      margin: 14px 0;
      background: var(--page-bg-alt);
      font-style: italic;
      border-radius: 0 6px 6px 0;
    }

    /* Front Matter Title Page & Special Book Layouts Inside 3D Flipbook */
    .page-body .frontmatter-title-page {
      text-align: center !important;
      padding: 54px 16px 28px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 460px;
    }
    .page-body .frontmatter-title-page p {
      text-indent: 0 !important;
      text-align: center !important;
      margin: 0.65rem auto !important;
    }
    .page-body .frontmatter-title-page .book-main-title {
      font-family: 'Cinzel', 'Playfair Display', Georgia, serif;
      font-size: 1.9rem;
      font-weight: 700;
      line-height: 1.24;
      letter-spacing: 0.03em;
      color: var(--page-text);
      margin: 0 0 14px 0;
      text-align: center !important;
      border: none;
    }
    .page-body .frontmatter-title-page .book-main-subtitle {
      font-family: 'EB Garamond', Georgia, serif;
      font-size: 1.12rem;
      font-style: italic;
      color: var(--page-muted);
      line-height: 1.45;
      max-width: 88%;
      margin: 0 auto 26px auto;
      text-align: center !important;
    }
    .page-body .frontmatter-title-page .book-main-author {
      font-family: 'Outfit', 'Inter', sans-serif;
      font-size: 0.96rem;
      font-weight: 700;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--accent);
      margin-top: 22px;
      padding-top: 20px;
      border-top: 1px solid var(--page-border);
      min-width: 160px;
      text-align: center !important;
    }
    .page-body .frontmatter-title-page .book-main-publisher {
      font-family: 'Outfit', 'Inter', sans-serif;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--page-muted);
      margin-top: auto;
      padding-top: 44px;
      text-align: center !important;
    }
    .page-body .dedication-page,
    .page-body .part-divider-page {
      text-align: center !important;
      padding: 80px 20px 30px;
    }
    .page-body .dedication-page p,
    .page-body .part-divider-page p {
      text-align: center !important;
      text-indent: 0 !important;
      font-style: italic;
    }

    /* Official Product License Certificate Inside 3D Flipbook (Compact 1-Page Fit) */
    .license-certificate-page {
      border: 2px solid var(--accent);
      border-radius: 10px;
      padding: 11px 14px;
      background: var(--page-bg-alt);
      font-family: 'Inter', sans-serif;
    }
    .lic-cert-header {
      text-align: center;
      border-bottom: 1px solid var(--page-border);
      padding-bottom: 7px;
      margin-bottom: 7px;
    }
    .lic-kicker {
      font-size: 0.6rem;
      font-weight: 800;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--page-muted);
      margin-bottom: 2px;
    }
    .lic-main-title {
      font-size: 1.05rem !important;
      margin: 2px 0 5px !important;
      font-weight: 800;
    }
    .lic-badge-pill {
      display: inline-block;
      padding: 2px 10px;
      border-radius: 999px;
      background: rgba(var(--brand-rgb), 0.18);
      border: 1px solid var(--accent);
      color: var(--accent);
      font-size: 0.65rem;
      font-weight: 800;
      letter-spacing: 0.08em;
      margin-bottom: 4px;
    }
    .lic-product-line, .lic-summary-text {
      font-size: 0.72rem;
      line-height: 1.38;
      text-align: center !important;
      margin-bottom: 3px !important;
    }
    .lic-subhead {
      font-size: 0.7rem !important;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      margin: 6px 0 4px !important;
      color: var(--accent) !important;
    }
    .license-rights-table {
      font-size: 0.68rem !important;
      margin: 4px 0 8px !important;
    }
    .license-rights-table th, .license-rights-table td {
      padding: 4px 6px !important;
      line-height: 1.25;
    }
    .lic-active-row {
      background: rgba(var(--brand-rgb), 0.16);
      font-weight: 700;
    }
    .lic-this-tag {
      font-size: 0.58rem;
      color: var(--accent);
      font-weight: 800;
    }
    .lic-yes { color: #10b981; font-weight: 800; }
    .lic-cond { color: var(--accent); font-weight: 700; }
    .lic-terms-list {
      font-size: 0.7rem;
      line-height: 1.35;
      margin: 3px 0 6px 16px !important;
    }
    .lic-terms-list li {
      margin-bottom: 2px !important;
    }
    .lic-footer-stamp {
      font-size: 0.62rem;
      text-align: center !important;
      color: var(--page-muted);
      border-top: 1px dashed var(--page-border);
      padding-top: 5px;
      margin-bottom: 0 !important;
    }
    .inside-cover-license {
      display: inline-block;
      margin-bottom: 16px;
      padding: 5px 14px;
      border-radius: 999px;
      border: 1px solid rgba(var(--brand-rgb), 0.5);
      background: rgba(var(--brand-rgb), 0.15);
      color: var(--brand-light);
      font-family: 'Inter', sans-serif;
      font-size: 0.68rem;
      font-weight: 800;
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }

    .drop-cap {
      float: left;
      font-family: 'Cinzel', Georgia, serif;
      font-size: 3.1em;
      line-height: 0.82;
      padding-right: 10px;
      padding-top: 4px;
      color: var(--accent);
      font-weight: 700;
    }

    /* ======================================================================
       Bottom Flipbook Controls Bar
       ====================================================================== */
    .bottom-bar {
      position: fixed;
      bottom: 0; left: 0; right: 0;
      height: 54px;
      background: var(--toolbar-bg);
      backdrop-filter: blur(16px);
      border-top: 1px solid var(--toolbar-border);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 18px;
      z-index: 2000;
      font-family: 'Inter', sans-serif;
      color: #e2e8f0;
    }

    .nav-pill-btn {
      background: linear-gradient(135deg, var(--brand-hex), var(--brand-dark));
      color: var(--brand-contrast);
      border: none;
      padding: 8px 20px;
      border-radius: 999px;
      font-weight: 800;
      font-size: 0.78rem;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      cursor: pointer;
      transition: transform 0.15s, box-shadow 0.15s;
      box-shadow: 0 4px 14px rgba(var(--brand-rgb), 0.32);
    }

    .nav-pill-btn:hover:not(:disabled) {
      transform: translateY(-1px);
      box-shadow: 0 6px 20px rgba(var(--brand-rgb), 0.48);
    }

    .nav-pill-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .page-counter {
      font-family: monospace;
      font-size: 0.85rem;
      color: #cbd5e1;
      min-width: 140px;
      text-align: center;
    }

    .scrubber-range {
      width: 220px;
      accent-color: var(--brand-hex);
      cursor: pointer;
    }

    /* ======================================================================
       VIEW MODE 2: Scrollable Reader View (For Phones or Continuous Reading)
       ====================================================================== */
    #scroll-stage {
      display: none;
      max-width: 860px;
      width: 100%;
      margin: 80px auto 80px;
      padding: 0 20px;
      user-select: text;
    }

    .scroll-chapter-card {
      background: var(--page-bg);
      color: var(--page-text);
      border: 1px solid var(--page-border);
      border-radius: 14px;
      padding: clamp(24px, 5vw, 56px);
      margin-bottom: 36px;
      box-shadow: 0 20px 50px rgba(0,0,0,0.35);
      font-size: calc(1.05rem * var(--font-Scale, 1));
      line-height: 1.85;
    }

    /* Image Lightbox Zoom */
    #lightbox-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,0.92);
      z-index: 5000;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 24px;
      cursor: zoom-out;
    }
    #lightbox-overlay.active { display: flex; }
    #lightbox-overlay img {
      max-width: 95vw;
      max-height: 92vh;
      object-fit: contain;
      border-radius: 8px;
      box-shadow: 0 20px 60px rgba(0,0,0,0.8);
    }

    @media (max-width: 900px) {
      .bar-author, .scrubber-range { display: none; }
    }

    /* Section Action Bar in Scroll View */
    .scroll-card-actions {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 14px;
    }

    .print-sec-btn {
      background: rgba(var(--brand-rgb), 0.12);
      border: 1px solid rgba(var(--brand-rgb), 0.42);
      color: var(--accent);
      padding: 5px 12px;
      border-radius: 6px;
      font-family: 'Inter', sans-serif;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.15s ease;
    }

    .print-sec-btn:hover {
      background: var(--accent);
      color: var(--brand-contrast);
    }

    /* PLR White-Label Brand & Logo Switcher Modal */
    #plr-rebrand-modal {
      position: fixed;
      inset: 0;
      background: rgba(4, 7, 13, 0.8);
      backdrop-filter: blur(10px);
      z-index: 4500;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
      font-family: 'Inter', sans-serif;
      color: #f1f5f9;
    }
    #plr-rebrand-modal.active { display: flex; }
    .plr-card {
      width: 100%;
      max-width: 460px;
      background: #0f1522;
      border: 1px solid rgba(var(--brand-rgb), 0.45);
      border-radius: 16px;
      padding: 22px 24px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.75);
    }
    .plr-swatches {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 8px;
    }
    .plr-swatch {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 2px solid rgba(255,255,255,0.25);
      cursor: pointer;
      transition: transform 0.14s ease, border-color 0.14s ease;
    }
    .plr-swatch:hover, .plr-swatch.active {
      transform: scale(1.14);
      border-color: #ffffff;
      box-shadow: 0 0 0 2px rgba(255,255,255,0.3);
    }
    .plr-field { margin-top: 14px; }
    .plr-label {
      display: block;
      font-size: 0.74rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #94a3b8;
      margin-bottom: 6px;
    }
    .plr-input {
      width: 100%;
      background: #090d16;
      border: 1px solid rgba(255,255,255,0.16);
      border-radius: 8px;
      padding: 8px 11px;
      color: #f8fafc;
      font-size: 0.85rem;
      font-family: 'Inter', sans-serif;
    }

    /* ======================================================================
       HYPERLINKED IN-BOOK TABLE OF CONTENTS PAGE
       ====================================================================== */
    .book-toc-page {
      margin: 0.2rem 0 0.9rem 0;
    }
    .toc-page-header {
      text-align: center;
      border-bottom: 1.5px solid var(--page-border);
      padding-bottom: 10px;
      margin-bottom: 10px;
    }
    .toc-page-kicker {
      font-family: 'Inter', -apple-system, sans-serif;
      font-size: 0.66rem;
      font-weight: 800;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: var(--brand-dark);
      margin-bottom: 3px;
    }
    [data-theme="dark"] .toc-page-kicker {
      color: var(--brand-hex);
    }
    .toc-page-title {
      font-family: 'Cinzel', 'EB Garamond', Georgia, serif;
      font-size: 1.42rem !important;
      font-weight: 700 !important;
      color: var(--page-text);
      margin: 2px 0 4px 0 !important;
      line-height: 1.2 !important;
      text-align: center !important;
    }
    .toc-page-hint {
      font-family: 'Inter', -apple-system, sans-serif;
      font-size: 0.74rem !important;
      color: var(--page-muted);
      margin: 2px auto 0 auto !important;
      text-align: center !important;
      text-indent: 0 !important;
    }
    .page-body ol.toc-page-list,
    .page-body ul.toc-page-list,
    ol.toc-page-list {
      list-style: none !important;
      margin: 4px 0 0 0 !important;
      padding: 0 !important;
    }
    .page-body li.toc-page-row,
    li.toc-page-row {
      list-style: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border-bottom: 1px dashed var(--page-border);
    }
    .page-body li.toc-page-row.toc-sub-row,
    li.toc-page-row.toc-sub-row {
      padding-left: 16px !important;
      border-bottom-style: dotted;
    }
    a.toc-page-link {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      padding: 6.5px 6px;
      text-decoration: none !important;
      color: var(--page-text) !important;
      border-radius: 6px;
      cursor: pointer;
      transition: background 0.15s ease, transform 0.12s ease;
    }
    li.toc-page-row.toc-sub-row a.toc-page-link {
      padding: 4.5px 6px;
      font-size: 0.88em;
      color: var(--page-muted) !important;
    }
    a.toc-page-link:hover {
      background: rgba(var(--brand-rgb), 0.13) !important;
      color: var(--page-text) !important;
    }
    .toc-row-main {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
      flex: 1;
      text-align: left;
    }
    .toc-row-kicker {
      font-family: 'Inter', -apple-system, sans-serif;
      font-size: 0.68rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--brand-dark);
      flex-shrink: 0;
    }
    [data-theme="dark"] .toc-row-kicker {
      color: var(--brand-hex);
    }
    .toc-row-title {
      font-weight: 600;
      line-height: 1.34;
    }
    li.toc-page-row.toc-sub-row .toc-row-title {
      font-weight: 400;
    }
    .toc-row-page {
      font-family: 'Inter', -apple-system, sans-serif;
      font-size: 0.72rem;
      font-weight: 700;
      color: var(--brand-dark);
      background: rgba(var(--brand-rgb), 0.1);
      padding: 1px 7px;
      border-radius: 999px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    [data-theme="dark"] .toc-row-page {
      color: var(--brand-hex);
      background: rgba(var(--brand-rgb), 0.16);
    }

    /* ======================================================================
       PRINT STYLESHEET (Clean Ink-Friendly Checklists, Tables & Chapters)
       ====================================================================== */
    @media print {
      @page {
        margin: 0.6in;
      }

      html, body {
        background: #ffffff !important;
        color: #000000 !important;
        overflow: visible !important;
        height: auto !important;
        min-height: 0 !important;
        user-select: text !important;
      }

      .top-bar,
      .toc-drawer,
      .bottom-bar,
      #flipbook-stage,
      #lightbox-overlay,
      #plr-rebrand-modal,
      .scroll-card-actions {
        display: none !important;
      }

      #scroll-stage {
        display: block !important;
        max-width: 100% !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
      }

      .scroll-chapter-card {
        background: #ffffff !important;
        color: #000000 !important;
        border: none !important;
        box-shadow: none !important;
        padding: 0 !important;
        margin: 0 0 28px 0 !important;
        page-break-after: always;
        break-after: page;
        font-size: 11pt !important;
        line-height: 1.55 !important;
      }

      /* When printing a single checklist/section, hide all other sections */
      body.print-single-mode .scroll-chapter-card:not(.print-target-card) {
        display: none !important;
      }

      body.print-single-mode .scroll-chapter-card.print-target-card {
        page-break-after: auto !important;
        break-after: auto !important;
        margin-bottom: 0 !important;
      }

      .page-body h1, .page-body h2, .page-body h3,
      .chapter-main-heading, .chapter-sub-heading, .chapter-num-label {
        color: #000000 !important;
        page-break-after: avoid;
        break-after: avoid;
      }

      .chapter-banner {
        border-bottom: 2px solid #000000 !important;
        margin-bottom: 16px !important;
        padding-bottom: 10px !important;
      }

      .page-body table {
        width: 100% !important;
        border-collapse: collapse !important;
        page-break-inside: auto;
      }

      .page-body tr {
        page-break-inside: avoid;
        break-inside: avoid;
      }

      .page-body th, .page-body td {
        border: 1px solid #333333 !important;
        background: #ffffff !important;
        color: #000000 !important;
        padding: 6px 8px !important;
      }

      .page-body th {
        background: #f1f5f9 !important;
        font-weight: 700 !important;
      }

      .page-body figure, .page-body img, .page-body blockquote {
        page-break-inside: avoid;
        break-inside: avoid;
        max-height: 8.5in !important;
      }

      .page-body ul, .page-body ol {
        page-break-inside: auto;
      }

      .page-body li {
        page-break-inside: avoid;
        break-inside: avoid;
      }
    }
  </style>
</head>
<body>

  <!-- Top Navigation & Mode Switcher -->
  <header class="top-bar">
    <div class="bar-left">
      <button class="ui-btn" id="tocToggleBtn" title="Table of Contents">
        <span>☰ Contents</span>
      </button>
      <div class="bar-brand-logo" id="topBarLogoSpot" style="display:none;"></div>
      <div class="bar-title" id="topBarBookTitle">${this.escapeHtml(title)}</div>
      <div class="bar-author" id="topBarBookAuthor">${this.escapeHtml(author)}</div>
    </div>

    <div class="bar-right">
      <button class="ui-btn ui-btn-plr" id="plrRebrandOpenBtn" onclick="togglePlrModal(true)" style="display:none;" title="Private Label Rights: Switch Logo, Brand Colors &amp; Export Rebranded Copy">
        🏷️ Rebrand / Logo
      </button>
      <button class="ui-btn active" id="modeBookBtn" onclick="setViewMode('book')" title="3D Page-Turning Book Spread">
        📖 3D Book Flip
      </button>
      <button class="ui-btn" id="modeScrollBtn" onclick="setViewMode('scroll')" title="Continuous Scroll View (Best for Printing)">
        📜 Scroll View
      </button>
      <button class="ui-btn" onclick="printCurrentOrAll()" title="Print Current Section or Full Book (Ctrl+P)">
        🖨️ Print
      </button>

      <button class="ui-btn" onclick="adjustFont(-0.08)" title="Smaller Text">A−</button>
      <button class="ui-btn" onclick="adjustFont(0.08)" title="Larger Text">A+</button>

      <button class="ui-btn" onclick="setTheme('dark')" title="Dark Mode">🌙</button>
      <button class="ui-btn" onclick="setTheme('sepia')" title="Warm Sepia">📜</button>
      <button class="ui-btn" onclick="setTheme('light')" title="Crisp Paper">☀️</button>
    </div>
  </header>

  <!-- Slide-out Table of Contents -->
  <aside class="toc-drawer" id="tocDrawer">
    <div class="toc-header">
      <span>Table of Contents</span>
      <button class="ui-btn" style="padding:2px 8px;" onclick="toggleToc(false)">✕</button>
    </div>
    <ul class="toc-list" id="tocList"></ul>
  </aside>

  <!-- 1. 3D Book Spread Stage -->
  <main id="flipbook-stage">
    <div class="book-scene" id="bookScene">
      <div class="book-spread" id="bookSpread">
        <!-- Populated dynamically with 3D turning leaves -->
      </div>
    </div>
  </main>

  <!-- 2. Continuous Scroll Stage -->
  <main id="scroll-stage"></main>

  <!-- Bottom Page Flip Controls -->
  <footer class="bottom-bar" id="bottomBar">
    <button class="nav-pill-btn" id="prevBtn" onclick="prevLeaf()">◀ Prev Turn</button>
    <input type="range" class="scrubber-range" id="leafScrubber" min="0" value="0" oninput="jumpToLeaf(parseInt(this.value, 10))" />
    <div class="page-counter" id="pageCounter">Cover</div>
    <button class="nav-pill-btn" id="nextBtn" onclick="nextLeaf()">Next Turn ▶</button>
  </footer>

  <!-- Fullscreen Image Zoom Lightbox -->
  <div id="lightbox-overlay" onclick="this.classList.remove('active')">
    <img id="lightbox-img" src="" alt="Zoomed Figure" />
  </div>

  <!-- PLR Brand Color & Logo Switcher Modal (Unlocked for PLR Editions) -->
  <div id="plr-rebrand-modal" onclick="if(event.target===this)togglePlrModal(false)">
    <div class="plr-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <div style="font-weight:800;font-size:1.02rem;color:var(--brand-hex);">🏷️ Private Label Brand &amp; Logo Studio</div>
        <button class="ui-btn" type="button" style="padding:3px 9px;" onclick="togglePlrModal(false)">✕</button>
      </div>
      <p style="font-size:0.78rem;color:#94a3b8;line-height:1.45;">
        Customize the accent color, replace the <strong>default</strong> logo with your own logo, and download your rebranded standalone 3D Flipbook.
      </p>

      <div class="plr-field">
        <span class="plr-label">1. Choose Brand Accent Color</span>
        <div class="plr-swatches" id="plrModalSwatches">
          <button type="button" class="plr-swatch" data-hex="#f59e0b" style="background:#f59e0b;" title="Amber Gold"></button>
          <button type="button" class="plr-swatch" data-hex="#c8a464" style="background:#c8a464;" title="Champagne Foil"></button>
          <button type="button" class="plr-swatch" data-hex="#3b82f6" style="background:#3b82f6;" title="Royal Sapphire"></button>
          <button type="button" class="plr-swatch" data-hex="#10b981" style="background:#10b981;" title="Emerald Sage"></button>
          <button type="button" class="plr-swatch" data-hex="#8b5cf6" style="background:#8b5cf6;" title="Royal Amethyst"></button>
          <button type="button" class="plr-swatch" data-hex="#f43f5e" style="background:#f43f5e;" title="Rose Berry"></button>
          <button type="button" class="plr-swatch" data-hex="#06b6d4" style="background:#06b6d4;" title="Ocean Teal"></button>
          <button type="button" class="plr-swatch" data-hex="#ef4444" style="background:#ef4444;" title="Crimson Ruby"></button>
          <input type="color" id="plrCustomHexInput" value="#f59e0b" style="width:30px;height:28px;border:none;background:transparent;cursor:pointer;" title="Custom Hex Color" />
        </div>
      </div>

      <div class="plr-field">
        <span class="plr-label">2. Switch Brand Logo (Top Bar &amp; Inside Cover)</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="ui-btn active" onclick="document.getElementById('plrLogoUploadInput').click()">📤 Upload Your Logo</button>
          <button type="button" class="ui-btn" onclick="setPlrLogoMonogram()">🔤 Use Title Initials</button>
          <button type="button" class="ui-btn" id="plrClearWatermarkBtn" style="display:none;" onclick="clearPlrWatermark()">🧼 Remove Watermark</button>
          <input type="file" id="plrLogoUploadInput" accept="image/*" style="display:none;" />
        </div>
      </div>

      <div class="plr-field">
        <label class="plr-label" for="plrAuthorBrandInput">3. Your Brand / Author Name (Author Spot)</label>
        <input type="text" id="plrAuthorBrandInput" class="plr-input" placeholder="e.g. Your Brand Name or Coaching Studio" />
      </div>

      <div class="plr-field" style="background:rgba(255,255,255,0.04);padding:9px 11px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);">
        <label style="display:flex;align-items:flex-start;gap:8px;font-size:0.76rem;color:#cbd5e1;cursor:pointer;line-height:1.4;">
          <input type="checkbox" id="plrLockCustomerCopyCheck" checked style="margin-top:2px;" />
          <span><strong>Lock Customer Edition on Download:</strong> Hides this PLR Rebrand button &amp; switches the inner certificate to <em>Personal Use Only</em> for your end-buyers.</span>
        </label>
      </div>

      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
        <button type="button" class="ui-btn" onclick="togglePlrModal(false)">Preview Live</button>
        <button type="button" class="nav-pill-btn" onclick="downloadRebrandedPlrCopy()">💾 Download Rebranded .html</button>
      </div>
    </div>
  </div>

  <script id="flipbook-data-json" type="application/json">${payloadJson}</script>
  <script>
    const INITIAL_CLEAN_TEMPLATE = '<!DOCTYPE html>\\n' + document.documentElement.outerHTML;
    const BOOK_DATA = JSON.parse(document.getElementById('flipbook-data-json').textContent);
    const INITIAL_BRAND_STATE = {
      author: BOOK_DATA.author,
      publisher: BOOK_DATA.publisher,
      insideCoverAuthorSpot: BOOK_DATA.insideCoverAuthorSpot,
      showSeparateLicensePill: BOOK_DATA.showSeparateLicensePill,
      brandLogo: BOOK_DATA.brandLogo,
      brandLogoMode: BOOK_DATA.brandLogoMode,
      isBuiltInFmLogo: BOOK_DATA.isBuiltInFmLogo,
      titlePageSectionMap: (BOOK_DATA.sections || []).reduce((acc, s, idx) => {
        if (s && s.subType === 'title_page') acc[idx] = s.content || '';
        return acc;
      }, {})
    };

    let pages = [];       // Flat array of virtual book pages
    let totalLeaves = 0;  // Each leaf has a front page (right) and back page (left)
    let currentLeaf = 0;
    let viewMode = 'book';
    let fontScale = 1;

    // Flatten generic wrapper divs while preserving styled callouts, certificates & figures
    function extractFlowBlocks(rootEl) {
      const blocks = [];
      const atomicSelector = '.license-certificate-page, .callout, .frontmatter-title-page, .dedication-page, .about-author-page, .part-divider-page, .scene-break, .book-figure, .book-video';

      function walk(parent) {
        Array.from(parent.childNodes).forEach(node => {
          if (node.nodeType === 3) {
            const txt = node.textContent.trim();
            if (txt) {
              const p = document.createElement('p');
              p.textContent = txt;
              blocks.push(p);
            }
            return;
          }
          if (node.nodeType !== 1) return;
          const tag = (node.tagName || '').toUpperCase();
          const isTocWrapper = !!(node.classList && node.classList.contains('book-toc-page'));
          const isGenericWrapper = isTocWrapper || ((tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'MAIN') &&
            !(node.matches && node.matches(atomicSelector)) &&
            !node.className);
          if (isGenericWrapper && node.children && node.children.length > 0) {
            walk(node);
          } else {
            blocks.push(node.cloneNode(true));
          }
        });
      }

      walk(rootEl);
      return blocks;
    }

    // Split an oversized paragraph into smaller <p> chunks at sentence boundaries while preserving inline HTML (<strong>, <em>, <code>, <a>)
    function splitLongParagraphNode(pNode, maxCharsPerChunk = 650) {
      const raw = (pNode.innerHTML || '').trim();
      const plain = (pNode.textContent || '').trim();
      if (plain.length <= maxCharsPerChunk) return [pNode];
      if (/<(img|table|ul|ol|div|figure|pre|blockquote|svg|video|iframe)\\b/i.test(raw)) return [pNode];

      const tokens = [];
      Array.from(pNode.childNodes || []).forEach(node => {
        if (node.nodeType === 3) {
          const txt = node.textContent || '';
          if (!txt) return;
          const parts = txt.match(/[^.!?]+[.!?]+[\\s"')\\]]*|[^.!?]+$/g) || [txt];
          parts.forEach(part => {
            tokens.push({
              html: escapeHtml(part),
              len: part.length,
              endsSentence: /[.!?][\\s"')\\]]*$/.test(part)
            });
          });
        } else if (node.nodeType === 1) {
          const elHtml = node.outerHTML || '';
          const elTxt = node.textContent || '';
          const isBr = (node.tagName || '').toUpperCase() === 'BR';
          tokens.push({
            html: elHtml,
            len: elTxt.length,
            endsSentence: isBr || /[.!?]["')\\]]*\\s*$/.test(elTxt)
          });
        }
      });

      const sentences = [];
      let sentHtml = '';
      let sentLen = 0;
      tokens.forEach(tok => {
        sentHtml += tok.html;
        sentLen += tok.len;
        if (tok.endsSentence) {
          sentences.push({ html: sentHtml, len: sentLen });
          sentHtml = '';
          sentLen = 0;
        }
      });
      if (sentHtml) {
        sentences.push({ html: sentHtml, len: sentLen });
      }
      if (sentences.length <= 1) return [pNode];

      const chunks = [];
      let curHtml = '';
      let curLen = 0;
      const makeChunkPara = (htmlContent, isFirstChunk) => {
        const p = pNode.cloneNode(false);
        if (!isFirstChunk && p.id) p.removeAttribute('id');
        p.innerHTML = htmlContent.trim();
        return p;
      };

      sentences.forEach(s => {
        if (curLen > 0 && (curLen + s.len) > maxCharsPerChunk) {
          chunks.push(makeChunkPara(curHtml, chunks.length === 0));
          curHtml = s.html;
          curLen = s.len;
        } else {
          curHtml += s.html;
          curLen += s.len;
        }
      });
      if (curHtml.trim()) {
        chunks.push(makeChunkPara(curHtml, chunks.length === 0));
      }
      return chunks.length > 0 ? chunks : [pNode];
    }

    // Pixel-exact DOM Paginator: measures real rendered height inside a 560x760 leaf probe so pages NEVER scroll
    function paginateBook(book) {
      const outPages = [];

      // Page 0 (Front of Leaf 0): Front Cover (100% uncropped with ambient backdrop)
      if (book.coverImage) {
        const safeCoverAttr = String(book.coverImage).replace(/"/g, '&quot;');
        outPages.push({
          isCover: true,
          sectionIdx: -1,
          title: 'Front Cover',
          html: \`<div class="cover-ambient-bg" style="background-image:url(&quot;\${safeCoverAttr}&quot;)"></div><img class="cover-main-img" src="\${safeCoverAttr}" alt="Book Cover" />\`
        });
      } else {
        outPages.push({
          isCover: false,
          sectionIdx: -1,
          title: book.title,
          html: \`
            <div style="text-align:center; padding-top: 110px;">
              <div class="chapter-num-label">\${escapeHtml(book.publisher || 'INTERACTIVE EDITION')}</div>
              <h1 class="chapter-main-heading" style="font-size: 2.1rem; margin: 16px 0;">\${escapeHtml(book.title)}</h1>
              \${book.subtitle ? \`<p class="chapter-sub-heading" style="font-size:1.05rem;">\${escapeHtml(book.subtitle)}</p>\` : ''}
              <div style="width:80px; height:3px; background:var(--accent); margin:26px auto;"></div>
              <p style="font-family:'Outfit',sans-serif; font-weight:700; letter-spacing:0.15em; text-transform:uppercase; margin-top:36px; color:var(--accent);">\${escapeHtml(book.author)}</p>
            </div>
          \`
        });
      }

      // Create offscreen 560x760 leaf probe when running in a live browser DOM
      let faceProbe = null;
      let bodyProbe = null;
      let maxBodyH = 0;
      if (document.body && typeof document.body.appendChild === 'function') {
        try {
          faceProbe = document.createElement('div');
          faceProbe.style.cssText = 'position:fixed;left:-99999px;top:0;width:560px;height:760px;display:flex;flex-direction:column;justify-content:space-between;visibility:hidden;pointer-events:none;z-index:-9999;';
          faceProbe.innerHTML = '<div class="page-running-head"><span>Header</span><span>Author</span></div><div class="page-body" style="overflow:hidden;padding-bottom:30px;"></div><div class="page-footer"><span>Page 1</span><span>Turn ▶</span></div>';
          document.body.appendChild(faceProbe);
          bodyProbe = faceProbe.querySelector('.page-body');
          if (bodyProbe && bodyProbe.clientHeight > 150) {
            maxBodyH = bodyProbe.clientHeight;
          }
        } catch (_) {
          faceProbe = null;
          bodyProbe = null;
        }
      }

      const temp = document.createElement('div');

      (book.sections || []).forEach((sec, sIdx) => {
        temp.innerHTML = sec.content || '';

        const bannerHtml = sec.showHeader ? \`
          <div class="chapter-banner">
            \${sec.chapterNumber ? \`<span class="chapter-num-label">\${escapeHtml(sec.chapterNumber)}</span>\` : ''}
            <div class="chapter-main-heading">\${escapeHtml(sec.title)}</div>
            \${sec.subtitle ? \`<div class="chapter-sub-heading">\${escapeHtml(sec.subtitle)}</div>\` : ''}
          </div>
        \` : '';

        // Keep Official License Certificate & Rights Matrix together on 1 clean dedicated page
        if (sec.subType === 'license') {
          outPages.push({
            isCover: false,
            sectionIdx: sIdx,
            isSectionStart: true,
            title: sec.title,
            html: sec.content || ''
          });
          return;
        }

        // Fallback heuristic mode (e.g. headless Node tests where clientHeight === 0)
        if (!maxBodyH || !bodyProbe) {
          const children = Array.from(temp.childNodes || []).filter(n => {
            if (n.nodeType === 3) return (n.textContent || '').trim().length > 0;
            return n.nodeType === 1;
          });
          if (children.length === 0) {
            outPages.push({
              isCover: false,
              sectionIdx: sIdx,
              isSectionStart: true,
              title: sec.title,
              html: bannerHtml + (sec.content || '')
            });
            return;
          }
          let bucketHtml = bannerHtml;
          let bucketChars = bannerHtml ? 180 : 0;
          let isFirst = true;
          const flushFallback = () => {
            if (!bucketHtml.trim()) return;
            outPages.push({ isCover: false, sectionIdx: sIdx, isSectionStart: isFirst, title: sec.title, html: bucketHtml });
            bucketHtml = '';
            bucketChars = 0;
            isFirst = false;
          };
          children.forEach(node => {
            const outer = node.outerHTML || \`<p>\${escapeHtml(node.textContent)}</p>\`;
            const len = (node.textContent || '').trim().length;
            const hasImg = node.tagName === 'FIGURE' || node.tagName === 'IMG' || (node.querySelector && node.querySelector('img'));
            const weight = hasImg ? 650 : Math.max(80, len);
            if (bucketChars > 0 && bucketChars + weight > 1020) flushFallback();
            bucketHtml += outer + '\\n';
            bucketChars += weight;
          });
          if (bucketHtml.trim()) flushFallback();
          return;
        }

        // Real Browser Pixel-Measured Mode
        const rawBlocks = extractFlowBlocks(temp);

        // Standalone single-image / PDF plate section
        if (rawBlocks.length === 1 && (rawBlocks[0].tagName === 'IMG' || (rawBlocks[0].querySelector && rawBlocks[0].querySelector('img'))) && (temp.textContent || '').trim().length < 80) {
          outPages.push({
            isCover: false,
            isPlate: true,
            sectionIdx: sIdx,
            isSectionStart: true,
            title: sec.title,
            html: bannerHtml + rawBlocks[0].outerHTML
          });
          return;
        }

        // Pre-split any mega-paragraphs (> 750 chars) so single paragraphs never exceed a leaf
        const blocks = [];
        rawBlocks.forEach(b => {
          if ((b.tagName || '').toUpperCase() === 'P' && (b.textContent || '').trim().length > 750) {
            splitLongParagraphNode(b, 620).forEach(chunk => blocks.push(chunk));
          } else {
            blocks.push(b);
          }
        });

        bodyProbe.innerHTML = bannerHtml;
        let isFirstPageOfSec = true;

        const hasMeaningfulProbeContent = () => {
          if (!bodyProbe.children.length) return false;
          if (bodyProbe.children.length === 1 && bodyProbe.firstElementChild.classList.contains('chapter-banner')) {
            return false;
          }
          return true;
        };

        const flushProbePage = (allowCarryHeading = true) => {
          if (!bodyProbe.innerHTML.trim()) return null;
          // Orphan heading guard: if the final element on this page is a heading (H1-H4) and more blocks follow in this section, carry heading to next page
          let carriedHeading = null;
          const lastEl = bodyProbe.lastElementChild;
          if (allowCarryHeading && lastEl && /^H[1-4]$/i.test(lastEl.tagName) && bodyProbe.children.length > (bodyProbe.querySelector('.chapter-banner') ? 2 : 1)) {
            carriedHeading = lastEl.cloneNode(true);
            lastEl.remove();
          }
          outPages.push({
            isCover: false,
            sectionIdx: sIdx,
            isSectionStart: isFirstPageOfSec,
            title: sec.title,
            html: bodyProbe.innerHTML
          });
          bodyProbe.innerHTML = '';
          isFirstPageOfSec = false;
          if (carriedHeading) {
            bodyProbe.appendChild(carriedHeading);
          }
        };

        const appendBlockMeasured = (block) => {
          const tag = (block.tagName || '').toUpperCase();
          bodyProbe.appendChild(block);

          if (bodyProbe.scrollHeight <= maxBodyH) {
            return; // Fits cleanly without scrolling!
          }

          // Does not fit — remove and split or push to next page
          block.remove();

          // Case A: Split UL / OL list item-by-item across page boundary
          if ((tag === 'UL' || tag === 'OL') && block.children.length > 1) {
            const items = Array.from(block.children);
            const startNum = tag === 'OL' ? parseInt(block.getAttribute('start') || '1', 10) : 1;
            let listPart = block.cloneNode(false);
            let addedInCurrentPart = 0;
            bodyProbe.appendChild(listPart);

            items.forEach((li, idx) => {
              const liClone = li.cloneNode(true);
              listPart.appendChild(liClone);
              if (bodyProbe.scrollHeight > maxBodyH) {
                liClone.remove();
                if (addedInCurrentPart === 0) {
                  listPart.remove();
                  if (hasMeaningfulProbeContent()) {
                    flushProbePage();
                  }
                  listPart = block.cloneNode(false);
                  if (tag === 'OL') listPart.setAttribute('start', String(startNum + idx));
                  bodyProbe.appendChild(listPart);
                  listPart.appendChild(liClone);
                  addedInCurrentPart = 1;
                } else {
                  flushProbePage();
                  listPart = block.cloneNode(false);
                  if (tag === 'OL') listPart.setAttribute('start', String(startNum + idx));
                  bodyProbe.appendChild(listPart);
                  listPart.appendChild(liClone);
                  addedInCurrentPart = 1;
                }
              } else {
                addedInCurrentPart++;
              }
            });
            return;
          }

          // Case B: Split TABLE rows across page boundary if needed
          if (tag === 'TABLE') {
            // Split in place first so a long table starts on this page instead of leaving most of it blank
            if (hasMeaningfulProbeContent()) {
              const ipHead = block.querySelector('thead');
              const ipRows = Array.from(block.querySelectorAll('tbody tr'));
              if (ipRows.length >= 4) {
                const ipTbl = block.cloneNode(false);
                if (ipHead) ipTbl.appendChild(ipHead.cloneNode(true));
                const ipTb = document.createElement('tbody');
                ipTbl.appendChild(ipTb);
                bodyProbe.appendChild(ipTbl);
                let fitCount = 0;
                if (bodyProbe.scrollHeight <= maxBodyH) {
                  for (const tr of ipRows) {
                    const trClone = tr.cloneNode(true);
                    ipTb.appendChild(trClone);
                    if (bodyProbe.scrollHeight > maxBodyH) { trClone.remove(); break; }
                    fitCount++;
                  }
                }
                if (fitCount >= 2 && ipRows.length - fitCount >= 2) {
                  flushProbePage();
                  const restTbl = block.cloneNode(false);
                  if (ipHead) restTbl.appendChild(ipHead.cloneNode(true));
                  const restTb = document.createElement('tbody');
                  ipRows.slice(fitCount).forEach(tr => restTb.appendChild(tr.cloneNode(true)));
                  restTbl.appendChild(restTb);
                  appendBlockMeasured(restTbl);
                  return;
                }
                ipTbl.remove();
              }
            }
            if (hasMeaningfulProbeContent()) {
              flushProbePage();
              bodyProbe.appendChild(block);
              if (bodyProbe.scrollHeight <= maxBodyH) return;
              block.remove();
            }
            const headOnly = block.querySelector('thead');
            if (headOnly && !block.querySelector('tbody tr') && headOnly.rows.length > 1) {
              const movedBody = document.createElement('tbody');
              Array.from(headOnly.rows).slice(1).forEach(tr => movedBody.appendChild(tr));
              block.appendChild(movedBody);
            }
            const thead = block.querySelector('thead');
            const rows = Array.from(block.querySelectorAll('tbody tr'));
            if (rows.length > 1) {
              const makeTableShell = () => {
                const tbl = block.cloneNode(false);
                if (thead) tbl.appendChild(thead.cloneNode(true));
                const tb = document.createElement('tbody');
                tbl.appendChild(tb);
                return { tbl, tb };
              };
              let shell = makeTableShell();
              let rowsInPart = 0;
              bodyProbe.appendChild(shell.tbl);
              rows.forEach(tr => {
                const trClone = tr.cloneNode(true);
                shell.tb.appendChild(trClone);
                if (bodyProbe.scrollHeight > maxBodyH && rowsInPart > 0) {
                  trClone.remove();
                  flushProbePage();
                  shell = makeTableShell();
                  bodyProbe.appendChild(shell.tbl);
                  shell.tb.appendChild(trClone);
                  rowsInPart = 1;
                } else {
                  rowsInPart++;
                }
              });
              return;
            }
          }

          // Case B2: Split oversized PRE code blocks cleanly line-by-line across page boundaries
          if (tag === 'PRE') {
            if (hasMeaningfulProbeContent()) {
              flushProbePage();
              bodyProbe.appendChild(block);
              if (bodyProbe.scrollHeight <= maxBodyH) return;
              block.remove();
            }
            const codeChild = block.querySelector('code');
            const rawCode = codeChild ? (codeChild.textContent || '') : (block.textContent || '');
            const codeLines = rawCode.replace(/\\r\\n/g, '\\n').replace(/\\n$/, '').split('\\n');
            if (codeLines.length > 1) {
              const makePreShell = () => {
                const preEl = block.cloneNode(false);
                const codeEl = codeChild ? codeChild.cloneNode(false) : document.createElement('code');
                preEl.appendChild(codeEl);
                return { preEl, codeEl };
              };
              let shell = makePreShell();
              let partLines = [];
              bodyProbe.appendChild(shell.preEl);
              codeLines.forEach((ln) => {
                partLines.push(ln);
                shell.codeEl.textContent = partLines.join('\\n');
                if (bodyProbe.scrollHeight > maxBodyH && partLines.length > 1) {
                  partLines.pop();
                  shell.codeEl.textContent = partLines.join('\\n');
                  flushProbePage();
                  shell = makePreShell();
                  partLines = [ln];
                  shell.codeEl.textContent = ln;
                  bodyProbe.appendChild(shell.preEl);
                }
              });
              return;
            }
          }

          // Case C: Standard block — flush current page and place on fresh next page
          if (hasMeaningfulProbeContent()) {
            flushProbePage();
          }
          bodyProbe.appendChild(block);
          // If a single block STILL exceeds a fresh empty page and is a paragraph, split sentences
          if (bodyProbe.scrollHeight > maxBodyH && tag === 'P' && (block.textContent || '').trim().length > 320) {
            block.remove();
            const subParas = splitLongParagraphNode(block, 360);
            if (subParas.length > 1) {
              subParas.forEach(sp => {
                bodyProbe.appendChild(sp);
                if (bodyProbe.scrollHeight > maxBodyH && hasMeaningfulProbeContent() && bodyProbe.children.length > 1) {
                  sp.remove();
                  flushProbePage();
                  bodyProbe.appendChild(sp);
                }
              });
              return;
            }
            bodyProbe.appendChild(block);
          }
        };

        blocks.forEach(b => appendBlockMeasured(b));
        if (bodyProbe.innerHTML.trim()) {
          flushProbePage(false);
        }
        // If carry-over heading remained at very end, flush it too
        if (bodyProbe.innerHTML.trim()) {
          outPages.push({
            isCover: false,
            sectionIdx: sIdx,
            isSectionStart: isFirstPageOfSec,
            title: sec.title,
            html: bodyProbe.innerHTML
          });
          bodyProbe.innerHTML = '';
        }
      });

      if (faceProbe && faceProbe.parentNode) {
        faceProbe.parentNode.removeChild(faceProbe);
      }

      return outPages;
    }

    function escapeHtml(str) {
      return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function computeBookTitleMonogram(titleStr) {
      const cleaned = String(titleStr || '')
        .replace(/\\(\\d+\\)/g, '')
        .replace(/[^a-zA-Z0-9\\s]/g, ' ')
        .trim();
      const stopRe = /^(the|a|an|of|and|or|but|nor|so|yet|for|to|in|on|at|by|from|with|into|onto|upon|over|under|as|is|am|are|was|were|be|been|being|this|that|these|those|it|its|your|my|our|their|his|her|how|why|what|when|where|who)$/i;
      const words = cleaned.split(/\\s+/).filter(w => w && !stopRe.test(w));
      const pool = words.length > 0 ? words : cleaned.split(/\\s+/).filter(Boolean);
      const mono = pool.map(w => w[0]).join('').slice(0, 2).toUpperCase();
      return mono || 'FM';
    }

    function buildBuiltInFlipbooksLogo(accentHex) {
      const hex = /^#[0-9a-f]{6}$/i.test(String(accentHex || '').trim()) ? accentHex.trim() : '#f9e48f';
      const svg = \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 72" fill="none"><rect x="2" y="6" width="60" height="60" rx="14" fill="\${hex}" fill-opacity="0.16" stroke="\${hex}" stroke-width="2"/><path d="M16 24C22 21 28 22 32 26V50C28 46 22 45 16 48V24Z" fill="\${hex}"/><path d="M48 24C42 21 36 22 32 26V50C36 46 42 45 48 48V24Z" stroke="\${hex}" stroke-width="2.5" stroke-linejoin="round"/><path d="M44 19L33 25V47L44 41V19Z" fill="#ffffff" fill-opacity="0.9"/><text x="74" y="34" fill="#f8fafc" font-family="Outfit, Inter, system-ui, sans-serif" font-weight="800" font-size="18.5" letter-spacing="0.8">PRESSCRAFT</text><text x="74" y="53" fill="\${hex}" font-family="Outfit, Inter, system-ui, sans-serif" font-weight="700" font-size="11" letter-spacing="1.8">PUBLISHING STUDIO</text></svg>\`;
      return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    }

    function syncBrandLogoSpots() {
      const topSpot = document.getElementById('topBarLogoSpot');
      const topAuthor = document.getElementById('topBarBookAuthor');
      const plrBtn = document.getElementById('plrRebrandOpenBtn');

      if (plrBtn) {
        plrBtn.style.display = BOOK_DATA.allowPlrRebrand ? 'inline-flex' : 'none';
      }
      if (topAuthor) {
        topAuthor.textContent = BOOK_DATA.author || '';
      }

      let activeLogoUrl = '';
      if (BOOK_DATA.brandLogoMode !== 'monogram') {
        if (BOOK_DATA.isBuiltInFmLogo) {
          activeLogoUrl = buildBuiltInFlipbooksLogo(BOOK_DATA.brandAccentColor);
        } else if (BOOK_DATA.brandLogo) {
          activeLogoUrl = BOOK_DATA.brandLogo;
        }
      }

      if (topSpot) {
        if (activeLogoUrl) {
          const safeSrc = activeLogoUrl.replace(/"/g, '&quot;');
          topSpot.innerHTML = \`<img src="\${safeSrc}" alt="Brand Logo" />\`;
          topSpot.style.display = 'inline-flex';
        } else {
          topSpot.innerHTML = '';
          topSpot.style.display = 'none';
        }
      }

      return activeLogoUrl;
    }

    function buildFlipbookDOM() {
      pages = paginateBook(BOOK_DATA);
      totalLeaves = Math.ceil(pages.length / 2);
      if (currentLeaf > totalLeaves) currentLeaf = totalLeaves;

      const spread = document.getElementById('bookSpread');
      const initials = computeBookTitleMonogram(BOOK_DATA.title);
      const authorSpotDisplay = BOOK_DATA.insideCoverAuthorSpot || BOOK_DATA.author || 'PressCraft Studio';
      const activeLogoUrl = syncBrandLogoSpots();
      const safeLogoAttr = activeLogoUrl ? activeLogoUrl.replace(/"/g, '&quot;') : '';
      const insideEmblemMarkup = activeLogoUrl
        ? \`<div class="inside-cover-logo-wrap"><img class="inside-cover-logo-img" src="\${safeLogoAttr}" alt="Brand Logo" /></div>\`
        : \`<div class="inside-cover-emblem">\${escapeHtml(initials)}</div>\`;

      let html = \`
        <div class="inside-cover-left">
          \${insideEmblemMarkup}
          <div class="inside-cover-title">\${escapeHtml(BOOK_DATA.title)}</div>
          <div class="inside-cover-author">\${escapeHtml(authorSpotDisplay)}</div>
          \${BOOK_DATA.showSeparateLicensePill && BOOK_DATA.licenseBadge ? \`<div class="inside-cover-license">📜 \${escapeHtml(BOOK_DATA.licenseBadge)}</div>\` : ''}
          <div class="inside-cover-hint">
            Use the <strong>Next / Prev</strong> buttons, click any page corner, or press your <strong>Left / Right Arrow Keys</strong> to turn pages like a physical book.
          </div>
        </div>
      \`;

      for (let i = 0; i < totalLeaves; i++) {
        const frontIdx = i * 2;
        const backIdx = i * 2 + 1;
        const frontPage = pages[frontIdx];
        const backPage = pages[backIdx];

        html += \`
          <div class="page-leaf" id="leaf-\${i}" data-leaf="\${i}">
            <div class="page-face page-front">
              \${renderPageFace(frontPage, frontIdx + 1, 'right')}
            </div>
            <div class="page-face page-back">
              \${backPage ? renderPageFace(backPage, backIdx + 1, 'left') : renderEndsheet()}
            </div>
          </div>
        \`;
      }

      spread.innerHTML = html;

      // Setup scrubber
      const scrubber = document.getElementById('leafScrubber');
      if (scrubber) {
        scrubber.max = String(totalLeaves);
        scrubber.value = String(currentLeaf);
      }

      buildTocAndScrollStage();
      hydrateInPageTocLinks();
      updateLeafStates();
      updateBookScale();
      bindImageZoom();
    }

    function renderPageFace(pageObj, pageNumber, side) {
      if (!pageObj) return '';
      if (pageObj.isCover) {
        return \`
          <div class="page-body cover-bleed" onclick="nextLeaf()" title="Click to open book" style="cursor:pointer;">
            \${pageObj.html}
          </div>
        \`;
      }

      const turnAction = side === 'right' ? 'nextLeaf()' : 'prevLeaf()';
      const turnLabel = side === 'right' ? 'Turn Page ▶' : '◀ Previous';
      const bodyClass = pageObj.isPlate ? 'page-body plate-page' : 'page-body';
      const watermarkHtml = BOOK_DATA.watermarkImage
        ? \`<img class="page-watermark-img" src="\${String(BOOK_DATA.watermarkImage).replace(/"/g, '&quot;')}" alt="" />\`
        : (BOOK_DATA.watermarkText ? \`<div class="page-watermark">\${escapeHtml(BOOK_DATA.watermarkText)}</div>\` : '');

      return \`
        \${watermarkHtml}
        <div class="page-running-head">
          <span>\${escapeHtml(side === 'left' ? BOOK_DATA.title : pageObj.title)}</span>
          <span>\${escapeHtml(side === 'left' ? BOOK_DATA.author : '')}</span>
        </div>
        <div class="\${bodyClass}">
          \${pageObj.html}
        </div>
        <div class="page-footer">
          \${side === 'left' ? \`<span class="page-corner-turn" onclick="\${turnAction}">\${turnLabel}</span><span>Page \${pageNumber}</span>\` : \`<span>Page \${pageNumber}</span><span class="page-corner-turn" onclick="\${turnAction}">\${turnLabel}</span>\`}
        </div>
      \`;
    }

    function renderEndsheet() {
      return \`
        <div class="page-running-head"><span>End of Book</span><span></span></div>
        <div class="page-body" style="display:flex;align-items:center;justify-content:center;text-align:center;color:var(--page-muted);">
          <div>
            <div style="font-size:2rem;margin-bottom:8px;">❦</div>
            <div style="font-family:'Cinzel',serif;font-weight:700;">Finis</div>
          </div>
        </div>
        <div class="page-footer"><span class="page-corner-turn" onclick="prevLeaf()">◀ Previous</span><span></span></div>
      \`;
    }

    // Keep only the leaves around the open spread (and, during a turn, around the previous spread) painted
    let leafWindowPrev = 0;
    let leafWindowTimer = null;
    function applyLeafWindow(prevIdx, curIdx) {
      const RADIUS = 2;
      const lo = Math.min(prevIdx, curIdx);
      const hi = Math.max(prevIdx, curIdx);
      const shortTurn = hi - lo <= 3;
      document.querySelectorAll('.page-leaf').forEach((leaf, idx) => {
        const near = Math.abs(idx - curIdx) <= RADIUS ||
          Math.abs(idx - prevIdx) <= RADIUS ||
          (shortTurn && idx >= lo && idx <= hi);
        leaf.classList.toggle('leaf-near', near);
        leaf.classList.toggle('leaf-far', !near);
      });
    }

    function updateLeafStates() {
      const leaves = document.querySelectorAll('.page-leaf');
      const total = leaves.length;
      applyLeafWindow(leafWindowPrev, currentLeaf);
      leafWindowPrev = currentLeaf;
      clearTimeout(leafWindowTimer);
      leafWindowTimer = setTimeout(() => applyLeafWindow(currentLeaf, currentLeaf), 780);

      leaves.forEach((leaf, idx) => {
        const wasFlipped = leaf.classList.contains('flipped');
        const shouldFlip = idx < currentLeaf;

        if (wasFlipped !== shouldFlip) {
          leaf.classList.add('flipping');
          setTimeout(() => leaf.classList.remove('flipping'), 720);
        }

        if (shouldFlip) {
          leaf.classList.add('flipped');
          leaf.style.zIndex = String(idx + 1);
        } else {
          leaf.classList.remove('flipped');
          leaf.style.zIndex = String(total - idx);
        }
      });

      // Update counter & buttons
      const counter = document.getElementById('pageCounter');
      const scrubber = document.getElementById('leafScrubber');
      const prevBtn = document.getElementById('prevBtn');
      const nextBtn = document.getElementById('nextBtn');

      if (scrubber) scrubber.value = String(currentLeaf);
      if (prevBtn) prevBtn.disabled = currentLeaf <= 0;
      if (nextBtn) nextBtn.disabled = currentLeaf >= totalLeaves;

      if (counter) {
        if (currentLeaf === 0) {
          counter.textContent = \`Cover (1 / \${pages.length})\`;
        } else {
          const leftPage = currentLeaf * 2;
          if (leftPage > pages.length) {
            counter.textContent = \`End of book (\${pages.length} pages)\`;
          } else {
            const rightPage = Math.min(leftPage + 1, pages.length);
            counter.textContent = leftPage === rightPage
              ? \`Page \${leftPage} of \${pages.length}\`
              : \`Pages \${leftPage}–\${rightPage} of \${pages.length}\`;
          }
        }
      }

      // Highlight active TOC item
      const visiblePageIdx = currentLeaf === 0 ? 0 : Math.min(currentLeaf * 2 - 1, pages.length - 1);
      const activeSecIdx = pages[visiblePageIdx]?.sectionIdx ?? -1;
      document.querySelectorAll('.toc-item').forEach(item => {
        item.classList.toggle('active', Number(item.dataset.secIdx) === activeSecIdx);
      });
    }

    function nextLeaf() {
      if (currentLeaf < totalLeaves) {
        currentLeaf++;
        updateLeafStates();
      }
    }

    function prevLeaf() {
      if (currentLeaf > 0) {
        currentLeaf--;
        updateLeafStates();
      }
    }

    function jumpToLeaf(leafIdx) {
      currentLeaf = Math.max(0, Math.min(totalLeaves, leafIdx));
      updateLeafStates();
    }

    function jumpToSection(secIdx) {
      if (viewMode === 'scroll') {
        const el = document.getElementById('scroll-sec-' + secIdx);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
        toggleToc(false);
        return;
      }

      if (secIdx === -1) {
        jumpToLeaf(0);
        toggleToc(false);
        return;
      }

      const pageIdx = pages.findIndex(p => p.sectionIdx === secIdx);
      if (pageIdx >= 0) {
        // Page 0 is on Leaf 0 (right); Page 1 is on Leaf 1 (left, when Leaf 0 is flipped), Page 2 is on Leaf 1 (right)
        const targetLeaf = Math.ceil(pageIdx / 2);
        jumpToLeaf(targetLeaf);
      }
      toggleToc(false);
    }

    function buildTocAndScrollStage() {
      const tocList = document.getElementById('tocList');
      const scrollStage = document.getElementById('scroll-stage');

      let tocHtml = \`
        <li class="toc-item active" data-sec-idx="-1" onclick="jumpToSection(-1)">
          <span>📕 Front Cover</span>
          <span class="toc-page-badge">p. 1</span>
        </li>
      \`;

      let scrollHtml = '';
      if (BOOK_DATA.coverImage) {
        scrollHtml += \`
          <div class="scroll-chapter-card" id="scroll-sec--1" style="text-align:center; padding:24px;">
            <img src="\${BOOK_DATA.coverImage}" alt="Cover" style="max-height:75vh; width:auto; margin:0 auto; border-radius:10px;" />
          </div>
        \`;
      }

      const anyIncludedInToc = BOOK_DATA.sections.some(s => s.includeInToc !== false);
      BOOK_DATA.sections.forEach((sec, sIdx) => {
        const firstPageIdx = pages.findIndex(p => p.sectionIdx === sIdx);
        const pageNum = firstPageIdx >= 0 ? firstPageIdx + 1 : '';
        const isTocSec = sec.subType === 'toc';
        const label = isTocSec
          ? ('📑 ' + sec.title)
          : ((sec.chapterNumber ? sec.chapterNumber + ': ' : '') + sec.title);

        if (!anyIncludedInToc || sec.includeInToc !== false || isTocSec) {
          tocHtml += \`
            <li class="toc-item" data-sec-idx="\${sIdx}" onclick="jumpToSection(\${sIdx})">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">\${escapeHtml(label)}</span>
              <span class="toc-page-badge">p. \${pageNum}</span>
            </li>
          \`;
        }

        const bannerHtml = sec.showHeader ? \`
          <div class="chapter-banner">
            \${sec.chapterNumber ? \`<span class="chapter-num-label">\${escapeHtml(sec.chapterNumber)}</span>\` : ''}
            <div class="chapter-main-heading" style="font-size:1.85rem;">\${escapeHtml(sec.title)}</div>
            \${sec.subtitle ? \`<div class="chapter-sub-heading">\${escapeHtml(sec.subtitle)}</div>\` : ''}
          </div>
        \` : '';

        const scrollWatermarkHtml = BOOK_DATA.watermarkImage
          ? \`<div class="page-watermark-tile" style="background-image:url(&quot;\${String(BOOK_DATA.watermarkImage).replace(/"/g, '&quot;')}&quot;)"></div>\`
          : (BOOK_DATA.watermarkText ? \`<div class="page-watermark">\${escapeHtml(BOOK_DATA.watermarkText)}</div>\` : '');

        scrollHtml += \`
          <article class="scroll-chapter-card page-body" id="scroll-sec-\${sIdx}" style="position:relative;overflow:hidden;">
            \${scrollWatermarkHtml}
            <div class="scroll-card-actions">
              <button class="print-sec-btn" onclick="printSection(\${sIdx})" title="Print only this section, checklist, or figure">
                🖨️ Print This Section / Checklist
              </button>
            </div>
            \${bannerHtml}
            \${sec.content}
          </article>
        \`;
      });

      if (tocList) tocList.innerHTML = tocHtml;
      if (scrollStage) scrollStage.innerHTML = scrollHtml;
    }

    function printSection(secIdx) {
      const targetCard = document.getElementById('scroll-sec-' + secIdx);
      if (!targetCard) return;

      document.querySelectorAll('.scroll-chapter-card').forEach(c => c.classList.remove('print-target-card'));
      targetCard.classList.add('print-target-card');
      document.body.classList.add('print-single-mode');

      const cleanup = () => {
        document.body.classList.remove('print-single-mode');
        targetCard.classList.remove('print-target-card');
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      setTimeout(() => {
        window.print();
        setTimeout(cleanup, 800);
      }, 60);
    }

    function printCurrentOrAll() {
      // If in 3D Book Flip mode and viewing a specific section, offer to print that section or the whole book
      if (viewMode === 'book' && currentLeaf > 0) {
        const visiblePageIdx = Math.min(currentLeaf * 2 - 1, pages.length - 1);
        const activeSecIdx = pages[visiblePageIdx]?.sectionIdx ?? -1;
        if (activeSecIdx >= 0) {
          printSection(activeSecIdx);
          return;
        }
      }
      // In Scroll View (or on cover), print all sections cleanly
      document.body.classList.remove('print-single-mode');
      window.print();
    }

    function updateBookScale() {
      const scene = document.getElementById('bookScene');
      if (!scene) return;
      const availW = window.innerWidth - 48;
      const availH = window.innerHeight - 140;
      const scaleW = availW / 1120;
      const scaleH = availH / 760;
      const scale = Math.max(0.45, Math.min(1.08, scaleW, scaleH));
      scene.style.setProperty('--book-scale', scale.toFixed(3));
    }

    function setViewMode(mode) {
      viewMode = mode;
      document.getElementById('flipbook-stage').style.display = mode === 'book' ? 'flex' : 'none';
      document.getElementById('bottomBar').style.display = mode === 'book' ? 'flex' : 'none';
      document.getElementById('scroll-stage').style.display = mode === 'scroll' ? 'block' : 'none';
      document.getElementById('modeBookBtn').classList.toggle('active', mode === 'book');
      document.getElementById('modeScrollBtn').classList.toggle('active', mode === 'scroll');
    }

    function setTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      try { localStorage.setItem('presscraft_reader_theme', theme); } catch (e) {}
    }

    function rebuildFlipbookPreservingSection() {
      const wasCover = currentLeaf === 0;
      const visiblePageIdx = wasCover ? 0 : Math.min(currentLeaf * 2 - 1, Math.max(0, pages.length - 1));
      const prevSecIdx = pages[visiblePageIdx]?.sectionIdx ?? -1;
      let oldOffsetInSec = 0;
      let oldSecCount = 0;
      if (!wasCover && prevSecIdx >= 0) {
        for (let i = 0; i < pages.length; i++) {
          if (pages[i].sectionIdx === prevSecIdx) {
            if (i < visiblePageIdx) oldOffsetInSec++;
            oldSecCount++;
          }
        }
      }
      const savedScrollY = viewMode === 'scroll' ? (window.scrollY || window.pageYOffset || 0) : 0;

      buildFlipbookDOM();

      if (wasCover) {
        jumpToLeaf(0);
      } else if (prevSecIdx >= 0) {
        let newSecFirstIdx = -1;
        let newSecCount = 0;
        for (let i = 0; i < pages.length; i++) {
          if (pages[i].sectionIdx === prevSecIdx) {
            if (newSecFirstIdx < 0) newSecFirstIdx = i;
            newSecCount++;
          }
        }
        if (newSecFirstIdx >= 0) {
          let targetOffset = 0;
          if (newSecCount === oldSecCount) {
            targetOffset = Math.min(oldOffsetInSec, Math.max(0, newSecCount - 1));
          } else if (oldSecCount > 1 && newSecCount > 1) {
            const ratio = oldOffsetInSec / (oldSecCount - 1);
            targetOffset = Math.min(newSecCount - 1, Math.round(ratio * (newSecCount - 1)));
          }
          jumpToLeaf(Math.ceil((newSecFirstIdx + targetOffset) / 2));
        }
      }

      if (viewMode === 'scroll' && savedScrollY > 0) {
        window.scrollTo(0, savedScrollY);
      }
    }

    function adjustFont(delta) {
      fontScale = Math.max(0.75, Math.min(1.35, fontScale + delta));
      document.documentElement.style.setProperty('--font-Scale', fontScale.toFixed(2));
      rebuildFlipbookPreservingSection();
    }

    function toggleToc(force) {
      const drawer = document.getElementById('tocDrawer');
      if (!drawer) return;
      const next = typeof force === 'boolean' ? force : !drawer.classList.contains('open');
      drawer.classList.toggle('open', next);
    }

    function bindImageZoom() {
      document.querySelectorAll('.page-body img').forEach(img => {
        if (img.closest('.cover-bleed') || img.closest('#scroll-sec--1')) return;
        img.addEventListener('click', (e) => {
          e.stopPropagation();
          const lb = document.getElementById('lightbox-overlay');
          const lbImg = document.getElementById('lightbox-img');
          if (lb && lbImg) {
            lbImg.src = img.src;
            lb.classList.add('active');
          }
        });
      });
    }

    document.getElementById('tocToggleBtn')?.addEventListener('click', () => toggleToc());

    window.addEventListener('resize', () => {
      updateBookScale();
      if (window.innerWidth < 700 && viewMode === 'book') {
        setViewMode('scroll');
      }
    });

    window.addEventListener('keydown', (e) => {
      if (viewMode !== 'book') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        nextLeaf();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        prevLeaf();
      } else if (e.key === 'Escape') {
        toggleToc(false);
        document.getElementById('lightbox-overlay')?.classList.remove('active');
      }
    });

    // ====================================================================
    // Dynamic Brand Color & PLR White-Label Rebrand Switcher
    // ====================================================================
    function computeRuntimePalette(hexStr) {
      const clean = /^#[0-9a-f]{6}$/i.test(String(hexStr || '').trim()) ? hexStr.trim().toLowerCase() : '#f59e0b';
      const r = parseInt(clean.slice(1, 3), 16);
      const g = parseInt(clean.slice(3, 5), 16);
      const b = parseInt(clean.slice(5, 7), 16);
      const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
      const darkHex = '#' + toHex(r * 0.74) + toHex(g * 0.74) + toHex(b * 0.74);
      const deeperHex = '#' + toHex(r * 0.62) + toHex(g * 0.62) + toHex(b * 0.62);
      const lightHex = '#' + toHex(r + (255 - r) * 0.34) + toHex(g + (255 - g) * 0.34) + toHex(b + (255 - b) * 0.34);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const contrast = lum > 0.58 ? '#080a0f' : '#ffffff';
      return { hex: clean, rgb: r + ', ' + g + ', ' + b, darkHex, deeperHex, lightHex, contrast };
    }

    function applyRuntimeBrandColor(hexStr, rebuild = true) {
      const pal = computeRuntimePalette(hexStr);
      BOOK_DATA.brandAccentColor = pal.hex;
      const root = document.documentElement;
      root.style.setProperty('--brand-hex', pal.hex);
      root.style.setProperty('--brand-rgb', pal.rgb);
      root.style.setProperty('--brand-dark', pal.darkHex);
      root.style.setProperty('--brand-deeper', pal.deeperHex);
      root.style.setProperty('--brand-light', pal.lightHex);
      root.style.setProperty('--brand-contrast', pal.contrast);

      const picker = document.getElementById('plrCustomHexInput');
      if (picker) picker.value = pal.hex;
      document.querySelectorAll('#plrModalSwatches .plr-swatch').forEach(sw => {
        sw.classList.toggle('active', String(sw.getAttribute('data-hex') || '').toLowerCase() === pal.hex);
      });

      if (rebuild) rebuildFlipbookPreservingSection();
    }

    function syncTitlePageBrandInSections(sectionsArr, customBrand) {
      if (!Array.isArray(sectionsArr)) return;
      const authRe = new RegExp('<(div|p)\\\\b([^>]*class="[^"]*book-main-author[^"]*"[^>]*)>[\\\\s\\\\S]*?<\\\\/\\\\1>', 'i');
      const pubRe = new RegExp('<(div|p)\\\\b([^>]*class="[^"]*book-main-publisher[^"]*"[^>]*)>[\\\\s\\\\S]*?<\\\\/\\\\1>', 'i');
      sectionsArr.forEach((sec, idx) => {
        if (!sec || sec.subType !== 'title_page') return;
        const baseHtml = Object.prototype.hasOwnProperty.call(INITIAL_BRAND_STATE.titlePageSectionMap, idx)
          ? INITIAL_BRAND_STATE.titlePageSectionMap[idx]
          : (sec.content || '');
        if (!customBrand) {
          sec.content = baseHtml;
          return;
        }
        let nextHtml = baseHtml.replace(authRe, (_, tag, attrs) => '<' + tag + attrs + '>' + escapeHtml(customBrand) + '</' + tag + '>');
        nextHtml = nextHtml.replace(pubRe, (_, tag, attrs) => '<' + tag + attrs + '>' + escapeHtml(customBrand) + '</' + tag + '>');
        sec.content = nextHtml;
      });
    }

    function clearPlrWatermark() {
      if (!BOOK_DATA.allowPlrRebrand) return;
      BOOK_DATA.watermarkImage = '';
      BOOK_DATA.watermarkText = '';
      const wmBtn = document.getElementById('plrClearWatermarkBtn');
      if (wmBtn) wmBtn.style.display = 'none';
      rebuildFlipbookPreservingSection();
    }

    function togglePlrModal(open) {
      if (!BOOK_DATA.allowPlrRebrand) return;
      const modal = document.getElementById('plr-rebrand-modal');
      if (!modal) return;
      if (open) {
        const brandIn = document.getElementById('plrAuthorBrandInput');
        if (brandIn && !brandIn.value) {
          brandIn.value = (BOOK_DATA.author && !/private label|resell|personal use/i.test(BOOK_DATA.author)) ? BOOK_DATA.author : '';
        }
        const lockCheck = document.getElementById('plrLockCustomerCopyCheck');
        if (lockCheck) {
          lockCheck.checked = !BOOK_DATA.plrPassAllowed;
        }
        const wmBtn = document.getElementById('plrClearWatermarkBtn');
        if (wmBtn) {
          wmBtn.style.display = (BOOK_DATA.watermarkImage || BOOK_DATA.watermarkText) ? 'inline-flex' : 'none';
        }
      }
      modal.classList.toggle('active', !!open);
    }

    function setPlrLogoMonogram() {
      BOOK_DATA.brandLogoMode = 'monogram';
      BOOK_DATA.brandLogo = '';
      BOOK_DATA.isBuiltInFmLogo = false;
      rebuildFlipbookPreservingSection();
    }

    document.querySelectorAll('#plrModalSwatches .plr-swatch').forEach(sw => {
      sw.addEventListener('click', () => {
        const hex = sw.getAttribute('data-hex');
        if (hex) applyRuntimeBrandColor(hex, true);
      });
    });

    document.getElementById('plrCustomHexInput')?.addEventListener('input', (e) => {
      applyRuntimeBrandColor(e.target.value, true);
    });

    document.getElementById('plrLogoUploadInput')?.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        BOOK_DATA.brandLogo = ev.target.result;
        BOOK_DATA.brandLogoMode = 'custom';
        BOOK_DATA.isBuiltInFmLogo = false;
        rebuildFlipbookPreservingSection();
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    });

    document.getElementById('plrAuthorBrandInput')?.addEventListener('input', (e) => {
      const val = e.target.value.trim();
      if (val) {
        BOOK_DATA.author = val;
        BOOK_DATA.publisher = val;
        BOOK_DATA.insideCoverAuthorSpot = val;
        BOOK_DATA.showSeparateLicensePill = false;
        syncTitlePageBrandInSections(BOOK_DATA.sections, val);
      } else {
        BOOK_DATA.author = INITIAL_BRAND_STATE.author;
        BOOK_DATA.publisher = INITIAL_BRAND_STATE.publisher;
        BOOK_DATA.insideCoverAuthorSpot = INITIAL_BRAND_STATE.insideCoverAuthorSpot;
        BOOK_DATA.showSeparateLicensePill = INITIAL_BRAND_STATE.showSeparateLicensePill;
        syncTitlePageBrandInSections(BOOK_DATA.sections, '');
      }
      rebuildFlipbookPreservingSection();
    });

    function buildPersonalUseCustomerCertHtml(titleStr, brandName) {
      const safeTitle = escapeHtml(titleStr || 'Digital Edition');
      const safeBrand = escapeHtml(brandName || 'Official Publisher');
      return \`<div class="license-certificate-page">
  <div class="lic-cert-header">
    <div class="lic-kicker">OFFICIAL LICENSE CERTIFICATE · \${safeBrand.toUpperCase()}</div>
    <h1 class="lic-main-title">Personal Use Only License</h1>
    <div class="lic-badge-pill">PERSONAL USE LICENSE</div>
    <p class="lic-product-line">Edition: <strong>\${safeTitle}</strong> · \${safeBrand}</p>
    <p class="lic-summary-text">Granted for the individual purchaser’s private reading, study, and personal implementation only.</p>
  </div>
  <h3 class="lic-subhead">Granted Permissions &amp; License Reference Matrix</h3>
  <table class="license-rights-table">
    <thead>
      <tr><th>License Type</th><th>Edit Content / Colors</th><th>Rebrand / Own Name</th><th>Resell to Others</th><th>Pass Resell Rights</th></tr>
    </thead>
    <tbody>
      <tr class="lic-active-row"><td><strong>✓ Personal Use</strong> <span class="lic-this-tag">(THIS EDITION)</span></td><td class="lic-no">No</td><td class="lic-no">No</td><td class="lic-no">No</td><td class="lic-no">No</td></tr>
      <tr><td><strong>Resell Rights (RR)</strong></td><td class="lic-cond">Usually No</td><td class="lic-no">No</td><td class="lic-yes">Yes</td><td class="lic-no">No</td></tr>
      <tr><td><strong>Master Resell Rights (MRR)</strong></td><td class="lic-cond">Usually No</td><td class="lic-no">No</td><td class="lic-yes">Yes</td><td class="lic-yes">Yes</td></tr>
      <tr><td><strong>Private Label Rights (PLR)</strong></td><td class="lic-yes">Yes</td><td class="lic-yes">Yes</td><td class="lic-yes">Yes</td><td class="lic-cond">Only if explicitly allowed</td></tr>
    </tbody>
  </table>
  <div class="lic-rules-box">
    <h3 class="lic-subhead">Your License Terms at a Glance</h3>
    <ul class="lic-terms-list">
      <li><strong>YES:</strong> Read on any personal device and print checklists/worksheets for your own personal use.</li>
      <li><strong>NO:</strong> Share, upload, distribute, rebrand, or resell this publication to others.</li>
    </ul>
  </div>
  <p class="lic-footer-stamp">Verified Digital Edition · \${safeBrand}</p>
</div>\`;
    }

    function downloadRebrandedPlrCopy() {
      if (!BOOK_DATA.allowPlrRebrand) return;
      const exportData = JSON.parse(JSON.stringify(BOOK_DATA));
      const customBrand = (document.getElementById('plrAuthorBrandInput')?.value || '').trim();
      const lockCustomer = !!(document.getElementById('plrLockCustomerCopyCheck')?.checked);

      // Clean commercial/customer PLR exports never retain preview watermarks
      exportData.watermarkImage = '';
      exportData.watermarkText = '';

      if (customBrand) {
        exportData.author = customBrand;
        exportData.publisher = customBrand;
        exportData.insideCoverAuthorSpot = customBrand;
        exportData.showSeparateLicensePill = false;
        syncTitlePageBrandInSections(exportData.sections, customBrand);
      }

      if (lockCustomer) {
        exportData.allowPlrRebrand = false;
        exportData.licenseType = 'personal';
        exportData.licenseBadge = 'PERSONAL USE LICENSE';
        exportData.licenseShortLabel = 'Personal Use';
        if (!customBrand) {
          exportData.insideCoverAuthorSpot = '📜 PERSONAL USE LICENSE';
          exportData.author = 'Personal Use';
        }
        exportData.sections = (exportData.sections || []).map(sec => {
          if (sec.subType === 'license') {
            return Object.assign({}, sec, {
              title: 'License: Personal Use',
              content: buildPersonalUseCustomerCertHtml(exportData.title, customBrand || exportData.publisher)
            });
          }
          return sec;
        });
      }

      const pal = computeRuntimePalette(exportData.brandAccentColor);
      const activeTheme = document.documentElement.getAttribute('data-theme') || 'dark';
      const closeScriptRe = new RegExp('<' + '/script>', 'gi');
      const safeJson = JSON.stringify(exportData).replace(closeScriptRe, '<\\\\/script>');
      const jsonTagRe = new RegExp('<' + 'script id="flipbook-data-json" type="application/json">[\\\\s\\\\S]*?<' + '/script>', 'i');
      const jsonTagReplacement = '<' + 'script id="flipbook-data-json" type="application/json">' + safeJson + '<' + '/script>';
      const serverOverlayRe = new RegExp('<aside[^>]*data-fm-server-' + 'overlay="1"[\\\\s\\\\S]*?<' + '/aside>', 'gi');
      const telemetryScriptRe = new RegExp('<' + 'script[^>]*src="/assets/' + 'telemetry\\\\.js"[^>]*>[\\\\s\\\\S]*?<' + '/script>', 'gi');

      let outHtml = INITIAL_CLEAN_TEMPLATE
        .replace(jsonTagRe, () => jsonTagReplacement)
        .replace(serverOverlayRe, '')
        .replace(telemetryScriptRe, '')
        .replace(/<html([^>]*?)data-theme="[^"]*"/i, '<html$1data-theme="' + activeTheme + '"')
        .replace(/--brand-hex:\\s*#[0-9a-f]{6};/i, '--brand-hex: ' + pal.hex + ';')
        .replace(/--brand-rgb:\\s*[^;]+;/i, '--brand-rgb: ' + pal.rgb + ';')
        .replace(/--brand-dark:\\s*#[0-9a-f]{6};/i, '--brand-dark: ' + pal.darkHex + ';')
        .replace(/--brand-deeper:\\s*#[0-9a-f]{6};/i, '--brand-deeper: ' + pal.deeperHex + ';')
        .replace(/--brand-light:\\s*#[0-9a-f]{6};/i, '--brand-light: ' + pal.lightHex + ';')
        .replace(/--brand-contrast:\\s*#[0-9a-f]{6};/i, '--brand-contrast: ' + pal.contrast + ';');

      const slug = String(exportData.title || 'rebranded_flipbook').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 48) || 'rebranded_flipbook';
      const blob = new Blob([outHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = slug + (lockCustomer ? '_customer_edition.html' : '_plr_rebranded.html');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      togglePlrModal(false);
    }

    // Resolve any in-book Table of Contents link to its exact section & 3D page (including sub-items!)
    function normalizeReaderMatchText(str) {
      return String(str || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;|&#160;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\\s+/g, ' ')
        .trim();
    }

    function resolveTocLinkTarget(linkEl) {
      if (!linkEl || !Array.isArray(BOOK_DATA.sections)) return null;
      const rawSecId = linkEl.getAttribute('data-toc-sec-id') || (linkEl.getAttribute('href') || '').replace(/^#/, '');
      const findQuery = linkEl.getAttribute('data-toc-find') || '';

      let secIdx = rawSecId ? BOOK_DATA.sections.findIndex(s => s.id === rawSecId) : -1;

      if (secIdx < 0) {
        const titleNode = linkEl.querySelector('.toc-row-title');
        const kickerNode = linkEl.querySelector('.toc-row-kicker');
        const rowTitle = normalizeReaderMatchText(titleNode ? titleNode.textContent : linkEl.textContent);
        const rowCombo = normalizeReaderMatchText(
          (kickerNode ? kickerNode.textContent + ' ' : '') + (titleNode ? titleNode.textContent : '')
        );
        if (rowTitle) {
          secIdx = BOOK_DATA.sections.findIndex(s => {
            if (s.subType === 'toc' || s.subType === 'title_page') return false;
            const sNorm = normalizeReaderMatchText(s.title);
            const sCombo = normalizeReaderMatchText((s.chapterNumber ? s.chapterNumber + ' ' : '') + s.title);
            return sNorm === rowTitle || sCombo === rowCombo || (rowTitle.length >= 6 && sNorm.indexOf(rowTitle) !== -1);
          });
        }
      }

      if (secIdx < 0) return null;

      let pageIdx = pages.findIndex(p => p.sectionIdx === secIdx);

      // If link targets a specific worksheet, study plate, or subheading inside the section, find its exact 3D page!
      if (findQuery && pageIdx >= 0) {
        const qNorm = normalizeReaderMatchText(findQuery);
        const sepParts = findQuery.split(/[:—–-]/);
        const afterSepNorm = sepParts.length > 1 ? normalizeReaderMatchText(sepParts.slice(1).join(' ')) : '';
        for (let pIdx = pageIdx; pIdx < pages.length; pIdx++) {
          const p = pages[pIdx];
          if (p.sectionIdx !== secIdx) break;
          const pagePlain = normalizeReaderMatchText(p.html || '');
          if (
            (qNorm.length >= 5 && pagePlain.indexOf(qNorm) !== -1) ||
            (afterSepNorm.length >= 6 && pagePlain.indexOf(afterSepNorm) !== -1)
          ) {
            pageIdx = pIdx;
            break;
          }
        }
      }

      return { secIdx, pageIdx, findQuery };
    }

    function hydrateInPageTocLinks() {
      const links = document.querySelectorAll('a.toc-page-link, a[data-toc-sec-id]');
      links.forEach(link => {
        const resolved = resolveTocLinkTarget(link);
        if (!resolved || resolved.secIdx < 0) return;
        link.setAttribute('data-resolved-sec-idx', String(resolved.secIdx));
        if (resolved.pageIdx >= 0) {
          link.setAttribute('data-resolved-page-idx', String(resolved.pageIdx));
          const badge = link.querySelector('.toc-row-page');
          if (badge) {
            badge.textContent = 'p. ' + (resolved.pageIdx + 1) + ' →';
          }
        }
      });
    }

    document.addEventListener('click', function(ev) {
      const link = ev.target && ev.target.closest ? ev.target.closest('a.toc-page-link, a[data-toc-sec-id]') : null;
      if (!link) return;
      ev.preventDefault();
      ev.stopPropagation();

      const resolved = resolveTocLinkTarget(link);
      if (!resolved || resolved.secIdx < 0) return;

      if (viewMode === 'scroll') {
        const card = document.getElementById('scroll-sec-' + resolved.secIdx);
        if (card) {
          if (resolved.findQuery) {
            const qNorm = normalizeReaderMatchText(resolved.findQuery);
            const sepParts = resolved.findQuery.split(/[:—–-]/);
            const afterSep = sepParts.length > 1 ? normalizeReaderMatchText(sepParts.slice(1).join(' ')) : '';
            const blocks = card.querySelectorAll('h1, h2, h3, h4, .callout, p, li, figcaption, tr');
            for (let i = 0; i < blocks.length; i++) {
              const txt = normalizeReaderMatchText(blocks[i].textContent || '');
              if (txt && ((qNorm.length >= 5 && txt.indexOf(qNorm) !== -1) || (afterSep.length >= 6 && txt.indexOf(afterSep) !== -1))) {
                blocks[i].scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
              }
            }
          }
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }

      if (resolved.pageIdx >= 0) {
        jumpToLeaf(Math.ceil(resolved.pageIdx / 2));
      } else {
        jumpToSection(resolved.secIdx);
      }
    });

    // Init
    try {
      const savedTheme = localStorage.getItem('presscraft_reader_theme');
      if (savedTheme) setTheme(savedTheme);
    } catch (e) {}

    applyRuntimeBrandColor(BOOK_DATA.brandAccentColor || '#f9e48f', false);
    buildFlipbookDOM();
    if (window.innerWidth < 700) setViewMode('scroll');

    // Re-paginate once embedded images & Google Fonts finish loading so every page height is pixel-exact
    window.addEventListener('load', () => {
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => rebuildFlipbookPreservingSection()).catch(() => {});
      } else {
        rebuildFlipbookPreservingSection();
      }
    });
  <\/script>
</body>
</html>`;
  },

  downloadHtmlBook(htmlContent, filename = 'book_3d_flipbook.html') {
    const html = typeof htmlContent === 'object' && htmlContent !== null
      ? this.generateHtmlBook(htmlContent)
      : String(htmlContent || '');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  },

  _dataUrlToAssetBytes(dataUrl) {
    const cleanUrl = this.stripDataUrlMetadata(dataUrl);
    const commaIdx = cleanUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = cleanUrl.slice(0, commaIdx);
    const mimeMatch = header.match(/^data:(image\/[a-z0-9.+-]+);base64$/i);
    if (!mimeMatch) return null;
    const mime = mimeMatch[1].toLowerCase();
    let ext = 'jpg';
    if (mime.includes('png')) ext = 'png';
    else if (mime.includes('webp')) ext = 'webp';
    else if (mime.includes('gif')) ext = 'gif';
    else if (mime.includes('svg')) ext = 'svg';
    const bin = atob(cleanUrl.slice(commaIdx + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, ext, mime };
  },

  async generateHostedFlipbookZip(book) {
    if (typeof JSZip === 'undefined') {
      throw new Error('JSZip library is not loaded.');
    }
    const zip = new JSZip();
    const assetMap = new Map();
    let plateCounter = 1;

    const registerDataUrl = (dataUrl, preferredBase) => {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return dataUrl;
      if (assetMap.has(dataUrl)) return assetMap.get(dataUrl);
      const parsed = this._dataUrlToAssetBytes(dataUrl);
      if (!parsed) return dataUrl;
      const fileName = preferredBase
        ? `images/${preferredBase}.${parsed.ext}`
        : `images/plate_${String(plateCounter++).padStart(2, '0')}.${parsed.ext}`;
      zip.file(fileName, parsed.bytes);
      assetMap.set(dataUrl, fileName);
      return fileName;
    };

    const linkedCover = book.coverImage && book.coverImage.startsWith('data:image/')
      ? registerDataUrl(book.coverImage, 'cover')
      : (book.coverImage || '');

    let effectiveLogo = '';
    if (typeof PressCraftState !== 'undefined' && typeof PressCraftState.resolveBookBrandLogo === 'function') {
      effectiveLogo = PressCraftState.resolveBookBrandLogo(book);
    } else if (book.brandLogo) {
      effectiveLogo = book.brandLogo;
    }
    const linkedBrandLogo = (effectiveLogo && effectiveLogo.startsWith('data:image/') && !effectiveLogo.startsWith('data:image/svg+xml'))
      ? registerDataUrl(effectiveLogo, 'brand_logo')
      : effectiveLogo;

    const linkedWatermark = (book.watermarkEnabled && book.watermarkImage && book.watermarkImage.startsWith('data:image/'))
      ? registerDataUrl(book.watermarkImage, 'watermark')
      : (book.watermarkEnabled ? (book.watermarkImage || '') : '');

    const linkedSections = (book.sections || []).map((sec) => {
      const rawContent = sec.content || '';
      const rewrittenContent = rawContent.indexOf('data:image/') === -1
        ? rawContent
        : rawContent.replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, (match) => registerDataUrl(match, null));
      return { ...sec, content: rewrittenContent };
    });

    const indexHtml = this.generateHtmlBook(book, {
      stripMetadata: false,
      overrideCoverImage: linkedCover,
      overrideBrandLogo: linkedBrandLogo,
      overrideWatermarkImage: linkedWatermark,
      overrideSections: linkedSections
    });

    zip.file('index.html', indexHtml);
    zip.file(
      'README_HOSTING.txt',
      [
        `${book.title || 'Interactive 3D Flipbook'} — PressCraft Publishing Studio Web Package`,
        '================================================================================',
        '',
        'What is inside:',
        '  - index.html      (ultra-lightweight 3D Flipbook reader)',
        '  - images/         (cover & chapter visual plates stored externally, C2PA metadata stripped)',
        '',
        'Deploying to the web:',
        '  1. Unzip this folder and drag-and-drop it onto Vercel, Netlify, Cloudflare Pages,',
        '     GitHub Pages, or upload it to any subfolder on your own web host.',
        '  2. Share your live book URL directly with readers, buyers, or subscribers.'
      ].join('\r\n')
    );

    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  },

  async downloadHostedFlipbookZip(book, filename = 'book_3d_flipbook_hosted.zip') {
    const blob = await this.generateHostedFlipbookZip(book);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },

  escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
};

window.PressCraftHtmlBookGenerator = PressCraftHtmlBookGenerator;

