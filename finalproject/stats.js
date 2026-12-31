"use strict";

// Keep status definitions aligned with the main tracker page.
const STORAGE_KEY = "signal-search-data-v1";
const PIPELINE_STATUSES = new Set(["Applied", "Forwarded", "Interviewing", "Offer"]);
const APPLICATION_STATUSES = new Set([...PIPELINE_STATUSES, "Rejected", "Withdrawn"]);
const ADVANCED_STATUSES = new Set(["Interviewing", "Offer"]);
const STATUS_ORDER = ["Saved", "Ready to apply", "Applied", "Forwarded", "Interviewing", "Offer", "Rejected", "Withdrawn"];

const $ = (selector) => document.querySelector(selector);
const resumeFile = $("#resume-file");
let trackerData;

// Read the shared local record and normalize optional profile data for this page.
function readTrackerData() {
  let parsed;
  try {
    parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{"jobs":[],"sources":[]}');
  } catch (error) {
    console.error("Could not read saved job tracker data.", error);
    throw new Error("Saved tracker data could not be read. Check this browser's storage settings.");
  }
  if (!parsed || !Array.isArray(parsed.jobs) || !Array.isArray(parsed.sources)) {
    throw new Error("Saved tracker data has an unexpected format.");
  }
  return {
    ...parsed,
    jobs: parsed.jobs.filter((job) => job && typeof job.title === "string" && typeof job.company === "string"),
    resumeSkills: Array.isArray(parsed.resumeSkills) ? parsed.resumeSkills.filter((skill) => typeof skill === "string") : []
  };
}

// Only skills extracted from the resume's Skills section are saved; resume contents are discarded.
function saveTrackerData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trackerData));
    return true;
  } catch (error) {
    console.error("Could not save resume skill profile.", error);
    showResumeError("Could not save your skill profile. Check this browser's storage settings.");
    return false;
  }
}

function showResumeError(message) {
  $("#resume-error").textContent = message;
  $("#resume-error").classList.remove("hidden");
}

function updateResumePanel() {
  const skills = trackerData.resumeSkills;
  $("#resume-status").textContent = skills.length
    ? `${skills.length} ${skills.length === 1 ? "skill" : "skills"} detected and saved on this device.`
    : "No resume skills added yet.";
  $("#resume-skills").innerHTML = skills.map((skill) => `<span class="skill-chip">${escapeHtml(skill)}</span>`).join("");
  $("#clear-resume").classList.toggle("hidden", skills.length === 0);
}

function updateStats() {
  const jobs = trackerData.jobs;
  const applications = jobs.filter((job) => APPLICATION_STATUSES.has(job.status));
  const pipeline = jobs.filter((job) => PIPELINE_STATUSES.has(job.status));
  const advanced = jobs.filter((job) => ADVANCED_STATUSES.has(job.status));
  const matches = jobs.map((job) => ({ job, match: window.CareerMatcher.matchForJob(job, trackerData.resumeSkills) }))
    .filter(({ match }) => match && match.score !== null);
  // Average the share of each resume's listed skills mentioned by a role.
  const average = matches.length
    ? Math.round(matches.reduce((sum, { match }) => sum + match.score, 0) / matches.length)
    : null;

  $("#stat-total").textContent = String(jobs.length);
  $("#stat-pipeline").textContent = String(pipeline.length);
  $("#stat-advanced").textContent = String(advanced.length);
  $("#stat-average").textContent = average === null ? "—" : `${average}%`;
  renderStatusBreakdown(jobs);
  renderRecommendations(matches, applications.length);
}

function renderStatusBreakdown(jobs) {
  const container = $("#status-breakdown");
  if (!jobs.length) {
    container.innerHTML = '<p class="panel-empty">Add roles to your tracker to see your application breakdown.</p>';
    return;
  }
  container.innerHTML = STATUS_ORDER.map((status) => {
    const count = jobs.filter((job) => job.status === status).length;
    const width = Math.round(count / jobs.length * 100);
    return `<div class="status-row">
      <span class="status-name">${escapeHtml(status)}</span>
      <span class="status-bar" aria-hidden="true"><span style="width:${width}%"></span></span>
      <strong class="status-count">${count}</strong>
    </div>`;
  }).join("");
}

// Sort by match strength and show a small, useful set of role recommendations.
function renderRecommendations(matches, applicationCount) {
  const container = $("#role-recommendations");
  if (!trackerData.resumeSkills.length) {
    container.innerHTML = '<div class="recommendation-empty"><span class="empty-icon" aria-hidden="true">↗</span><h3>Start with your resume.</h3><p>Upload a plain-text resume above to see which tracked roles best fit your skills.</p></div>';
    return;
  }
  if (!matches.length) {
    container.innerHTML = '<div class="recommendation-empty"><span class="empty-icon" aria-hidden="true">⌕</span><h3>No role descriptions yet.</h3><p>Add job requirements or descriptions to tracked roles to compare them with your resume skills.</p></div>';
    return;
  }
  const recommendations = matches.sort((a, b) => b.match.score - a.match.score || a.job.title.localeCompare(b.job.title)).slice(0, 6);
  container.innerHTML = recommendations.map(({ job, match }) => `
    <article class="recommendation-card">
      <div class="recommendation-top">
        <div><h3>${escapeHtml(job.title)}</h3><p>${escapeHtml(job.company)}${job.location ? ` · ${escapeHtml(job.location)}` : ""}</p></div>
        <strong class="recommendation-score">${match.score}%</strong>
      </div>
      <div class="recommendation-meter" aria-label="${match.score}% skill match"><span style="width:${match.score}%"></span></div>
      <p class="recommendation-skills">${match.matched.length ? `Resume skills found: ${escapeHtml(match.matched.join(", "))}` : "No listed resume skills found in this role description."}${match.missing.length ? `<br>Resume skills not mentioned: ${escapeHtml(match.missing.join(", "))}` : ""}</p>
    </article>`).join("");
  if (!applicationCount) {
    container.insertAdjacentHTML("beforeend", '<p class="recommendation-note">These are tracked job matches, not a guarantee of qualification. Review each posting before applying.</p>');
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

async function handleResumeUpload() {
  const file = resumeFile.files && resumeFile.files[0];
  if (!file) return;
  $("#resume-error").classList.add("hidden");
  const extension = file.name.toLowerCase().split(".").pop();
  if (!["txt", "md"].includes(extension)) {
    showResumeError("Choose a plain-text .txt or .md resume. PDF and Word files are not processed.");
    resumeFile.value = "";
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    showResumeError("The resume text file must be 2 MB or smaller.");
    resumeFile.value = "";
    return;
  }
  try {
    // Analyze the selected text locally and retain only skills from its Skills section.
    const text = await file.text();
    const skills = window.CareerMatcher.extractSkills(text);
    if (!skills.length) {
      showResumeError("No skills were found. Add a Skills section and list your skills separated by commas or on separate lines.");
      return;
    }
    trackerData.resumeSkills = skills;
    if (!saveTrackerData()) return;
    updateResumePanel();
    updateStats();
  } catch (error) {
    console.error("Could not analyze the selected resume.", error);
    showResumeError("Could not read this file. Save it as UTF-8 plain text and try again.");
  } finally {
    resumeFile.value = "";
  }
}

function attachEvents() {
  $("#upload-resume").addEventListener("click", () => resumeFile.click());
  resumeFile.addEventListener("change", handleResumeUpload);
  $("#clear-resume").addEventListener("click", () => {
    trackerData.resumeSkills = [];
    if (!saveTrackerData()) return;
    $("#resume-error").classList.add("hidden");
    updateResumePanel();
    updateStats();
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    try {
      // Refresh this page when the tracker changes in another tab.
      trackerData = readTrackerData();
      updateResumePanel();
      updateStats();
    } catch (error) {
      showResumeError(error.message);
    }
  });
}

try {
  trackerData = readTrackerData();
  attachEvents();
  updateResumePanel();
  updateStats();
} catch (error) {
  console.error("Could not initialize search insights.", error);
  showResumeError(error.message);
}
