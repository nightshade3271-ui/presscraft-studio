/**
 * PressCraft EPUB Studio - KDP & EPUB 3.0 Standard Generator Engine
 * Creates pristine, 100% EPUBCheck & Amazon KDP compliant EPUB archives client-side using JSZip.
 */

const PressCraftEpubGenerator = {
  // Pre-flight validation checks
  validateProject(book) {
    const issues = [];
    if (!book.title || !book.title.trim()) {
      issues.push({ level: 'error', code: 'TITLE_REQUIRED', text: 'Book title is missing.' });
    }
    if ((!book.author || !book.author.trim()) && (!book.licenseType || book.licenseType === 'none')) {
      issues.push({ level: 'warning', code: 'AUTHOR_MISSING', text: 'Author name is empty.' });
    }
    if (!book.coverImage) {
      issues.push({ level: 'warning', code: 'COVER_MISSING', text: 'No cover image attached. Amazon KDP requires a catalog cover.' });
    }
    if (!book.sections || book.sections.length === 0) {
      issues.push({ level: 'error', code: 'NO_CHAPTERS', text: 'Book has no chapters or sections.' });
    }

    const tocSections = (book.sections || []).filter(s => s.includeInToc);
    if (tocSections.length === 0) {
      issues.push({ level: 'warning', code: 'EMPTY_TOC', text: 'No sections are marked to appear in the Table of Contents.' });
    }

    return {
      isValid: issues.filter(i => i.level === 'error').length === 0,
      issues
    };
  },

  // Main EPUB 3.0 Generation Method
  async generateEpub(book, options = {}) {
    if (typeof JSZip === 'undefined') {
      throw new Error('JSZip library is not loaded. Cannot build EPUB.');
    }

    const zip = new JSZip();
    const bookId = book.id || 'urn:uuid:' + Math.random().toString(36).substring(2);
    const modifiedDate = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const lang = book.language || 'en';

    // 1. mimetype (MUST be first, uncompressed "STORE")
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

    // 2. META-INF/container.xml
    const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;
    zip.file('META-INF/container.xml', containerXml);

    // 3. OEBPS/styles/stylesheet.css
    let stylesheetContent = '';
    try {
      const resp = await fetch('css/epub-book.css');
      stylesheetContent = await resp.text();
    } catch (e) {
      console.warn('Could not fetch external css, using fallback stylesheet:', e);
      stylesheetContent = `
        @page { margin: 5pt; }
        body { font-family: "Bookerly", Georgia, serif; line-height: 1.6; margin: 0; padding: 1rem; color: #1a1a1a; }
        .chapter-header { text-align: center; margin: 2rem 0; }
        .chapter-title { font-size: 1.8rem; margin: 0.5rem 0; }
        .drop-cap { float: left; font-size: 3.5em; line-height: 0.8; margin-right: 0.12em; font-weight: bold; }
        .scene-break { text-align: center; margin: 2rem 0; font-size: 1.25rem; }
      `;
    }
    zip.file('OEBPS/styles/stylesheet.css', stylesheetContent);

    // 4. Cover Handling & Cover Image
    let coverExtension = 'jpg';
    let coverMediaType = 'image/jpeg';
    let coverData = null;

    if (book.coverImage) {
      if (book.coverImage.startsWith('data:')) {
        const parts = book.coverImage.split(',');
        const mimeMatch = parts[0].match(/:(.*?);/);
        if (mimeMatch) {
          coverMediaType = mimeMatch[1];
          coverExtension = coverMediaType.includes('png') ? 'png' : 'jpg';
        }
        coverData = this.base64ToUint8Array(parts[1]);
      } else {
        // Relative path fetch
        try {
          const coverResp = await fetch(book.coverImage);
          coverData = await coverResp.arrayBuffer();
        } catch (e) {
          console.warn('Could not fetch relative cover image:', e);
        }
      }
    }

    if (coverData) {
      zip.file(`OEBPS/images/cover.${coverExtension}`, coverData);
    }

    // 5. OEBPS/text/cover.xhtml (Responsive SVG wrapper preserving exact cover aspect ratio)
    const cW = book.coverWidth || 1600;
    const cH = book.coverHeight || 2400;
    const coverXhtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}">
<head>
  <title>Cover</title>
  <link rel="stylesheet" type="text/css" href="../styles/stylesheet.css"/>
  <style type="text/css">
    @page { padding: 0; margin: 0; }
    body { margin: 0; padding: 0; text-align: center; background-color: #0b0f17; }
    .cover-svg { width: 100%; height: 100vh; max-width: 100%; max-height: 100vh; }
  </style>
</head>
<body>
  <div class="cover-wrapper" epub:type="cover">
    <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" class="cover-svg" viewBox="0 0 ${cW} ${cH}" preserveAspectRatio="xMidYMid meet">
      <image width="${cW}" height="${cH}" xlink:href="../images/cover.${coverExtension}"/>
    </svg>
  </div>
</body>
</html>`;
    if (coverData) {
      zip.file('OEBPS/text/cover.xhtml', coverXhtml);
    }

    // 6. Section XHTML Files
    const manifestItems = [];
    const spineItems = [];
    const tocItems = [];

    // Add Cover to manifest & spine
    if (coverData) {
      manifestItems.push(`<item id="cover-image" href="images/cover.${coverExtension}" media-type="${coverMediaType}" properties="cover-image"/>`);
      manifestItems.push(`<item id="cover-page" href="text/cover.xhtml" media-type="application/xhtml+xml" properties="svg"/>`);
      spineItems.push(`<itemref idref="cover-page" linear="yes"/>`);
    }

    manifestItems.push(`<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`);
    manifestItems.push(`<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`);
    manifestItems.push(`<item id="stylesheet" href="styles/stylesheet.css" media-type="text/css"/>`);

    // Process each section (async loop so inline data: and local images are extracted into OEBPS/images/)
    const embeddedImageMap = new Map();
    let embeddedImgCounter = 0;
    let firstBodymatterHref = '';

    // Ensure active Digital Product License page is included in EPUB if selected, and omit Copyright page
    const hasActiveLicense = !!(book.licenseType && book.licenseType !== 'none');
    const activeLicenseSpec = hasActiveLicense && typeof PressCraftState !== 'undefined' && typeof PressCraftState.getLicenseSpec === 'function'
      ? PressCraftState.getLicenseSpec(book.licenseType)
      : null;
    const rawAuthorStr = String(book.author || '').trim();
    const resolvedCreator = (rawAuthorStr && !/^author$/i.test(rawAuthorStr))
      ? rawAuthorStr
      : (activeLicenseSpec && activeLicenseSpec.code !== 'none' ? activeLicenseSpec.shortLabel : (book.publisher || 'PressCraft Studio'));

    const epubSections = (Array.isArray(book.sections) ? book.sections : []).filter(s => {
      if (!s) return false;
      if (hasActiveLicense && (s.subType === 'copyright' || /^copyright(\s+page)?$/i.test(String(s.title || '').trim()))) {
        return false;
      }
      return true;
    });
    if (hasActiveLicense && !epubSections.some(s => s.subType === 'license') && typeof PressCraftState !== 'undefined' && typeof PressCraftState.buildLicensePageHtml === 'function') {
      const spec = activeLicenseSpec;
      let insertAt = 0;
      while (insertAt < epubSections.length && epubSections[insertAt].subType === 'title_page') {
        insertAt++;
      }
      epubSections.splice(insertAt, 0, {
        id: 'sec_auto_license',
        title: `License: ${spec.shortLabel}`,
        subtitle: '',
        type: 'frontmatter',
        subType: 'license',
        showHeader: false,
        hasDropCap: false,
        includeInToc: true,
        content: PressCraftState.buildLicensePageHtml(book, book.licenseType)
      });
    }

    const hrefBySecId = new Map();
    epubSections.forEach((s, idx) => {
      if (s && s.id) {
        hrefBySecId.set(s.id, `ch_${idx + 1}.xhtml`);
      }
    });

    for (let idx = 0; idx < epubSections.length; idx++) {
      const sec = epubSections[idx];
      const fileId = `sec_${idx + 1}`;
      const fileName = `ch_${idx + 1}.xhtml`;
      const isTocSec = sec.subType === 'toc' ||
        (typeof PressCraftState !== 'undefined' && typeof PressCraftState.isTocSection === 'function' && PressCraftState.isTocSection(sec));
      spineItems.push(`<itemref idref="${fileId}"/>`);

      if (!firstBodymatterHref && !isTocSec && (sec.type === 'chapter' || ['prologue', 'introduction'].includes(sec.subType))) {
        firstBodymatterHref = `text/${fileName}`;
      }

      const numWords = '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|[0-9ivxlcdm]+)';
      const titleAlreadyNumbered = new RegExp(`^(?:chapter|chap\\.?|ch\\.?|part)\\s*(${numWords}|[:\\-–—.]|$)`, 'i').test((sec.title || '').trim());

      if (sec.includeInToc && !isTocSec) {
        const tocTitle = (sec.chapterNumber && !titleAlreadyNumbered) ? `${sec.chapterNumber}: ${sec.title}` : sec.title;
        tocItems.push({
          title: tocTitle,
          href: `text/${fileName}`,
          id: fileId
        });
      }

      // Format Chapter Body XHTML
      let contentBody = sec.content || '<p></p>';

      if (isTocSec && typeof PressCraftState !== 'undefined') {
        if (/data-auto-toc="true"/i.test(contentBody) || !/class="[^"]*book-toc-page/i.test(contentBody)) {
          if (/data-auto-toc="true"/i.test(contentBody) || !contentBody.trim()) {
            contentBody = PressCraftState.buildTocPageHtml({ ...book, sections: epubSections }, { forEpub: true, hrefBySecId });
          } else {
            contentBody = PressCraftState.formatAndLinkImportedToc({ ...sec }, epubSections, { forEpub: true, hrefBySecId, bookTitle: book.title });
          }
        } else {
          // Rewrite in-book TOC links to sibling ch_X.xhtml files & strip non-EPUB data-* attributes
          contentBody = contentBody.replace(/<a\b([^>]*?)>/gi, (fullA, attrs) => {
            const idMatch = attrs.match(/\bdata-toc-sec-id="([^"]*)"/i) || attrs.match(/\bhref="#([^"]*)"/i);
            const targetId = idMatch ? idMatch[1].trim() : '';
            const mappedHref = (targetId && hrefBySecId.get(targetId)) || '#';
            let cleanAttrs = attrs
              .replace(/\s*\bdata-(?:toc-sec-id|toc-find|auto-toc)="[^"]*"/gi, '')
              .replace(/\bhref="[^"]*"/i, `href="${mappedHref}"`);
            if (!/\bhref=/i.test(cleanAttrs)) {
              cleanAttrs += ` href="${mappedHref}"`;
            }
            return `<a${cleanAttrs}>`;
          });
          contentBody = contentBody.replace(/\s*\bdata-(?:auto-toc|toc-sec-id|toc-find)="[^"]*"/gi, '');
        }
      }

      // Strip editor-only active selection highlight class
      contentBody = contentBody
        .replace(/\bselected-figure\b/g, '')
        .replace(/class="\s+/g, 'class="')
        .replace(/\s+"/g, '"');

      // Strip toxic inline colors and backgrounds (from Word/Docs pastes) that break e-reader dark/light modes
      contentBody = this.sanitizeManuscriptHtml(contentBody);

      // Extract embedded data:image/* and relative local images into OEBPS/images/ & OPF <manifest>
      let sectionHasSvg = false;
      const imgExtractResult = await this.extractSectionImages(contentBody, zip, manifestItems, embeddedImageMap, () => {
        embeddedImgCounter += 1;
        return embeddedImgCounter;
      });
      contentBody = imgExtractResult.html;
      sectionHasSvg = imgExtractResult.hasSvg;

      manifestItems.push(
        `<item id="${fileId}" href="text/${fileName}" media-type="application/xhtml+xml"${sectionHasSvg ? ' properties="svg"' : ''}/>`
      );

      const showHeader = isTocSec ? false : (sec.showHeader !== false);

      // For chapter sections, normalize leading headings so they match other chapters and never duplicate
      if (sec.type === 'chapter' && sec.subType !== 'part_divider') {
        contentBody = this.normalizeChapterHeading(contentBody, sec.title, showHeader);
      }

      // Inject Drop Cap span if requested
      if (sec.hasDropCap) {
        contentBody = this.applyDropCapMarkup(contentBody);
      }

      // Convert embedded 3D flipbook videos into KDP/EPUB-safe companion link cards
      contentBody = contentBody.replace(
        /<figure\b[^>]*class="[^"]*book-video[^"]*"[^>]*data-video-url="([^"]*)"[^>]*>([\s\S]*?)<\/figure>/gi,
        (m, videoUrl, inner) => {
          const capMatch = inner.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
          const capText = capMatch ? capMatch[1].replace(/<[^>]+>/g, '').trim() : 'Watch Companion Video';
          const safeUrl = this.escapeXml(videoUrl || '');
          const safeCap = this.escapeXml(capText || 'Watch Companion Video');
          return `<div class="callout"><p><strong>Companion Video:</strong> ${safeCap}</p><p><a href="${safeUrl}">${safeUrl}</a></p></div>`;
        }
      );

      // Convert void HTML tags & named HTML entities to strict standalone XML
      contentBody = this.makeValidXml(contentBody);

      const hasSpecialLayout = ['title_page', 'copyright', 'license', 'toc', 'dedication', 'epigraph', 'part_divider'].includes(sec.subType) ||
        isTocSec ||
        /<div\s+class="[^"]*(frontmatter-title-page|copyright-page|license-certificate-page|book-toc-page|dedication-page|about-author-page|acknowledgments-page|part-divider-page)/i.test(contentBody);

      if (sec.subType === 'title_page' && !contentBody.includes('frontmatter-title-page')) {
        contentBody = `<div class="frontmatter-title-page">${contentBody}</div>`;
      }

      if (sec.subType === 'title_page') {
        const secTitle = (sec.title || '').trim();
        const bookTitle = (book?.title || '').trim();
        const resolvedTitle = (secTitle && !/^title\s*page$/i.test(secTitle)) ? secTitle : (bookTitle || secTitle);
        const stripHtml = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/gi, ' ').trim();
        const titleMatch = contentBody.match(/<(?:h1|div)\b[^>]*class="[^"]*book-main-title[^"]*"[^>]*>([\s\S]*?)<\/(?:h1|div)>/i) ||
          contentBody.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
        const hasTitleHeading = !!(titleMatch && stripHtml(titleMatch[1]).length > 0);
        if (resolvedTitle && !hasTitleHeading) {
          contentBody = contentBody.replace(/<(?:h1|div)\b[^>]*class="[^"]*book-main-title[^"]*"[^>]*>[\s\S]*?<\/(?:h1|div)>/gi, '');
          contentBody = contentBody.replace(
            /(<div\b[^>]*class="[^"]*frontmatter-title-page[^"]*"[^>]*>)/i,
            `$1<h1 class="book-main-title">${this.escapeXml(resolvedTitle)}</h1>`
          );
        }
        const rawAuth = String(book?.author || '').trim();
        const cleanAuth = /^(author(\s+name)?|unknown\s+author)$/i.test(rawAuth) ? '' : rawAuth;
        const authRe = /<(div|p)\b([^>]*class="[^"]*book-main-author[^"]*"[^>]*)>([\s\S]*?)<\/\1>/i;
        const authMatch = contentBody.match(authRe);
        if (authMatch) {
          const curAuth = stripHtml(authMatch[3]);
          if (/^(author(\s+name)?|unknown\s+author)$/i.test(curAuth) || (cleanAuth && curAuth !== cleanAuth)) {
            contentBody = contentBody.replace(authRe, `<$1$2>${this.escapeXml(cleanAuth || resolvedCreator)}</$1>`);
          }
        } else if (cleanAuth) {
          contentBody = contentBody.replace(/<\/div>\s*$/i, `<div class="book-main-author">${this.escapeXml(cleanAuth)}</div></div>`);
        }
      }

      let headerMarkup = '';
      if (showHeader && !hasSpecialLayout) {
        const title = (sec.title || '').trim();
        const rawNum = (sec.chapterNumber || '').trim();
        const shouldShowNumber = rawNum && !titleAlreadyNumbered;

        headerMarkup = `
          <div class="chapter-header">
            ${shouldShowNumber ? `<span class="chapter-number">${this.escapeXml(rawNum)}</span>` : ''}
            <h1 class="chapter-title">${this.escapeXml(title)}</h1>
            ${sec.subtitle ? `<div class="chapter-subtitle">${this.escapeXml(sec.subtitle)}</div>` : ''}
          </div>
        `;
      }

      const chapterThemeClass = options.theme || PressCraftState.activeTheme || 'theme-bookerly';
      const paragraphStyleClass = options.paragraphStyle || PressCraftState.activeParagraphStyle || 'style-indented';
      const epubSemanticType = this.mapEpubSemanticType(sec);

      const fullChapterXhtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}">
<head>
  <title>${this.escapeXml(sec.title)}</title>
  <link rel="stylesheet" type="text/css" href="../styles/stylesheet.css"/>
</head>
<body class="${chapterThemeClass} ${paragraphStyleClass}">
  <section class="chapter-container" epub:type="${epubSemanticType}">
    ${headerMarkup}
    ${contentBody}
  </section>
</body>
</html>`;

      zip.file(`OEBPS/text/${fileName}`, fullChapterXhtml);
    }

    const startHref = firstBodymatterHref || (tocItems.length > 0 ? tocItems[0].href : '');

    // 7. OEBPS/nav.xhtml (EPUB 3 Navigation Document)
    const navXhtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}">
<head>
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="styles/stylesheet.css"/>
</head>
<body class="theme-bookerly">
  <nav epub:type="toc" id="toc">
    <h1>Table of Contents</h1>
    <ol>
      ${tocItems.map(item => `<li><a href="${item.href}">${this.escapeXml(item.title)}</a></li>`).join('\n      ')}
    </ol>
  </nav>
  <nav epub:type="landmarks" hidden="">
    <h2>Landmarks</h2>
    <ol>
      ${coverData ? `<li><a epub:type="cover" href="text/cover.xhtml">Cover</a></li>` : ''}
      <li><a epub:type="toc" href="nav.xhtml">Table of Contents</a></li>
      ${startHref ? `<li><a epub:type="bodymatter" href="${startHref}">Start of Content</a></li>` : ''}
    </ol>
  </nav>
</body>
</html>`;
    zip.file('OEBPS/nav.xhtml', navXhtml);

    // 8. OEBPS/toc.ncx (EPUB 2 / Kindle Backwards Compatibility)
    const tocNcx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${this.escapeXml(bookId)}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle>
    <text>${this.escapeXml(book.title)}</text>
  </docTitle>
  <docAuthor>
    <text>${this.escapeXml(resolvedCreator)}</text>
  </docAuthor>
  <navMap>
    ${tocItems.map((item, idx) => `
    <navPoint id="navPoint-${idx + 1}" playOrder="${idx + 1}">
      <navLabel>
        <text>${this.escapeXml(item.title)}</text>
      </navLabel>
      <content src="${item.href}"/>
    </navPoint>`).join('\n')}
  </navMap>
</ncx>`;
    zip.file('OEBPS/toc.ncx', tocNcx);

    // 9. OEBPS/content.opf (The Master Package Document)
    const cleanMainTitle = String(book.title || 'Untitled Book').trim() || 'Untitled Book';
    const cleanSubTitle = String(book.subtitle || '').trim();
    const cleanPublisher = String(book.publisher || 'PressCraft Studio').trim() || 'PressCraft Studio';
    const contentOpf = `<?xml version="1.0" encoding="utf-8"?>
<package version="3.0" unique-identifier="BookID" xmlns="http://www.idpf.org/2007/opf" xml:lang="${lang}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookID">${this.escapeXml(bookId)}</dc:identifier>
    <dc:title id="main-title">${this.escapeXml(cleanMainTitle)}</dc:title>
    <meta refines="#main-title" property="title-type">main</meta>
    ${cleanSubTitle ? `<dc:title id="sub-title">${this.escapeXml(cleanSubTitle)}</dc:title>
    <meta refines="#sub-title" property="title-type">subtitle</meta>` : ''}
    <dc:creator id="creator">${this.escapeXml(resolvedCreator)}</dc:creator>
    <meta refines="#creator" property="role" scheme="marc:relators">aut</meta>
    <dc:language>${lang}</dc:language>
    <dc:publisher>${this.escapeXml(cleanPublisher)}</dc:publisher>
    <dc:description>${this.escapeXml(book.description || '')}</dc:description>
    <dc:date>${modifiedDate.substring(0, 10)}</dc:date>
    <meta property="dcterms:modified">${modifiedDate}</meta>
    <!-- Legacy Kindle Cover Meta Tag (Essential for KDP Catalog Display) -->
    ${coverData ? `<meta name="cover" content="cover-image"/>` : ''}
    <meta name="generator" content="PressCraft Publishing Studio"/>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
  <guide>
    ${coverData ? `<reference type="cover" title="Cover" href="text/cover.xhtml"/>` : ''}
    <reference type="toc" title="Table of Contents" href="nav.xhtml"/>
    ${startHref ? `<reference type="text" title="Beginning" href="${startHref}"/>` : ''}
  </guide>
</package>`;
    zip.file('OEBPS/content.opf', contentOpf);

    // Generate binary blob
    const content = await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/epub+zip',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 }
    });

    return content;
  },

  // Apply Drop Cap to first paragraph
  applyDropCapMarkup(html) {
    if (!html) return '';
    // If already has dropcap class, return as-is
    if (html.includes('class="drop-cap"') || html.includes('class="dropcap"')) {
      return html;
    }
    // Match first <p ...> that contains alphanumeric text (even with attributes or tags)
    return html.replace(/(<p\b[^>]*>)(\s*(?:<[^>]+>\s*)*)([“"']?[A-Za-z0-9])([\s\S]*?)<\/p>/i, (match, openP, leadingTags, firstChar, rest) => {
      return `${openP}${leadingTags}<span class="drop-cap">${firstChar}</span>${rest}</p>`;
    });
  },

  // Map PressCraft section subType/type to valid EPUB 3 Structural Semantics Vocabulary
  mapEpubSemanticType(sec) {
    const map = {
      title_page: 'titlepage',
      copyright: 'copyright-page',
      license: 'copyright-page',
      toc: 'frontmatter',
      dedication: 'dedication',
      epigraph: 'epigraph',
      foreword: 'foreword',
      preface: 'preface',
      prologue: 'prologue',
      introduction: 'introduction',
      part_divider: 'part',
      chapter: 'chapter',
      epilogue: 'epilogue',
      conclusion: 'conclusion',
      afterword: 'afterword',
      appendix: 'appendix',
      bibliography: 'bibliography',
      acknowledgments: 'acknowledgments',
      also_by: 'backmatter',
      about_author: 'backmatter'
    };
    if (sec.subType && map[sec.subType]) return map[sec.subType];
    if (sec.type === 'frontmatter') return 'frontmatter';
    if (sec.type === 'backmatter') return 'backmatter';
    return 'chapter';
  },

  // Extract inline data:image/* and relative local <img src="..."> into OEBPS/images/ & OPF manifest
  async extractSectionImages(html, zip, manifestItems, embeddedImageMap, nextIndexFn) {
    if (!html || !/<img\b/i.test(html)) {
      return { html: html || '', hasSvg: false };
    }

    const imgRegex = /<img\b([^>]*?)>/gi;
    const matches = Array.from(html.matchAll(imgRegex));
    if (matches.length === 0) {
      return { html, hasSvg: false };
    }

    let resultHtml = '';
    let lastPos = 0;
    let hasSvg = false;

    for (const m of matches) {
      const fullTag = m[0];
      const rawAttrs = (m[1] || '').replace(/\/\s*$/, '').trim();
      const startIdx = m.index;
      resultHtml += html.slice(lastPos, startIdx);
      lastPos = startIdx + fullTag.length;

      let updatedAttrs = rawAttrs;
      const srcMatch = updatedAttrs.match(/\bsrc\s*=\s*(["'])([\s\S]*?)\1/i);

      if (srcMatch) {
        const srcVal = srcMatch[2].trim();
        let entry = embeddedImageMap.get(srcVal);

        if (!entry) {
          if (srcVal.startsWith('data:image/')) {
            const commaIdx = srcVal.indexOf(',');
            if (commaIdx > 0) {
              const header = srcVal.slice(5, commaIdx); // e.g. image/jpeg;base64
              const payload = srcVal.slice(commaIdx + 1);
              const isBase64 = /;base64/i.test(header);
              const mediaType = header.split(';')[0].trim().toLowerCase() || 'image/jpeg';
              const ext = this.mediaTypeToExtension(mediaType);
              const n = nextIndexFn();
              const fileName = `img_${n}.${ext}`;
              let bytes;
              if (isBase64) {
                bytes = this.base64ToUint8Array(payload.replace(/\s+/g, ''));
              } else {
                bytes = new TextEncoder().encode(decodeURIComponent(payload));
              }
              zip.file(`OEBPS/images/${fileName}`, bytes);
              manifestItems.push(`<item id="img_${n}" href="images/${fileName}" media-type="${mediaType}"/>`);
              entry = { relHref: `../images/${fileName}`, mediaType };
              embeddedImageMap.set(srcVal, entry);
            }
          } else if (!/^(?:https?:|mailto:|data:|\.\.\/images\/)/i.test(srcVal)) {
            try {
              const resp = await fetch(srcVal);
              if (resp.ok) {
                const buf = await resp.arrayBuffer();
                const contentTypeHeader = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
                const mediaType = contentTypeHeader.startsWith('image/')
                  ? contentTypeHeader
                  : this.extensionToMediaType(srcVal);
                const ext = this.mediaTypeToExtension(mediaType);
                const n = nextIndexFn();
                const fileName = `img_${n}.${ext}`;
                zip.file(`OEBPS/images/${fileName}`, buf);
                manifestItems.push(`<item id="img_${n}" href="images/${fileName}" media-type="${mediaType}"/>`);
                entry = { relHref: `../images/${fileName}`, mediaType };
                embeddedImageMap.set(srcVal, entry);
              }
            } catch (e) {
              console.warn('Could not package local chapter image:', srcVal, e);
            }
          }
        }

        if (entry) {
          if (entry.mediaType === 'image/svg+xml') hasSvg = true;
          updatedAttrs = updatedAttrs.replace(/\bsrc\s*=\s*(["'])([\s\S]*?)\1/i, `src="${entry.relHref}"`);
        }
      }

      // Ensure every <img> has an alt attribute for strict EPUBCheck 3.0 accessibility compliance
      if (!/\balt\s*=/i.test(updatedAttrs)) {
        updatedAttrs = `${updatedAttrs} alt=""`.trim();
      }

      resultHtml += `<img ${updatedAttrs}/>`;
    }

    resultHtml += html.slice(lastPos);
    return { html: resultHtml, hasSvg };
  },

  mediaTypeToExtension(mediaType) {
    if (mediaType.includes('png')) return 'png';
    if (mediaType.includes('webp')) return 'webp';
    if (mediaType.includes('gif')) return 'gif';
    if (mediaType.includes('svg')) return 'svg';
    return 'jpg';
  },

  extensionToMediaType(pathStr) {
    const lower = (pathStr || '').toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.svg')) return 'image/svg+xml';
    return 'image/jpeg';
  },

  // Ensure strict XML compliance (all HTML void elements, boolean attributes, nested figures, entities)
  makeValidXml(html) {
    if (!html) return '';
    return html
      // Collapse accidental unclosed nested <figure><figure>...</figure> wrappers from contenteditable
      .replace(/<figure\b[^>]*>\s*(<figure\b[^>]*>[\s\S]*?<\/figure>)/gi, '$1')
      .replace(/&nbsp;/gi, '&#160;')
      .replace(/&mdash;/gi, '—')
      .replace(/&ndash;/gi, '–')
      .replace(/&hellip;/gi, '…')
      .replace(/&copy;/gi, '©')
      // Normalize HTML5 bare/empty boolean attributes on <input> (e.g. from contenteditable) to strict XHTML
      .replace(/<input\b([^>]*?)>/gi, (m, attrs) => {
        const normAttrs = attrs
          .replace(/\b(disabled|checked|readonly|required)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s/>]*))?/gi, (_, name) => {
            const lower = name.toLowerCase();
            return `${lower}="${lower}"`;
          })
          .replace(/\/\s*$/, '');
        return `<input${normAttrs}/>`;
      })
      .replace(/<(br|hr|img|col|meta|link|input|source|area|base|param|track|wbr)\b([^>]*?)(?:\s*\/)?>/gi, '<$1$2/>')
      .replace(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');
  },

  // Escape XML characters for metadata & titles
  escapeXml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  },

  // Helper: Base64 string to Uint8Array
  base64ToUint8Array(base64) {
    const raw = window.atob(base64);
    const rawLength = raw.length;
    const array = new Uint8Array(new ArrayBuffer(rawLength));
    for (let i = 0; i < rawLength; i++) {
      array[i] = raw.charCodeAt(i);
    }
    return array;
  },

  // Trigger browser download
  downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'manuscript.epub';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 2000);
  },

  // Normalize leading chapter headings in body (even when preceded by a chapter opener <figure>)
  normalizeChapterHeading(bodyHtml, title, showHeader) {
    if (!bodyHtml) return bodyHtml;

    const headingPattern = /^(\s*(?:<p>\s*(?:<br\s*\/?>|&nbsp;|&#160;)?\s*<\/p>|<figure\b[^>]*>[\s\S]*?<\/figure>|<div[^>]*>|\s*)*)<h([12])\b[^>]*>([\s\S]*?)<\/h\2>(\s*)/i;
    const match = bodyHtml.match(headingPattern);

    if (match) {
      const leadingPrefix = match[1];
      const headingInner = match[3];
      const headingTextClean = headingInner.replace(/<[^>]+>/g, '').replace(/&#160;|&nbsp;/gi, ' ').trim();

      const isChapterOrTitle = /^chapter\s+(?:zero|[0-9ivxlcdm]+)/i.test(headingTextClean) ||
        /^chapter\b/i.test(headingTextClean) ||
        (title && headingTextClean.toLowerCase().includes(title.toLowerCase().substring(0, 10))) ||
        (title && title.toLowerCase().includes(headingTextClean.toLowerCase().substring(0, 10)));

      if (showHeader) {
        if (isChapterOrTitle) {
          return bodyHtml.replace(headingPattern, leadingPrefix);
        }
      } else {
        if (isChapterOrTitle) {
          const replacement = `${leadingPrefix}<div class="chapter-header"><h1 class="chapter-title">${headingInner}</h1></div>`;
          return bodyHtml.replace(headingPattern, replacement);
        }
      }
    }

    return bodyHtml;
  },

  // Strip hardcoded inline colors, fixed line-heights, & legacy HTML4 table attributes (Word/LibreOffice)
  sanitizeManuscriptHtml(html) {
    if (!html) return '';
    return html
      .replace(/style\s*=\s*(["'])([\s\S]*?)\1/gi, (match, quote, styleStr) => {
        const cleaned = styleStr
          .replace(/(?:background(?:-color)?|color|line-height|margin-bottom|font-size)\s*:[^;]+;?/gi, '')
          .replace(/border-\s*padding\s*:[^;]+;?/gi, '')
          .trim();
        return cleaned ? `style="${cleaned}"` : '';
      })
      // Remove legacy HTML4 attributes rejected by EPUBCheck 3.0 on tables/cells/paragraphs
      .replace(/(<(?:table|thead|tbody|tr|th|td|col|colgroup|p|li)\b[^>]*?)\s+(?:bgcolor|cellpadding|cellspacing|valign|width|align)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1')
      .replace(/(<(?:table|thead|tbody|tr|th|td|col|colgroup|p|li)\b[^>]*?)\s+(?:bgcolor|cellpadding|cellspacing|valign|width|align)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1')
      .replace(/(<(?:table|thead|tbody|tr|th|td|col|colgroup|p|li)\b[^>]*?)\s+(?:bgcolor|cellpadding|cellspacing|valign|width|align)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1')
      // Strip empty whitespace-only spacer paragraphs from Word/LibreOffice
      .replace(/<p\b[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/p>/gi, '')
      .replace(/<font\b[^>]*face=(["'])([^"']+)\1[^>]*>([\s\S]*?)<\/font>/gi, '<span style="font-family: $2;">$3</span>')
      .replace(/<font\b[^>]*>/gi, '')
      .replace(/<\/font>/gi, '');
  }
};
