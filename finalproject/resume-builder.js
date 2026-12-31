"use strict";

(() => {
  // This page keeps resume text in memory only; it saves extracted skill names with tracker data.
  const STORAGE_KEY = "signal-search-data-v1";
  // Limit local resume files to 5 MB so reading them does not use excessive memory.
  const MAX_FILE_SIZE = 5 * 1024 * 1024;
  // Keep references to page elements so event handlers can update them.
  const $ = (selector) => document.querySelector(selector);
  const editor = $("#resume-content");
  const fileInput = $("#resume-file");
  const preview = $("#resume-preview");
  const error = $("#resume-error");

  // Show an accessible error message when an action cannot finish.
  function setError(message) {
    error.textContent = message;
    error.classList.remove("hidden");
  }

  // Hide and clear the previous error before starting a new action.
  function clearError() {
    error.textContent = "";
    error.classList.add("hidden");
  }

  // Mirror the editor into the preview using text, not HTML, so resume content stays inert.
  function updatePreview() {
    preview.textContent = editor.value;
  }

  // Load the shared tracker record and reject malformed stored data rather than overwriting it.
  function readTrackerData() {
    let data;
    try {
      data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"jobs":[],"sources":[]}');
    } catch (cause) {
      console.error("Could not read saved job tracker data.", cause);
      throw new Error("Saved tracker data could not be read. Check this browser's storage settings.");
    }
    if (!data || !Array.isArray(data.jobs) || !Array.isArray(data.sources)) {
      throw new Error("Saved tracker data has an unexpected format.");
    }
    return data;
  }

  // Update only the extracted skill labels while preserving jobs and company sources.
  function saveSkills(skills) {
    let data;
    try {
      data = readTrackerData();
    } catch (cause) {
      setError(cause.message);
      return false;
    }
    data.resumeSkills = skills;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (cause) {
      console.error("Could not save resume skill profile.", cause);
      setError("Could not save your skill profile. Check this browser's storage settings.");
      return false;
    }
  }

  // Read selectable text from each page of a PDF; scanned image-only PDFs have no text to extract.
  async function readPdf(file) {
    // Load the PDF reader only if a PDF is opened, so other formats do not need that download.
    if (!window.pdfjsLib) {
      try {
        window.pdfjsLib = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.mjs");
      } catch (cause) {
        console.error("Could not load the PDF reader.", cause);
        throw new Error("PDF support could not load. Check your internet connection, then try again or open a TXT or Markdown file.");
      }
    }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.mjs";
    const pdfDocument = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
      const page = await pdfDocument.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => {
        if (!("str" in item)) return "";
        return `${item.str}${item.hasEOL ? "\n" : " "}`;
      }).join("").trim());
    }
    return pages.join("\n\n");
  }

  // Validate an uploaded file, read it locally, and put its text into the editor.
  async function openResume() {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    clearError();
    $("#resume-file-status").textContent = "";

    // Check both size and extension before reading any file contents.
    if (file.size > MAX_FILE_SIZE) {
      setError("Choose a resume file that is 5 MB or smaller.");
      fileInput.value = "";
      return;
    }
    const extension = file.name.toLowerCase().split(".").pop();
    if (!["pdf", "txt", "md"].includes(extension)) {
      setError("Choose a PDF, TXT, or Markdown (.md) resume.");
      fileInput.value = "";
      return;
    }
    try {
      // Text files can be read directly; PDFs need the PDF reader to extract their text.
      const text = extension === "pdf" ? await readPdf(file) : await file.text();
      if (!text.trim()) {
        setError("No selectable text was found. Scanned or image-only PDFs are not supported.");
        return;
      }
      editor.value = text;
      updatePreview();
      $("#resume-file-status").textContent = `Opened ${file.name}`;
    } catch (cause) {
      console.error("Could not open the selected resume.", cause);
      setError(cause instanceof Error && cause.message.startsWith("PDF support")
        ? cause.message
        : "Could not read this file. Try a text-based PDF, TXT, or Markdown file.");
    } finally {
      // Clear the file input so the same file can be selected again if needed.
      fileInput.value = "";
    }
  }

  // Fill the editor with a blank resume outline; confirm before replacing existing work.
  function loadStarterTemplate() {
    if (editor.value.trim() && !window.confirm("Replace the current resume text with the starter template?")) return;
    editor.value = [
      "YOUR NAME",
      "City, State | email@example.com | (555) 123-4567 | linkedin.com/in/yourname",
      "",
      "PROFESSIONAL SUMMARY",
      "Write 2-3 sentences about your experience, strengths, and career goals.",
      "",
      "SKILLS",
      "",
      "",
      "EXPERIENCE",
      "Job Title — Company | City, State | Month Year – Month Year",
      "• Describe an accomplishment and its impact.",
      "• Add another result using clear, specific details.",
      "",
      "EDUCATION",
      "Degree — School | City, State | Graduation Year"
    ].join("\n");
    updatePreview();
    clearError();
  }

  // Create a downloadable text file from the current editor contents.
  function downloadResume() {
    if (!editor.value.trim()) {
      setError("Add resume content before downloading.");
      return;
    }
    // A temporary object URL lets the browser download a file without uploading it anywhere.
    const blob = new Blob([editor.value], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "resume.txt";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  // Extract skills from the resume's Skills section and save only those labels for job matching.
  function analyzeResume() {
    clearError();
    if (!editor.value.trim()) {
      setError("Add or open resume content before analyzing skills.");
      return;
    }
    const skills = window.CareerMatcher.extractSkills(editor.value);
    if (!skills.length) {
      setError("No skills were found. Add a Skills section and list your skills separated by commas or on separate lines.");
      return;
    }
    if (!saveSkills(skills)) return;
    $("#resume-skill-status").textContent = `${skills.length} ${skills.length === 1 ? "skill" : "skills"} saved on this device. View your matches on the Insights page.`;
  }

  // Keep the preview current and connect each button to its page action.
  editor.addEventListener("input", updatePreview);
  $("#open-resume").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", openResume);
  $("#starter-template").addEventListener("click", loadStarterTemplate);
  $("#download-resume").addEventListener("click", downloadResume);
  $("#print-resume").addEventListener("click", () => window.print());
  $("#analyze-resume").addEventListener("click", analyzeResume);
  updatePreview();

  // Show saved skill counts on return visits without restoring or storing resume text.
  try {
    const skills = readTrackerData().resumeSkills;
    $("#resume-skill-status").textContent = Array.isArray(skills) && skills.length
      ? `${skills.length} saved ${skills.length === 1 ? "skill" : "skills"} currently used for job matches.`
      : "No resume skills saved yet.";
  } catch (cause) {
    setError(cause.message);
  }
})();
