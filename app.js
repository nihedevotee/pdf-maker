(() => {
  "use strict";
  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  const $ = (selector, root = document) => root.querySelector(selector);
  const state = { doc: null, image: null, images: [], dragIndex: -1 };

  function setStatus(id, message, kind = "") {
    const node = document.getElementById(id);
    node.textContent = message;
    node.className = "status" + (kind ? " " + kind : "");
  }
  function safeBaseName(value, fallback) {
    const result = (value || fallback).trim().replace(/\.pdf$/i, "").replace(/[^a-z0-9 _-]/gi, "").replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 80);
    return result || fallback;
  }
  function setPdf(kind, file) {
    if (!file) return;
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
      setStatus(kind === "doc" ? "docStatus" : "imageStatus", "Choose a PDF file to continue.", "error");
      return;
    }
    state[kind] = file;
    const name = kind === "doc" ? "docName" : "imageName";
    const meta = kind === "doc" ? "docMeta" : "imageMeta";
    const button = kind === "doc" ? "convertDoc" : "convertImage";
    document.getElementById(name).textContent = file.name;
    document.getElementById(meta).textContent = (file.size / 1024 / 1024).toFixed(2) + " MB · ready to process";
    document.querySelector('[data-clear="' + kind + '"]').hidden = false;
    document.getElementById(button).disabled = false;
    setStatus(kind === "doc" ? "docStatus" : "imageStatus", "");
  }
  function attachDrop(zone, input, onFiles) {
    zone.addEventListener("click", event => { if (!event.target.closest("button")) input.click(); });
    zone.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); input.click(); } });
    ["dragenter", "dragover"].forEach(name => zone.addEventListener(name, event => { event.preventDefault(); zone.classList.add("dragging"); }));
    ["dragleave", "drop"].forEach(name => zone.addEventListener(name, event => { event.preventDefault(); zone.classList.remove("dragging"); }));
    zone.addEventListener("drop", event => onFiles(Array.from(event.dataTransfer.files)));
    input.addEventListener("change", () => { onFiles(Array.from(input.files)); input.value = ""; });
  }
  attachDrop($('[data-drop="doc"]'), $("#docFile"), files => { if (files[0]) setPdf("doc", files[0]); });
  attachDrop($('[data-drop="image"]'), $("#imagePdfFile"), files => { if (files[0]) setPdf("image", files[0]); });
  attachDrop($('[data-drop="imgpdf"]'), $("#imagesFile"), addImages);
  document.querySelectorAll("[data-browse]").forEach(button => button.addEventListener("click", () => document.getElementById(button.dataset.browse === "doc" ? "docFile" : button.dataset.browse === "image" ? "imagePdfFile" : "imagesFile").click()));
  document.querySelectorAll("[data-clear]").forEach(button => button.addEventListener("click", () => {
    const kind = button.dataset.clear; state[kind] = null;
    document.getElementById(kind === "doc" ? "docName" : "imageName").textContent = "No file selected";
    document.getElementById(kind === "doc" ? "docMeta" : "imageMeta").textContent = "Choose a PDF to begin";
    document.getElementById(kind === "doc" ? "convertDoc" : "convertImage").disabled = true;
    button.hidden = true; setStatus(kind === "doc" ? "docStatus" : "imageStatus", "");
  }));

  document.querySelectorAll(".tool-tab").forEach((tab, index, tabs) => {
    tab.addEventListener("click", () => activateTab(tab));
    tab.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      activateTab(tabs[next]); tabs[next].focus();
    });
  });
  function activateTab(tab) {
    document.querySelectorAll(".tool-tab").forEach(item => {
      const active = item === tab; item.classList.toggle("active", active); item.setAttribute("aria-selected", String(active)); item.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(item.dataset.panel); panel.hidden = !active; panel.classList.toggle("active", active);
    });
  }
  document.querySelectorAll(".tool-tab").forEach((tab, i) => tab.tabIndex = i === 0 ? 0 : -1);

  $("#convertDoc").addEventListener("click", async () => {
    if (!state.doc) return;
    const button = $("#convertDoc"); button.disabled = true; setStatus("docStatus", "Reading PDF pages…");
    try {
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await state.doc.arrayBuffer()) }).promise;
      const paragraphs = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        setStatus("docStatus", "Extracting text · page " + pageNumber + " of " + pdf.numPages);
        const page = await pdf.getPage(pageNumber);
        const textContent = await page.getTextContent();
        const lines = []; let current = ""; let priorY = null;
        for (const item of textContent.items) {
          if (!item.str) continue;
          const y = item.transform ? item.transform[5] : null;
          if (priorY !== null && y !== null && Math.abs(y - priorY) > 3 && current.trim()) { lines.push(current.trim()); current = ""; }
          current += (current && !/\s$/.test(current) ? " " : "") + item.str;
          priorY = y;
        }
        if (current.trim()) lines.push(current.trim());
        paragraphs.push(new docx.Paragraph({ children: [new docx.TextRun(lines.join("\n") || "[No selectable text on this page]")] }));
        if (pageNumber < pdf.numPages) paragraphs.push(new docx.Paragraph({ children: [new docx.TextRun("")], pageBreakBefore: true }));
      }
      const documentFile = new docx.Document({ sections: [{ properties: {}, children: paragraphs }] });
      const blob = await docx.Packer.toBlob(documentFile);
      downloadBlob(blob, safeBaseName($("#docTitle").value || state.doc.name, "converted-document") + ".docx");
      setStatus("docStatus", "Done · " + pdf.numPages + " page" + (pdf.numPages === 1 ? "" : "s") + " exported to DOCX.", "success");
    } catch (error) {
      console.error(error); setStatus("docStatus", "Could not convert this PDF. Try another file or a smaller document.", "error");
    } finally { button.disabled = false; }
  });

  $("#convertImage").addEventListener("click", async () => {
    if (!state.image) return;
    const button = $("#convertImage"); button.disabled = true;
    const zip = new JSZip();
    try {
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await state.image.arrayBuffer()) }).promise;
      const scale = Number($("#imageScale").value);
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        setStatus("imageStatus", "Rendering page " + pageNumber + " of " + pdf.numPages + "…");
        const page = await pdf.getPage(pageNumber); const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas"); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext("2d", { alpha: false }), viewport }).promise;
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("PNG export failed");
        zip.file("page-" + String(pageNumber).padStart(3, "0") + ".png", blob);
        canvas.width = 0; canvas.height = 0;
      }
      setStatus("imageStatus", "Preparing ZIP…");
      const archive = await zip.generateAsync({ type: "blob" });
      downloadBlob(archive, safeBaseName(state.image.name, "pdf-pages") + "-png.zip");
      setStatus("imageStatus", "Done · " + pdf.numPages + " PNG page" + (pdf.numPages === 1 ? "" : "s") + " exported.", "success");
    } catch (error) {
      console.error(error); setStatus("imageStatus", "Could not render this PDF. Try a smaller file or lower image quality.", "error");
    } finally { button.disabled = false; }
  });

  function addImages(files) {
    const accepted = files.filter(file => file.type.startsWith("image/"));
    state.images.push(...accepted);
    renderImageQueue();
    if (files.length && !accepted.length) setStatus("imgPdfStatus", "Choose image files to build a PDF.", "error");
    else setStatus("imgPdfStatus", "");
  }
  function renderImageQueue() {
    const queue = $("#imageQueue"); queue.replaceChildren();
    $("#queueCount").textContent = state.images.length + " file" + (state.images.length === 1 ? "" : "s");
    $("#imagesToPdf").disabled = !state.images.length;
    if (!state.images.length) { const empty = document.createElement("li"); empty.className = "queue-empty"; empty.textContent = "Your selected images will appear here."; queue.append(empty); return; }
    state.images.forEach((file, index) => {
      const row = document.createElement("li"); row.className = "queue-item"; row.draggable = true; row.dataset.index = index;
      const image = document.createElement("img"); image.alt = ""; image.src = URL.createObjectURL(file); image.onload = () => URL.revokeObjectURL(image.src);
      const name = document.createElement("span"); name.textContent = file.name; name.title = file.name;
      const remove = document.createElement("button"); remove.type = "button"; remove.setAttribute("aria-label", "Remove " + file.name); remove.textContent = "×";
      remove.addEventListener("click", () => { state.images.splice(index, 1); renderImageQueue(); });
      row.append(image, name, remove);
      row.addEventListener("dragstart", () => { state.dragIndex = index; row.classList.add("dragging"); });
      row.addEventListener("dragend", () => row.classList.remove("dragging"));
      row.addEventListener("dragover", event => event.preventDefault());
      row.addEventListener("drop", event => { event.preventDefault(); const from = state.dragIndex; if (from < 0 || from === index) return; const [picked] = state.images.splice(from, 1); state.images.splice(index, 0, picked); state.dragIndex = -1; renderImageQueue(); });
      queue.append(row);
    });
  }
  $("#imagesToPdf").addEventListener("click", async () => {
    if (!state.images.length) return;
    const button = $("#imagesToPdf"); button.disabled = true;
    try {
      const format = $("#pageFormat").value; const orientation = $("#pageOrientation").value;
      const pdf = new jspdf.jsPDF({ orientation, unit: "pt", format: format === "auto" ? "a4" : format });
      for (let i = 0; i < state.images.length; i++) {
        setStatus("imgPdfStatus", "Placing image " + (i + 1) + " of " + state.images.length + "…");
        const file = state.images[i]; const dataUrl = await readDataUrl(file);
        const info = await imageDimensions(dataUrl);
        if (format === "auto") {
          const w = info.width; const h = info.height;
          const custom = new jspdf.jsPDF({ orientation: w > h ? "landscape" : "portrait", unit: "pt", format: [w, h] });
          custom.addImage(dataUrl, info.type, 0, 0, w, h);
          if (i === 0) { pdf.deletePage(1); }
          // Auto-size output is assembled below so each page follows source dimensions.
          if (i === 0) state.autoPdf = custom;
          else { state.autoPdf.addPage([w, h], w > h ? "landscape" : "portrait"); state.autoPdf.addImage(dataUrl, info.type, 0, 0, w, h); }
          continue;
        }
        const pageW = pdf.internal.pageSize.getWidth(), pageH = pdf.internal.pageSize.getHeight();
        if (i > 0) pdf.addPage();
        const ratio = Math.min(pageW / info.width, pageH / info.height);
        const w = info.width * ratio, h = info.height * ratio;
        pdf.addImage(dataUrl, info.type, (pageW - w) / 2, (pageH - h) / 2, w, h);
      }
      const output = format === "auto" ? state.autoPdf : pdf;
      delete state.autoPdf;
      output.save("images-to-pdf.pdf");
      setStatus("imgPdfStatus", "Done · " + state.images.length + " image" + (state.images.length === 1 ? "" : "s") + " added in queue order.", "success");
    } catch (error) {
      console.error(error); delete state.autoPdf; setStatus("imgPdfStatus", "Could not build the PDF. Check that each image can be opened by your browser.", "error");
    } finally { button.disabled = false; }
  });
  function readDataUrl(file) { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); }); }
  function imageDimensions(src) {
    return new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight, type: src.startsWith("data:image/png") ? "PNG" : src.startsWith("data:image/webp") ? "WEBP" : "JPEG" }); image.onerror = reject; image.src = src; });
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = name; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const dateInput = $("#coverDate"); dateInput.value = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "long", day: "numeric" }).format(new Date());
  const coverFields = [["coverInstitution", "previewInstitution", "INSTITUTION", true], ["coverTitle", "previewTitle", "Document title", false], ["coverCourse", "previewCourse", "Course or department", false], ["coverAuthor", "previewAuthor", "Prepared by", false], ["coverDate", "previewDate", "", false]];
  coverFields.forEach(([inputId, previewId, fallback, upper]) => {
    const input = document.getElementById(inputId), preview = document.getElementById(previewId);
    const update = () => { const value = input.value.trim() || fallback; preview.textContent = upper ? value.toLocaleUpperCase() : value; };
    input.addEventListener("input", update); update();
  });
  $("#makeCover").addEventListener("click", () => {
    try {
      const format = $("#coverFormat").value;
      const pdf = new jspdf.jsPDF({ orientation: "portrait", unit: "mm", format });
      const width = pdf.internal.pageSize.getWidth(), height = pdf.internal.pageSize.getHeight();
      pdf.setFillColor(250, 250, 249); pdf.rect(0, 0, width, height, "F");
      pdf.setDrawColor(210, 42, 60); pdf.setLineWidth(1.2); pdf.line(24, 25, width - 24, 25);
      const institution = $("#coverInstitution").value.trim(), title = $("#coverTitle").value.trim(), course = $("#coverCourse").value.trim(), author = $("#coverAuthor").value.trim(), instructor = $("#coverInstructor").value.trim(), date = $("#coverDate").value.trim();
      let y = 52;
      pdf.setTextColor(65, 67, 72); pdf.setFont("helvetica", "bold"); pdf.setFontSize(13);
      if (institution) { pdf.text(institution, width / 2, y, { align: "center", maxWidth: width - 48 }); y += 42; }
      pdf.setTextColor(18, 19, 22); pdf.setFontSize(25);
      const titleLines = pdf.splitTextToSize(title || "Document title", width - 46);
      pdf.text(titleLines, width / 2, y, { align: "center" }); y += titleLines.length * 11 + 8;
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(13); pdf.setTextColor(90, 92, 96);
      if (course) { pdf.text(course, width / 2, y, { align: "center", maxWidth: width - 48 }); y += 10; }
      const bottom = height - 55; pdf.setTextColor(42, 43, 46); pdf.setFontSize(11);
      if (author) pdf.text("Prepared by  " + author, width / 2, bottom, { align: "center", maxWidth: width - 48 });
      if (instructor) pdf.text("Submitted to  " + instructor, width / 2, bottom + 9, { align: "center", maxWidth: width - 48 });
      if (date) pdf.text(date, width / 2, height - 27, { align: "center" });
      pdf.setDrawColor(195, 197, 200); pdf.setLineWidth(.35); pdf.line(24, height - 18, width - 24, height - 18);
      pdf.save(safeBaseName(title, "cover-page") + "-cover.pdf");
      setStatus("coverStatus", "Your cover page PDF is ready.", "success");
    } catch (error) { console.error(error); setStatus("coverStatus", "Could not create the cover page. Please try again.", "error"); }
  });

  const video = $("#heroVideo"), toggle = $("#videoToggle"), heroContent = $("#heroContent");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const hero = $(".hero");
  let introRevealed = false;
  function revealHero() {
    if (introRevealed) return;
    introRevealed = true;
    heroContent.classList.remove("intro-pending");
    heroContent.classList.add("intro-enter");
  }
  function beginIntro() {
    if (reduceMotion.matches) {
      video.pause(); video.hidden = true; toggle.disabled = true;
      toggle.innerHTML = '<span>Reduced motion</span>';
      revealHero();
      return;
    }
    introRevealed = false;
    video.hidden = false;
    hero.classList.remove("intro-finished");
    heroContent.classList.remove("intro-enter");
    heroContent.classList.add("intro-pending");
    toggle.disabled = false;
    toggle.setAttribute("aria-pressed", "false");
    toggle.innerHTML = 'Ⅱ <span>Pause motion</span>';
    video.currentTime = 0;
    video.play().catch(() => revealHero());
  }
  video.addEventListener("ended", () => {
    hero.classList.add("intro-finished");
    revealHero();
    toggle.setAttribute("aria-pressed", "true");
    toggle.innerHTML = '↺ <span>Replay intro</span>';
  });
  video.addEventListener("error", () => { video.hidden = true; revealHero(); });
  toggle.addEventListener("click", () => {
    if (video.ended) { beginIntro(); return; }
    if (video.paused) {
      video.play().catch(() => revealHero());
      toggle.setAttribute("aria-pressed", "false");
      toggle.innerHTML = 'Ⅱ <span>Pause motion</span>';
    } else {
      video.pause();
      toggle.setAttribute("aria-pressed", "true");
      toggle.innerHTML = '▶ <span>Resume intro</span>';
    }
  });
  reduceMotion.addEventListener?.("change", beginIntro);
  beginIntro();
})();
