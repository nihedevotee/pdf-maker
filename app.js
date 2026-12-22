const $ = (selector) => document.querySelector(selector);
const fileInput = $('#fileInput');
const dropZone = $('#dropZone');
const pagesArea = $('#pagesArea');
const imageList = $('#imageList');
const downloadButton = $('#downloadButton');
const status = $('#status');
let pages = [];
let draggedId = null;

function addFiles(files) {
  const images = [...files].filter((file) => file.type.startsWith('image/'));
  if (!images.length) { status.textContent = 'Please choose image files.'; return; }
  pages.push(...images.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), rotation: 0 })));
  pages.sort(naturalSort); // auto-order: 1, 2, 3, ... 10, 11
  render();
  status.textContent = `${images.length} image${images.length === 1 ? '' : 's'} added and sorted.`;
}

function render() {
  imageList.innerHTML = '';
  pages.forEach((page, index) => {
    const card = document.createElement('li');
    card.className = 'page-card'; card.draggable = true; card.dataset.id = page.id;
    card.innerHTML = `<div class="thumb"><img src="${page.url}" alt="Page ${index + 1} preview" style="transform:rotate(${page.rotation}deg)${page.rotation % 180 ? ' scale(.7)' : ''}"></div><div class="card-meta"><span class="page-number">${index + 1}</span><span class="filename" title="${page.file.name}">${page.file.name}</span></div><button class="rotate" type="button" aria-label="Rotate ${page.file.name}">↻</button><button class="remove" type="button" aria-label="Remove ${page.file.name}">×</button>`;
    card.addEventListener('dragstart', () => { draggedId = page.id; card.classList.add('drag-source'); });
    card.addEventListener('dragend', () => { draggedId = null; document.querySelectorAll('.page-card').forEach(c => c.classList.remove('drag-source', 'drag-over')); });
    card.addEventListener('dragover', (event) => { event.preventDefault(); if (draggedId !== page.id) card.classList.add('drag-over'); });
    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
    card.addEventListener('drop', (event) => { event.preventDefault(); movePage(draggedId, page.id); });
    card.querySelector('.remove').addEventListener('click', () => removePage(page.id));
    card.querySelector('.rotate').addEventListener('click', (e) => { e.stopPropagation(); page.rotation = (page.rotation + 90) % 360; render(); });
    imageList.append(card);
  });
  $('#pageCount').textContent = `${pages.length} page${pages.length === 1 ? '' : 's'}`;
  pagesArea.hidden = pages.length === 0; dropZone.hidden = pages.length > 0; downloadButton.disabled = pages.length === 0;
}

function movePage(fromId, toId) { const from = pages.findIndex(p => p.id === fromId); const to = pages.findIndex(p => p.id === toId); if (from < 0 || to < 0 || from === to) return; pages.splice(to, 0, pages.splice(from, 1)[0]); render(); }
function removePage(id) { const page = pages.find(p => p.id === id); URL.revokeObjectURL(page.url); pages = pages.filter(p => p.id !== id); render(); }
function naturalSort(a, b) { return a.file.name.localeCompare(b.file.name, undefined, { numeric:true, sensitivity:'base' }); }

async function imageData(file, quality, rotation = 0) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        if (!quality && !rotation) { resolve({ img, format: pdfImageFormat(file) }); return; }
        const turn = rotation % 180 !== 0;
        const canvas = document.createElement('canvas');
        canvas.width = turn ? img.naturalHeight : img.naturalWidth;
        canvas.height = turn ? img.naturalWidth : img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(rotation * Math.PI / 180);
        ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
        const out = new Image();
        out.onload = () => resolve({ img: out, format: 'JPEG' });
        out.onerror = reject;
        out.src = canvas.toDataURL('image/jpeg', quality || 0.92);
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function pdfImageFormat(file) {
  if (file.type === 'image/png') return 'PNG';
  if (file.type === 'image/webp') return 'WEBP';
  return 'JPEG';
}
async function makePdf() {
  if (!pages.length || !window.jspdf) { status.textContent = 'PDF library could not load. Check your internet connection and try again.'; return; }
  const compress = confirm('Compress the PDF to reduce file size? (Slightly lowers image quality)');
  downloadButton.disabled = true; status.textContent = compress ? 'Compressing and building your PDF…' : 'Building your PDF…';
  try {
    const { jsPDF } = window.jspdf; const format = $('#pageSize').value; const orientation = $('#orientation').value;
    const pdf = new jsPDF({ orientation, unit:'mm', format, compress:true }); const fit = $('#fit').value;
    const quality = compress ? 0.6 : null;
    const orderedPages = $('#reversePdf').checked ? [...pages].reverse() : pages;
    for (let i = 0; i < orderedPages.length; i++) {
      if (i) pdf.addPage(format, orientation);
      const { img, format: imgFormat } = await imageData(orderedPages[i].file, quality, orderedPages[i].rotation);
      const w = pdf.internal.pageSize.getWidth(), h = pdf.internal.pageSize.getHeight();
      const ratio = fit === 'cover' ? Math.max(w / img.naturalWidth, h / img.naturalHeight) : Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * ratio, ih = img.naturalHeight * ratio;
      pdf.addImage(img, imgFormat, (w - iw) / 2, (h - ih) / 2, iw, ih, undefined, 'FAST');
    }
    pdf.save('image-order.pdf'); status.textContent = `Done — ${orderedPages.length} pages downloaded${$('#reversePdf').checked ? ' in reverse order' : ' in your chosen order'}.`;
  } catch (error) { console.error(error); status.textContent = 'Something went wrong while making the PDF. Please try again.'; }
  finally { downloadButton.disabled = false; }
}

$('#browseButton').addEventListener('click', (event) => { event.stopPropagation(); fileInput.click(); });
$('#addMoreButton').addEventListener('click', () => fileInput.click()); fileInput.addEventListener('change', (event) => { addFiles(event.target.files); fileInput.value = ''; });
dropZone.addEventListener('click', () => fileInput.click()); dropZone.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') fileInput.click(); });
['dragenter','dragover'].forEach(type => dropZone.addEventListener(type, event => { event.preventDefault(); dropZone.classList.add('dragging'); }));
['dragleave','drop'].forEach(type => dropZone.addEventListener(type, event => { event.preventDefault(); dropZone.classList.remove('dragging'); }));
dropZone.addEventListener('drop', event => addFiles(event.dataTransfer.files));
$('#sortButton').addEventListener('click', () => { pages.sort(naturalSort); render(); status.textContent = 'Pages sorted by filename.'; });
$('#reverseButton').addEventListener('click', () => { pages.reverse(); render(); status.textContent = 'Page order reversed — last image is now first.'; });
$('#clearButton').addEventListener('click', () => { pages.forEach(page => URL.revokeObjectURL(page.url)); pages = []; render(); status.textContent = 'All images cleared.'; });
downloadButton.addEventListener('click', makePdf);

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Re-encodes embedded JPEG images at a lower quality so "compress" actually
// shrinks the file, not just the internal PDF structure. Non-JPEG image
// streams (e.g. raw PNG data) are left untouched.
async function recompressPdfImages(pdfDoc, quality, maxDimension) {
  const { PDFName, PDFRawStream } = window.PDFLib;
  let count = 0;
  for (const page of pdfDoc.getPages()) {
    const resources = page.node.Resources();
    if (!resources) continue;
    const xObjects = resources.lookup(PDFName.of('XObject'));
    if (!xObjects || typeof xObjects.entries !== 'function') continue;
    for (const [name, ref] of xObjects.entries()) {
      let xObject;
      try { xObject = pdfDoc.context.lookup(ref); } catch { continue; }
      if (!(xObject instanceof PDFRawStream)) continue;
      const subtype = xObject.dict.get(PDFName.of('Subtype'));
      if (!subtype || subtype.toString() !== '/Image') continue;
      const filter = xObject.dict.get(PDFName.of('Filter'));
      if (!filter || !filter.toString().includes('/DCTDecode')) continue; // only re-encode JPEGs
      try {
        const originalBytes = xObject.getContents();
        const bitmap = await createImageBitmap(new Blob([originalBytes], { type: 'image/jpeg' }));
        const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const newBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        const newBytes = new Uint8Array(await newBlob.arrayBuffer());
        if (newBytes.length < originalBytes.length) {
          const embedded = await pdfDoc.embedJpg(newBytes);
          xObjects.set(name, embedded.ref);
          pdfDoc.context.delete(ref); // drop the old, larger image data so it isn't saved too
          count++;
        }
      } catch (imgError) {
        console.warn('Skipped an image during compression:', imgError);
      }
    }
  }
  return count;
}

const pdfInput = $('#pdfInput');
const choosePdfButton = $('#choosePdfButton');
const pdfFileName = $('#pdfFileName');
const reversePdfFileButton = $('#reversePdfFileButton');
const pdfStatus = $('#pdfStatus');
let selectedPdfFile = null;

choosePdfButton.addEventListener('click', () => pdfInput.click());
pdfInput.addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (!file) return;
  selectedPdfFile = file;
  pdfFileName.textContent = file.name;
  reversePdfFileButton.disabled = false;
  pdfStatus.textContent = '';
});

reversePdfFileButton.addEventListener('click', async () => {
  if (!selectedPdfFile || !window.PDFLib) { pdfStatus.textContent = 'PDF library could not load. Check your internet connection and try again.'; return; }
  const compress = confirm('Compress the PDF to reduce file size? (Shrinks oversized photos and re-encodes them at lower quality — page layout and text are untouched)');
  reversePdfFileButton.disabled = true; pdfStatus.textContent = compress ? 'Reversing your PDF…' : 'Reversing your PDF…';
  try {
    const { PDFDocument } = window.PDFLib;
    const bytes = await selectedPdfFile.arrayBuffer();
    const srcDoc = await PDFDocument.load(bytes);
    const newDoc = await PDFDocument.create();
    const pageCount = srcDoc.getPageCount();
    const reversedIndices = [...Array(pageCount).keys()].reverse();
    const copiedPages = await newDoc.copyPages(srcDoc, reversedIndices);
    copiedPages.forEach((page) => newDoc.addPage(page));
    let imagesCompressed = 0;
    if (compress) {
      pdfStatus.textContent = 'Compressing images…';
      imagesCompressed = await recompressPdfImages(newDoc, 0.4, 1600);
    }
    const outBytes = await newDoc.save({ useObjectStreams: true });
    const blob = new Blob([outBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `${selectedPdfFile.name.replace(/\.pdf$/i, '')}-reversed.pdf`;
    document.body.append(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
    const sizeNote = compress
      ? (imagesCompressed
          ? ` — ${imagesCompressed} image${imagesCompressed === 1 ? '' : 's'} compressed (${formatBytes(bytes.byteLength)} → ${formatBytes(outBytes.byteLength)})`
          : ' — no compressible (JPEG) images found, saved as-is')
      : '';
    pdfStatus.textContent = `Done — ${pageCount} pages reversed and downloaded${sizeNote}.`;
  } catch (error) {
    console.error(error);
    pdfStatus.textContent = 'Something went wrong while reversing the PDF. Please try again.';
  } finally {
    reversePdfFileButton.disabled = false;
  }
});

// ---------- Merge PDFs ----------
const mergeDrop = $('#mergeDrop');
const mergeFileInput = $('#mergeFileInput');
const mergeFolderInput = $('#mergeFolderInput');
const mergeList = $('#mergeList');
const mergeButton = $('#mergeButton');
const mergeStatus = $('#mergeStatus');
let mergeItems = [];
let mergeDragId = null;

const pathSort = (a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' });
const isPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

function addMergeEntries(entries) {
  const pdfs = entries.filter((e) => isPdf(e.file));
  if (!pdfs.length) { mergeStatus.textContent = 'No PDFs found.'; return; }
  for (const e of pdfs) mergeItems.push({ id: crypto.randomUUID(), file: e.file, path: e.path });
  mergeItems.sort(pathSort);
  renderMerge();
  mergeStatus.textContent = `${pdfs.length} PDF${pdfs.length === 1 ? '' : 's'} added and sorted.`;
}

function addMergeFromInput(files) {
  addMergeEntries([...files].map((file) => ({ file, path: file.webkitRelativePath || file.name })));
}

async function readEntry(entry, out) {
  if (entry.isFile) {
    const file = await new Promise((res, rej) => entry.file(res, rej));
    out.push({ file, path: entry.fullPath.replace(/^\//, '') });
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    let batch;
    do { // readEntries returns ~100 at a time, so loop until empty
      batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      for (const child of batch) await readEntry(child, out);
    } while (batch.length);
  }
}

async function addMergeFromDrop(dataTransfer) {
  // grab entries synchronously, the items go stale after the first await
  const entries = [...dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.length) { addMergeFromInput(dataTransfer.files); return; }
  mergeStatus.textContent = 'Reading folders…';
  const out = [];
  for (const entry of entries) await readEntry(entry, out);
  addMergeEntries(out);
}

function renderMerge() {
  mergeList.innerHTML = '';
  const frag = document.createDocumentFragment();
  mergeItems.forEach((item, i) => {
    const li = document.createElement('li');
    li.className = 'merge-row'; li.draggable = true; li.dataset.id = item.id;
    li.innerHTML = `<span class="merge-num">${i + 1}</span><span class="merge-path"></span><span class="merge-size">${formatBytes(item.file.size)}</span><button class="merge-remove" type="button" aria-label="Remove">×</button>`;
    li.querySelector('.merge-path').textContent = item.path;
    li.querySelector('.merge-path').title = item.path;
    frag.append(li);
  });
  mergeList.append(frag);
  $('#mergeCount').textContent = `${mergeItems.length} PDF${mergeItems.length === 1 ? '' : 's'}`;
  $('#mergeArea').hidden = mergeItems.length === 0;
  mergeDrop.hidden = mergeItems.length > 0;
  mergeButton.disabled = mergeItems.length === 0;
}

// row events (delegated so thousands of rows stay fast)
mergeList.addEventListener('dragstart', (e) => {
  const row = e.target.closest('.merge-row'); if (!row) return;
  mergeDragId = row.dataset.id; row.classList.add('drag-source');
});
mergeList.addEventListener('dragend', () => {
  mergeDragId = null;
  mergeList.querySelectorAll('.drag-source, .drag-over').forEach((r) => r.classList.remove('drag-source', 'drag-over'));
});
mergeList.addEventListener('dragover', (e) => {
  const row = e.target.closest('.merge-row'); if (!row) return;
  e.preventDefault();
  mergeList.querySelectorAll('.drag-over').forEach((r) => r.classList.remove('drag-over'));
  if (row.dataset.id !== mergeDragId) row.classList.add('drag-over');
});
mergeList.addEventListener('drop', (e) => {
  const row = e.target.closest('.merge-row'); if (!row || !mergeDragId) return;
  e.preventDefault();
  const from = mergeItems.findIndex((p) => p.id === mergeDragId);
  const to = mergeItems.findIndex((p) => p.id === row.dataset.id);
  if (from < 0 || to < 0 || from === to) return;
  mergeItems.splice(to, 0, mergeItems.splice(from, 1)[0]);
  renderMerge();
});
mergeList.addEventListener('click', (e) => {
  const btn = e.target.closest('.merge-remove'); if (!btn) return;
  const id = btn.closest('.merge-row').dataset.id;
  mergeItems = mergeItems.filter((p) => p.id !== id);
  renderMerge();
});

// inputs + buttons
$('#mergeBrowseFiles').addEventListener('click', (e) => { e.stopPropagation(); mergeFileInput.click(); });
$('#mergeBrowseFolder').addEventListener('click', (e) => { e.stopPropagation(); mergeFolderInput.click(); });
$('#mergeAddFiles').addEventListener('click', () => mergeFileInput.click());
$('#mergeAddFolder').addEventListener('click', () => mergeFolderInput.click());
mergeFileInput.addEventListener('change', (e) => { addMergeFromInput(e.target.files); mergeFileInput.value = ''; });
mergeFolderInput.addEventListener('change', (e) => { addMergeFromInput(e.target.files); mergeFolderInput.value = ''; });
mergeDrop.addEventListener('click', () => mergeFileInput.click());
mergeDrop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') mergeFileInput.click(); });
['dragenter', 'dragover'].forEach((t) => mergeDrop.addEventListener(t, (e) => { e.preventDefault(); mergeDrop.classList.add('dragging'); }));
['dragleave', 'drop'].forEach((t) => mergeDrop.addEventListener(t, (e) => { e.preventDefault(); mergeDrop.classList.remove('dragging'); }));
mergeDrop.addEventListener('drop', (e) => addMergeFromDrop(e.dataTransfer));
$('#mergeSort').addEventListener('click', () => { mergeItems.sort(pathSort); renderMerge(); mergeStatus.textContent = 'Sorted by path.'; });
$('#mergeReverse').addEventListener('click', () => { mergeItems.reverse(); renderMerge(); mergeStatus.textContent = 'Order reversed.'; });
$('#mergeClear').addEventListener('click', () => { mergeItems = []; renderMerge(); mergeStatus.textContent = 'All PDFs cleared.'; });

// title pages
async function drawTitlePage(doc, font, rawTitle) {
  const { rgb } = window.PDFLib;
  const title = rawTitle.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?'); // built-in font is Latin only
  const W = 595.28, H = 841.89, maxW = W - 120;
  const page = doc.addPage([W, H]);
  const wrap = (s) => {
    const lines = []; let line = '';
    for (const word of title.split(/\s+/)) {
      const t = line ? line + ' ' + word : word;
      if (!line || font.widthOfTextAtSize(t, s) <= maxW) line = t;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
    return lines;
  };
  let size = 56, lines = wrap(size);
  while (lines.some((l) => font.widthOfTextAtSize(l, size) > maxW) && size > 16) { size -= 2; lines = wrap(size); }
  const lh = size * 1.25;
  let y = H / 2 + (lines.length * lh) / 2 - size;
  for (const l of lines) {
    page.drawText(l, { x: (W - font.widthOfTextAtSize(l, size)) / 2, y, size, font, color: rgb(0, 0, 0) });
    y -= lh;
  }
}

// merge
mergeButton.addEventListener('click', async () => {
  if (!mergeItems.length || !window.PDFLib) { mergeStatus.textContent = 'PDF library could not load. Check your internet connection and try again.'; return; }
  mergeButton.disabled = true;
  const { PDFDocument, StandardFonts } = window.PDFLib;
  const failed = [];
  let pageTotal = 0;
  try {
    const out = await PDFDocument.create();
    const font = await out.embedFont(StandardFonts.HelveticaBold);
    const coverTitle = $('#mergeTitle').value.trim();
    const eachTitle = $('#mergeEachTitle').checked;
    if (coverTitle) { await drawTitlePage(out, font, coverTitle); pageTotal++; }
    for (let i = 0; i < mergeItems.length; i++) {
      mergeStatus.textContent = `Merging ${i + 1} / ${mergeItems.length}…`;
      try {
        const src = await PDFDocument.load(await mergeItems[i].file.arrayBuffer(), { ignoreEncryption: true });
        const copied = await out.copyPages(src, src.getPageIndices());
        if (eachTitle) { await drawTitlePage(out, font, mergeItems[i].file.name.replace(/\.pdf$/i, '')); pageTotal++; }
        copied.forEach((p) => out.addPage(p));
        pageTotal += copied.length;
      } catch (err) {
        console.warn('Skipped', mergeItems[i].path, err);
        failed.push(mergeItems[i].path);
      }
      if (i % 5 === 0) await new Promise((r) => setTimeout(r, 0)); // let the UI repaint
    }
    mergeStatus.textContent = 'Saving…';
    const bytes = await out.save({ useObjectStreams: true });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'merged.pdf';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    mergeStatus.textContent = `Done — ${mergeItems.length - failed.length} PDFs, ${pageTotal} pages merged (${formatBytes(bytes.byteLength)})` + (failed.length ? `. Skipped ${failed.length} unreadable: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}` : '.');
  } catch (error) {
    console.error(error);
    mergeStatus.textContent = 'Something went wrong while merging. Try fewer files at once.';
  } finally {
    mergeButton.disabled = mergeItems.length === 0;
  }
});

// ---------- Docs to PDF ----------
const docDrop = $('#docDrop');
const docFileInput = $('#docFileInput');
const docFolderInput = $('#docFolderInput');
const docList = $('#docList');
const docButton = $('#docButton');
const docStatus = $('#docStatus');
let docItems = [];
let docDragId = null;

const isDocx = (file) => /\.docx$/i.test(file.name) && !file.name.startsWith('~$'); // skip Word temp files

function addDocEntries(entries) {
  const docs = entries.filter((e) => isDocx(e.file));
  if (!docs.length) { docStatus.textContent = 'No .docx files found. Old .doc files need to be re-saved as .docx first.'; return; }
  for (const e of docs) docItems.push({ id: crypto.randomUUID(), file: e.file, path: e.path });
  docItems.sort(pathSort);
  renderDocs();
  docStatus.textContent = `${docs.length} doc${docs.length === 1 ? '' : 's'} added and sorted.`;
}

function addDocFromInput(files) {
  addDocEntries([...files].map((file) => ({ file, path: file.webkitRelativePath || file.name })));
}

async function addDocFromDrop(dataTransfer) {
  const entries = [...dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.length) { addDocFromInput(dataTransfer.files); return; }
  docStatus.textContent = 'Reading folders…';
  const out = [];
  for (const entry of entries) await readEntry(entry, out);
  addDocEntries(out);
}

function renderDocs() {
  docList.innerHTML = '';
  const frag = document.createDocumentFragment();
  docItems.forEach((item, i) => {
    const li = document.createElement('li');
    li.className = 'merge-row'; li.draggable = true; li.dataset.id = item.id;
    li.innerHTML = `<span class="merge-num">${i + 1}</span><span class="merge-path"></span><span class="merge-size">${formatBytes(item.file.size)}</span><button class="merge-remove" type="button" aria-label="Remove">×</button>`;
    li.querySelector('.merge-path').textContent = item.path;
    li.querySelector('.merge-path').title = item.path;
    frag.append(li);
  });
  docList.append(frag);
  $('#docCount').textContent = `${docItems.length} doc${docItems.length === 1 ? '' : 's'}`;
  $('#docArea').hidden = docItems.length === 0;
  docDrop.hidden = docItems.length > 0;
  docButton.disabled = docItems.length === 0;
  $('#docButtonLabel').textContent = docItems.length > 1 ? 'Convert & Merge' : 'Convert & Download';
}

docList.addEventListener('dragstart', (e) => {
  const row = e.target.closest('.merge-row'); if (!row) return;
  docDragId = row.dataset.id; row.classList.add('drag-source');
});
docList.addEventListener('dragend', () => {
  docDragId = null;
  docList.querySelectorAll('.drag-source, .drag-over').forEach((r) => r.classList.remove('drag-source', 'drag-over'));
});
docList.addEventListener('dragover', (e) => {
  const row = e.target.closest('.merge-row'); if (!row) return;
  e.preventDefault();
  docList.querySelectorAll('.drag-over').forEach((r) => r.classList.remove('drag-over'));
  if (row.dataset.id !== docDragId) row.classList.add('drag-over');
});
docList.addEventListener('drop', (e) => {
  const row = e.target.closest('.merge-row'); if (!row || !docDragId) return;
  e.preventDefault();
  const from = docItems.findIndex((p) => p.id === docDragId);
  const to = docItems.findIndex((p) => p.id === row.dataset.id);
  if (from < 0 || to < 0 || from === to) return;
  docItems.splice(to, 0, docItems.splice(from, 1)[0]);
  renderDocs();
});
docList.addEventListener('click', (e) => {
  const btn = e.target.closest('.merge-remove'); if (!btn) return;
  const id = btn.closest('.merge-row').dataset.id;
  docItems = docItems.filter((p) => p.id !== id);
  renderDocs();
});

$('#docBrowseFiles').addEventListener('click', (e) => { e.stopPropagation(); docFileInput.click(); });
$('#docBrowseFolder').addEventListener('click', (e) => { e.stopPropagation(); docFolderInput.click(); });
$('#docAddFiles').addEventListener('click', () => docFileInput.click());
$('#docAddFolder').addEventListener('click', () => docFolderInput.click());
docFileInput.addEventListener('change', (e) => { addDocFromInput(e.target.files); docFileInput.value = ''; });
docFolderInput.addEventListener('change', (e) => { addDocFromInput(e.target.files); docFolderInput.value = ''; });
docDrop.addEventListener('click', () => docFileInput.click());
docDrop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') docFileInput.click(); });
['dragenter', 'dragover'].forEach((t) => docDrop.addEventListener(t, (e) => { e.preventDefault(); docDrop.classList.add('dragging'); }));
['dragleave', 'drop'].forEach((t) => docDrop.addEventListener(t, (e) => { e.preventDefault(); docDrop.classList.remove('dragging'); }));
docDrop.addEventListener('drop', (e) => addDocFromDrop(e.dataTransfer));
$('#docSort').addEventListener('click', () => { docItems.sort(pathSort); renderDocs(); docStatus.textContent = 'Sorted by path.'; });
$('#docReverse').addEventListener('click', () => { docItems.reverse(); renderDocs(); docStatus.textContent = 'Order reversed.'; });
$('#docClear').addEventListener('click', () => { docItems = []; renderDocs(); docStatus.textContent = 'All docs cleared.'; });

// renders one .docx in the hidden host and returns one JPEG data URL per Word page
async function renderDocxPages(file) {
  const host = $('#docRender');
  host.innerHTML = '';
  try {
    await window.docx.renderAsync(await file.arrayBuffer(), host, null, { inWrapper: false, breakPages: true });
    await Promise.all([...host.querySelectorAll('img')].map((img) => img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; })));
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const sections = [...host.querySelectorAll('section.docx')];
    if (!sections.length) throw new Error('No pages rendered');
    const result = [];
    for (const sec of sections) {
      const canvas = await window.html2canvas(sec, {
        scale: 2, backgroundColor: '#ffffff', useCORS: true,
        onclone: (d) => { const h = d.getElementById('docRender'); if (h) { h.style.left = '0'; h.style.top = '0'; } }
      });
      result.push({ url: canvas.toDataURL('image/jpeg', 0.85), w: sec.offsetWidth * 0.75, h: sec.offsetHeight * 0.75 });
    }
    return result;
  } finally {
    host.innerHTML = '';
  }
}

docButton.addEventListener('click', async () => {
  if (!docItems.length) return;
  const missing = [['docx-preview', window.docx], ['html2canvas', window.html2canvas], ['pdf-lib', window.PDFLib]].filter(([, v]) => !v).map(([n]) => n);
  if (missing.length) { docStatus.textContent = `Could not load: ${missing.join(', ')}. Hard refresh (Ctrl+F5) and try again.`; return; }
  docButton.disabled = true;
  const { PDFDocument, StandardFonts } = window.PDFLib;
  const single = docItems.length === 1;
  const failed = [];
  let pageTotal = 0;
  try {
    const out = await PDFDocument.create();
    const font = await out.embedFont(StandardFonts.HelveticaBold);
    const coverTitle = single ? '' : $('#docTitle').value.trim();
    const eachTitle = !single && $('#docEachTitle').checked;
    if (coverTitle) { await drawTitlePage(out, font, coverTitle); pageTotal++; }
    for (let i = 0; i < docItems.length; i++) {
      docStatus.textContent = single ? 'Converting…' : `Converting ${i + 1} / ${docItems.length}…`;
      await new Promise((r) => setTimeout(r, 0)); // let the UI repaint
      try {
        const rendered = await renderDocxPages(docItems[i].file);
        if (eachTitle) { await drawTitlePage(out, font, docItems[i].file.name.replace(/\.docx$/i, '')); pageTotal++; }
        for (const p of rendered) {
          const img = await out.embedJpg(p.url);
          const page = out.addPage([p.w, p.h]);
          page.drawImage(img, { x: 0, y: 0, width: p.w, height: p.h });
          pageTotal++;
        }
      } catch (err) {
        console.warn('Skipped', docItems[i].path, err);
        failed.push(docItems[i].path);
      }
    }
    if (!out.getPageCount()) { docStatus.textContent = 'Nothing could be converted. The file may be corrupted or password-protected.'; return; }
    docStatus.textContent = 'Saving…';
    const bytes = await out.save({ useObjectStreams: true });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url; link.download = single ? docItems[0].file.name.replace(/\.docx$/i, '') + '.pdf' : 'merged-docs.pdf';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    docStatus.textContent = `Done — ${docItems.length - failed.length} doc${docItems.length - failed.length === 1 ? '' : 's'}, ${pageTotal} pages (${formatBytes(bytes.byteLength)})` + (failed.length ? `. Skipped ${failed.length} unreadable: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}` : '.');
  } catch (error) {
    console.error(error);
    docStatus.textContent = 'Something went wrong while converting. Try fewer docs at once.';
  } finally {
    docButton.disabled = docItems.length === 0;
  }
});

// ---------- Photos to Doc (.docx) ----------
const photoDocInput = $('#photoDocInput');
const photoDocDrop = $('#photoDocDrop');
const photoDocArea = $('#photoDocArea');
const photoDocList = $('#photoDocList');
const photoDocButton = $('#photoDocButton');
const photoDocStatus = $('#photoDocStatus');
let photoDocPages = [];
let photoDocDraggedId = null;

function addPhotoDocFiles(files) {
  const images = [...files].filter((file) => file.type.startsWith('image/'));
  if (!images.length) { photoDocStatus.textContent = 'Please choose image files.'; return; }
  photoDocPages.push(...images.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), rotation: 0 })));
  photoDocPages.sort(naturalSort);
  renderPhotoDoc();
  photoDocStatus.textContent = `${images.length} photo${images.length === 1 ? '' : 's'} added and sorted.`;
}

function renderPhotoDoc() {
  photoDocList.innerHTML = '';
  photoDocPages.forEach((page, index) => {
    const card = document.createElement('li');
    card.className = 'page-card'; card.draggable = true; card.dataset.id = page.id;
    card.innerHTML = `<div class="thumb"><img src="${page.url}" alt="Photo ${index + 1} preview" style="transform:rotate(${page.rotation}deg)${page.rotation % 180 ? ' scale(.7)' : ''}"></div><div class="card-meta"><span class="page-number">${index + 1}</span><span class="filename" title="${page.file.name}">${page.file.name}</span></div><button class="rotate" type="button" aria-label="Rotate ${page.file.name}">↻</button><button class="remove" type="button" aria-label="Remove ${page.file.name}">×</button>`;
    card.addEventListener('dragstart', () => { photoDocDraggedId = page.id; card.classList.add('drag-source'); });
    card.addEventListener('dragend', () => { photoDocDraggedId = null; photoDocList.querySelectorAll('.page-card').forEach((c) => c.classList.remove('drag-source', 'drag-over')); });
    card.addEventListener('dragover', (event) => { event.preventDefault(); if (photoDocDraggedId !== page.id) card.classList.add('drag-over'); });
    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
    card.addEventListener('drop', (event) => { event.preventDefault(); movePhotoDocPage(photoDocDraggedId, page.id); });
    card.querySelector('.remove').addEventListener('click', () => removePhotoDocPage(page.id));
    card.querySelector('.rotate').addEventListener('click', (e) => { e.stopPropagation(); page.rotation = (page.rotation + 90) % 360; renderPhotoDoc(); });
    photoDocList.append(card);
  });
  $('#photoDocCount').textContent = `${photoDocPages.length} photo${photoDocPages.length === 1 ? '' : 's'}`;
  photoDocArea.hidden = photoDocPages.length === 0;
  photoDocDrop.hidden = photoDocPages.length > 0;
  photoDocButton.disabled = photoDocPages.length === 0;
}

function movePhotoDocPage(fromId, toId) {
  const from = photoDocPages.findIndex((p) => p.id === fromId);
  const to = photoDocPages.findIndex((p) => p.id === toId);
  if (from < 0 || to < 0 || from === to) return;
  photoDocPages.splice(to, 0, photoDocPages.splice(from, 1)[0]);
  renderPhotoDoc();
}

function removePhotoDocPage(id) {
  const page = photoDocPages.find((p) => p.id === id);
  if (page) URL.revokeObjectURL(page.url);
  photoDocPages = photoDocPages.filter((p) => p.id !== id);
  renderPhotoDoc();
}

async function photoToJpegBytes(file, rotation = 0) {
  const bitmap = await createImageBitmap(file);
  const turn = rotation % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = turn ? bitmap.height : bitmap.width;
  canvas.height = turn ? bitmap.width : bitmap.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

async function makePhotoDocx() {
  if (!photoDocPages.length || !window.JSZip) {
    photoDocStatus.textContent = 'ZIP library could not load. Check your internet connection and try again.';
    return;
  }
  photoDocButton.disabled = true;
  photoDocStatus.textContent = 'Building your Word document…';
  try {
    const zip = new window.JSZip();
    const size = $('#photoDocSize').value;
    const orientation = $('#photoDocOrientation').value;
    const ordered = $('#photoDocReverseOut').checked ? [...photoDocPages].reverse() : photoDocPages;

    // Page dimensions in twips (1 inch = 1440 twips)
    let pageW = size === 'letter' ? 12240 : 11906;
    let pageH = size === 'letter' ? 15840 : 16838;
    if (orientation === 'landscape') [pageW, pageH] = [pageH, pageW];
    const margin = 720; // 0.5 inch
    const maxW = (pageW - margin * 2) * 635; // twips -> EMUs
    const maxH = (pageH - margin * 2) * 635;

    const rels = [];
    const paragraphs = [];

    for (let i = 0; i < ordered.length; i++) {
      photoDocStatus.textContent = `Processing photo ${i + 1} / ${ordered.length}…`;
      const { bytes, width, height } = await photoToJpegBytes(ordered[i].file, ordered[i].rotation);
      const id = i + 1;
      const rId = `rId${id}`;
      zip.file(`word/media/image${id}.jpg`, bytes);
      rels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${id}.jpg"/>`);

      const ratio = Math.min(maxW / width, maxH / height);
      const cx = Math.round(width * ratio);
      const cy = Math.round(height * ratio);

      paragraphs.push(
        `<w:p>` +
          `<w:pPr>${i > 0 ? '<w:pageBreakBefore/>' : ''}<w:jc w:val="center"/></w:pPr>` +
          `<w:r><w:drawing>` +
            `<wp:inline distT="0" distB="0" distL="0" distR="0">` +
              `<wp:extent cx="${cx}" cy="${cy}"/>` +
              `<wp:docPr id="${id}" name="Photo ${id}"/>` +
              `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
                `<pic:pic>` +
                  `<pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.jpg"/><pic:cNvPicPr/></pic:nvPicPr>` +
                  `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
                  `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
                `</pic:pic>` +
              `</a:graphicData></a:graphic>` +
            `</wp:inline>` +
          `</w:drawing></w:r>` +
        `</w:p>`
      );
    }

    zip.file('[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Default Extension="jpg" ContentType="image/jpeg"/>` +
        `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
      `</Types>`
    );

    zip.file('_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
      `</Relationships>`
    );

    zip.file('word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`
    );

    zip.file('word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
        `<w:body>` +
          paragraphs.join('') +
          `<w:sectPr>` +
            `<w:pgSz w:w="${pageW}" w:h="${pageH}"${orientation === 'landscape' ? ' w:orient="landscape"' : ''}/>` +
            `<w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/>` +
          `</w:sectPr>` +
        `</w:body>` +
      `</w:document>`
    );

    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'photos.docx';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    photoDocStatus.textContent = `Done — ${ordered.length} photo${ordered.length === 1 ? '' : 's'} saved to photos.docx (${formatBytes(blob.size)}).`;
  } catch (error) {
    console.error(error);
    photoDocStatus.textContent = 'Something went wrong while making the Word document. Please try again.';
  } finally {
    photoDocButton.disabled = photoDocPages.length === 0;
  }
}

$('#photoDocBrowse').addEventListener('click', (e) => { e.stopPropagation(); photoDocInput.click(); });
$('#photoDocAddMore').addEventListener('click', () => photoDocInput.click());
photoDocInput.addEventListener('change', (e) => { addPhotoDocFiles(e.target.files); photoDocInput.value = ''; });
photoDocDrop.addEventListener('click', () => photoDocInput.click());
photoDocDrop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') photoDocInput.click(); });
['dragenter', 'dragover'].forEach((t) => photoDocDrop.addEventListener(t, (e) => { e.preventDefault(); photoDocDrop.classList.add('dragging'); }));
['dragleave', 'drop'].forEach((t) => photoDocDrop.addEventListener(t, (e) => { e.preventDefault(); photoDocDrop.classList.remove('dragging'); }));
photoDocDrop.addEventListener('drop', (e) => addPhotoDocFiles(e.dataTransfer.files));
$('#photoDocSort').addEventListener('click', () => { photoDocPages.sort(naturalSort); renderPhotoDoc(); photoDocStatus.textContent = 'Photos sorted by filename.'; });
$('#photoDocReverse').addEventListener('click', () => { photoDocPages.reverse(); renderPhotoDoc(); photoDocStatus.textContent = 'Photo order reversed.'; });
$('#photoDocClear').addEventListener('click', () => { photoDocPages.forEach((p) => URL.revokeObjectURL(p.url)); photoDocPages = []; renderPhotoDoc(); photoDocStatus.textContent = 'All photos cleared.'; });
photoDocButton.addEventListener('click', makePhotoDocx);

// ---------- Cover Page Generator ----------
const BRAC_LOGO_DATA_URL = "data:image/png;base64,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";
const coverSingle = $('#coverSingle');
const coverGroupEl = $('#coverGroup');
const coverMembersList = $('#coverMembersList');
const coverButton = $('#coverButton');
const coverStatus = $('#coverStatus');
let coverMembers = [];

function addCoverMember() {
  coverMembers.push({ uid: crypto.randomUUID(), name: '', id: '' });
  renderCoverMembers();
}
function removeCoverMember(uid) {
  coverMembers = coverMembers.filter((m) => m.uid !== uid);
  renderCoverMembers();
}
function renderCoverMembers() {
  coverMembersList.innerHTML = '';
  const frag = document.createDocumentFragment();
  coverMembers.forEach((m, i) => {
    const li = document.createElement('li');
    li.className = 'cover-member-row';
    li.innerHTML = `<span class="merge-num">${i + 1}</span><input type="text" class="member-name" placeholder="Name" /><input type="text" class="member-id" placeholder="ID" /><button class="merge-remove" type="button" aria-label="Remove member">×</button>`;
    li.querySelector('.member-name').value = m.name;
    li.querySelector('.member-id').value = m.id;
    li.querySelector('.member-name').addEventListener('input', (e) => { m.name = e.target.value; });
    li.querySelector('.member-id').addEventListener('input', (e) => { m.id = e.target.value; });
    li.querySelector('.merge-remove').addEventListener('click', () => removeCoverMember(m.uid));
    frag.append(li);
  });
  coverMembersList.append(frag);
}

document.querySelectorAll('input[name="coverMode"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    const isGroup = $('input[name="coverMode"]:checked').value === 'group';
    coverSingle.hidden = isGroup;
    coverGroupEl.hidden = !isGroup;
    if (isGroup && !coverMembers.length) addCoverMember();
  });
});
$('#coverAddMember').addEventListener('click', addCoverMember);

// Draws the BRAC University logo (embedded as base64 PNG) centered at (cx, cy).
function drawCoverLogo(doc, cx, cy, width) {
  const ratio = 428 / 467; // source image aspect ratio (h / w)
  const height = width * ratio;
  doc.addImage(BRAC_LOGO_DATA_URL, 'PNG', cx - width / 2, cy - height / 2, width, height);
  return height;
}

function coverVal(id) { return $(id).value.trim(); }

// Lays out the whole cover page starting at startY. When draw is false, every
// actual mark (text/line/image) is skipped but y still advances exactly as it
// would for real — so calling this once with draw:false measures the total
// content height, and a second call with draw:true at a centered startY
// renders it for real, vertically centered on the page.
function layoutCoverPage(doc, fields, startY, draw) {
  const W = doc.internal.pageSize.getWidth();
  const cx = W / 2;
  const marginX = 85;
  let y = startY;
  let any = false;
  const { uni, dept, docType, title, code, assignNum, facName, facInitial, date, mode, name, id, section, members } = fields;

  const text = (s, opts) => { if (draw) doc.text(s, cx, y, { align: 'center', ...opts }); };
  const hr = () => { if (draw) { doc.setDrawColor(26, 82, 118); doc.setLineWidth(1); doc.line(marginX, y, W - marginX, y); } };

  if (uni) {
    const logoWidth = 110;
    const logoHeight = draw ? drawCoverLogo(doc, cx, y, logoWidth) : logoWidth * (428 / 467);
    y += logoHeight / 2 + 22;
    doc.setFont('times', 'bold'); doc.setFontSize(21); doc.setTextColor(20, 60, 90);
    text(uni); y += 22;
    any = true;
  }
  if (dept) {
    doc.setFont('times', 'normal'); doc.setFontSize(12.5); doc.setTextColor(46, 110, 150);
    text(`Dept- ${dept}`); y += 18;
    any = true;
  }
  if (uni || dept) {
    y += 10;
    hr();
    y += 40;
  }

  if (docType) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(130, 130, 130);
    text(docType.toUpperCase()); y += 26;
    any = true;
  }
  if (title) {
    doc.setFont('times', 'bold'); doc.setFontSize(26); doc.setTextColor(20, 60, 90);
    const lines = doc.splitTextToSize(title, W - 150);
    lines.forEach((l) => { text(l); y += 30; });
    any = true;
  }
  if (code) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(46, 110, 150);
    text(code); y += 24;
    any = true;
  }
  if (title || code || docType) {
    y += 16;
    hr();
    y += 40;
  }

  const hasSubmitter = mode === 'group' ? members.length > 0 : Boolean(name || id || section);
  if (hasSubmitter) {
    doc.setFont('times', 'italic'); doc.setFontSize(11); doc.setTextColor(90, 90, 90);
    text(mode === 'group' ? 'Submitted By (Group)' : 'Submitted By'); y += 20;

    if (mode === 'group') {
      members.forEach((m) => {
        doc.setFont('times', 'bold'); doc.setFontSize(13.5); doc.setTextColor(20, 20, 20);
        const line = [m.name.trim(), m.id.trim() ? `ID: ${m.id.trim()}` : ''].filter(Boolean).join('   ·   ');
        text(line); y += 18;
      });
    } else {
      if (name) { doc.setFont('times', 'bold'); doc.setFontSize(16); doc.setTextColor(20, 20, 20); text(name); y += 19; }
      if (id) { doc.setFont('times', 'normal'); doc.setFontSize(12); doc.setTextColor(60, 60, 60); text(`ID: ${id}`); y += 16; }
      if (section) { doc.setFont('times', 'normal'); doc.setFontSize(12); doc.setTextColor(60, 60, 60); text(`Section: ${section}`); y += 16; }
    }
    y += 20;
    any = true;
  }

  if (facName || facInitial) {
    doc.setFont('times', 'italic'); doc.setFontSize(11); doc.setTextColor(90, 90, 90);
    text('Submitted To'); y += 18;
    doc.setFont('times', 'normal'); doc.setFontSize(13); doc.setTextColor(20, 20, 20);
    const facLine = [facName, facInitial ? `(${facInitial})` : ''].filter(Boolean).join(' ');
    text(facLine); y += 24;
    any = true;
  }

  if (assignNum) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11.5); doc.setTextColor(60, 60, 60);
    text(assignNum); y += 20;
    any = true;
  }

  if (date) {
    doc.setFont('times', 'italic'); doc.setFontSize(11); doc.setTextColor(90, 90, 90);
    text(date); y += 20;
    any = true;
  }

  return { endY: y, any };
}

async function makeCoverPage() {
  if (!window.jspdf) { coverStatus.textContent = 'PDF library could not load. Check your internet connection and try again.'; return; }
  coverButton.disabled = true; coverStatus.textContent = 'Building your cover page…';
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const H = doc.internal.pageSize.getHeight();

    const mode = $('input[name="coverMode"]:checked').value;
    const fields = {
      uni: coverVal('#coverUni'),
      dept: coverVal('#coverDept'),
      docType: coverVal('#coverDocType'),
      title: coverVal('#coverTitle'),
      code: coverVal('#coverCode'),
      assignNum: coverVal('#coverAssignNum'),
      facName: coverVal('#coverFacName'),
      facInitial: coverVal('#coverFacInitial'),
      date: coverVal('#coverDate'),
      mode,
      name: coverVal('#coverName'),
      id: coverVal('#coverId'),
      section: coverVal('#coverSection'),
      members: mode === 'group' ? coverMembers.filter((m) => m.name.trim() || m.id.trim()) : [],
    };

    // Pass 1: measure the content height without drawing anything.
    const { endY: measuredEnd, any } = layoutCoverPage(doc, fields, 0, false);

    if (!any) {
      coverStatus.textContent = 'Fill in at least one field first — an all-blank page has nothing to show.';
      return;
    }

    // Pass 2: draw for real, starting far enough down that the whole block
    // sits vertically centered on the page (with a sensible minimum top margin).
    const contentHeight = measuredEnd;
    const startY = Math.max(70, (H - contentHeight) / 2);
    layoutCoverPage(doc, fields, startY, true);

    doc.save('cover-page.pdf');
    coverStatus.textContent = 'Done — cover-page.pdf downloaded.';
  } catch (error) {
    console.error(error);
    coverStatus.textContent = 'Something went wrong while making the cover page. Please try again.';
  } finally {
    coverButton.disabled = false;
  }
}

coverButton.addEventListener('click', makeCoverPage);

// ---------- Split a PDF ----------
const splitPdfInput = $('#splitPdfInput');
const splitChoosePdfButton = $('#splitChoosePdfButton');
const splitPdfFileName = $('#splitPdfFileName');
const splitArea = $('#splitArea');
const splitPageCountEl = $('#splitPageCount');
const splitAddRangeButton = $('#splitAddRange');
const splitRangeList = $('#splitRangeList');
const splitButton = $('#splitButton');
const splitStatus = $('#splitStatus');
const splitResultsList = $('#splitResultsList');
const splitPreviewWrap = $('#splitPreviewWrap');
const splitPdfPreview = $('#splitPdfPreview');
const splitTogglePreview = $('#splitTogglePreview');

let splitSelectedFile = null;
let splitTotalPages = 0;
let splitRanges = [];
let splitResults = []; // { name, url, pageCount } from the last successful split, kept so we can revoke their object URLs later
let splitPreviewUrl = null;

function addSplitRange(start, end) {
  splitRanges.push({ id: crypto.randomUUID(), start, end });
  renderSplitRanges();
}

function renderSplitRanges() {
  splitRangeList.innerHTML = '';
  splitRanges.forEach((range, index) => {
    const row = document.createElement('li');
    row.className = 'split-range-row';
    row.innerHTML = `<span class="split-num">PDF ${index + 1}</span>
      <label>from <input type="number" class="split-start" min="1" max="${splitTotalPages}" value="${range.start}"></label>
      <label>to <input type="number" class="split-end" min="1" max="${splitTotalPages}" placeholder="last page" value="${range.end ?? ''}"></label>
      <button class="split-range-remove" type="button" aria-label="Remove this range">×</button>`;
    row.querySelector('.split-start').addEventListener('input', (e) => { range.start = Number(e.target.value) || 1; });
    row.querySelector('.split-end').addEventListener('input', (e) => { range.end = e.target.value ? Number(e.target.value) : null; });
    const removeBtn = row.querySelector('.split-range-remove');
    removeBtn.disabled = splitRanges.length === 1;
    removeBtn.addEventListener('click', () => { splitRanges = splitRanges.filter((r) => r.id !== range.id); renderSplitRanges(); });
    splitRangeList.append(row);
  });
}

function clearSplitResults() {
  splitResults.forEach((r) => URL.revokeObjectURL(r.url));
  splitResults = [];
  splitResultsList.innerHTML = '';
  splitResultsList.hidden = true;
}

splitChoosePdfButton.addEventListener('click', () => splitPdfInput.click());
splitPdfInput.addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  if (!window.PDFLib) { splitStatus.textContent = 'PDF library could not load. Check your internet connection and try again.'; return; }
  splitStatus.textContent = 'Reading PDF…';
  try {
    const { PDFDocument } = window.PDFLib;
    const bytes = await file.arrayBuffer();
    const srcDoc = await PDFDocument.load(bytes);
    splitSelectedFile = file;
    splitTotalPages = srcDoc.getPageCount();
    splitPdfFileName.textContent = file.name;
    splitPageCountEl.textContent = `${splitTotalPages} page${splitTotalPages === 1 ? '' : 's'}`;
    splitRanges = [{ id: crypto.randomUUID(), start: 1, end: null }];
    renderSplitRanges();
    clearSplitResults();

    if (splitPreviewUrl) URL.revokeObjectURL(splitPreviewUrl);
    splitPreviewUrl = URL.createObjectURL(file);
    splitPdfPreview.src = splitPreviewUrl;
    splitPreviewWrap.hidden = false;
    splitPdfPreview.hidden = false;
    splitTogglePreview.textContent = 'hide preview';

    splitArea.hidden = false;
    splitButton.disabled = false;
    splitStatus.textContent = '';
  } catch (error) {
    console.error(error);
    splitStatus.textContent = 'Could not read that PDF. Please try a different file.';
  }
});

splitTogglePreview.addEventListener('click', () => {
  const nowHidden = !splitPdfPreview.hidden;
  splitPdfPreview.hidden = nowHidden;
  splitTogglePreview.textContent = nowHidden ? 'show preview' : 'hide preview';
});

splitAddRangeButton.addEventListener('click', () => {
  const last = splitRanges[splitRanges.length - 1];
  const nextStart = last ? (last.end ?? last.start) + 1 : 1;
  addSplitRange(Math.min(nextStart, splitTotalPages || 1), null);
});

splitButton.addEventListener('click', async () => {
  if (!splitSelectedFile || !window.PDFLib || !splitTotalPages) return;

  // validate every range before touching the PDF
  for (let i = 0; i < splitRanges.length; i++) {
    const { start, end } = splitRanges[i];
    const resolvedEnd = end ?? splitTotalPages;
    if (!start || start < 1 || start > splitTotalPages) { splitStatus.textContent = `PDF ${i + 1}: start page must be between 1 and ${splitTotalPages}.`; return; }
    if (resolvedEnd < start || resolvedEnd > splitTotalPages) { splitStatus.textContent = `PDF ${i + 1}: end page must be between ${start} and ${splitTotalPages}.`; return; }
  }

  splitButton.disabled = true;
  splitStatus.textContent = 'Splitting your PDF…';
  clearSplitResults();
  try {
    const { PDFDocument } = window.PDFLib;
    const bytes = await splitSelectedFile.arrayBuffer();
    const srcDoc = await PDFDocument.load(bytes);
    const baseName = splitSelectedFile.name.replace(/\.pdf$/i, '');
    const newResults = [];

    for (let i = 0; i < splitRanges.length; i++) {
      const { start, end } = splitRanges[i];
      const resolvedEnd = end ?? splitTotalPages;
      const indices = [];
      for (let p = start - 1; p <= resolvedEnd - 1; p++) indices.push(p);

      const newDoc = await PDFDocument.create();
      const copiedPages = await newDoc.copyPages(srcDoc, indices);
      copiedPages.forEach((page) => newDoc.addPage(page));
      const outBytes = await newDoc.save({ useObjectStreams: true });
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      newResults.push({ name: `${baseName}-part${i + 1}-p${start}-${resolvedEnd}.pdf`, url, pageCount: indices.length });
    }

    splitResults = newResults;
    renderSplitResults();
    splitStatus.textContent = `Done — ${splitResults.length} PDF${splitResults.length === 1 ? '' : 's'} generated. The original file is untouched.`;
  } catch (error) {
    console.error(error);
    splitStatus.textContent = 'Something went wrong while splitting the PDF. Please try again.';
  } finally {
    splitButton.disabled = false;
  }
});

function renderSplitResults() {
  splitResultsList.innerHTML = '';
  splitResults.forEach((result, index) => {
    const row = document.createElement('li');
    row.className = 'split-result-row';
    row.innerHTML = `<span class="split-num">PDF ${index + 1}</span>
      <span class="split-result-name" title="${result.name}">${result.name}</span>
      <span class="split-result-meta">${result.pageCount} page${result.pageCount === 1 ? '' : 's'}</span>
      <span class="split-result-actions">
        <button type="button" class="split-preview">Preview</button>
        <button type="button" class="split-download">Download</button>
      </span>`;
    row.querySelector('.split-preview').addEventListener('click', () => window.open(result.url, '_blank', 'noopener'));
    row.querySelector('.split-download').addEventListener('click', () => {
      const link = document.createElement('a');
      link.href = result.url; link.download = result.name;
      document.body.append(link); link.click(); link.remove();
    });
    splitResultsList.append(row);
  });
  splitResultsList.hidden = splitResults.length === 0;
}