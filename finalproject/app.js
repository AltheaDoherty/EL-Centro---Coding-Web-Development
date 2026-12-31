"use strict";

// Shared storage key and status groups drive the tracker summaries and sections.
const STORAGE_KEY = "signal-search-data-v1";
const DAY_MS = 24 * 60 * 60 * 1000;
const RECENCY_MS = 3 * DAY_MS;
const PIPELINE_STATUSES = new Set(["Applied", "Forwarded", "Interviewing", "Offer"]);
// Closed applications still belong on the application-history map.
const APPLIED_STATUSES = new Set([...PIPELINE_STATUSES, "Rejected", "Withdrawn"]);
const ADVANCED_STATUSES = new Set(["Forwarded", "Interviewing", "Offer"]);
const CLOSED_STATUSES = new Set(["Rejected", "Withdrawn"]);
const STATUSES = ["Saved", "Ready to apply", "Applied", "Forwarded", "Interviewing", "Offer", "Rejected", "Withdrawn"];

const $ = (selector) => document.querySelector(selector);
const jobList = $("#job-list");
const jobDialog = $("#job-dialog");
const sourceDialog = $("#source-dialog");
const toastElement = $("#toast");
let toastTimer;
let map;
let mapMarkers = [];
let locationCache = new Map();
let locationRequests = new Map();
let drivingRouteCache = new Map();
const ROUGH_TRANSIT_MODES = {
  bus: { routeFactor: 1.35, milesPerHour: 12, extraMinutes: 10, maxMiles: 50 },
  mbtaRail: { routeFactor: 1.3, milesPerHour: 22, extraMinutes: 15, maxMiles: 100 },
  amtrak: { routeFactor: 1.15, milesPerHour: 65, extraMinutes: 25, minMiles: 40 }
};
let geocodeQueue = Promise.resolve();
let lastGeocodeTime = 0;
let areaUpdateToken = 0;
let jobRenderToken = 0;
let lastValidArea = "";
let persistedSnapshot = "";

// Short-lived messages report validation and storage results without blocking the page.
function showToast(message, duration = 3300) {
  toastElement.textContent = message;
  toastElement.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastElement.classList.remove("visible"), duration);
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { jobs: [], sources: [], resumeSkills: [], homeLocation: "" };
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.jobs) || !Array.isArray(parsed.sources)) {
      throw new Error("Stored tracker data has an unexpected format.");
    }
    return {
      jobs: parsed.jobs
        .filter((job) => job && typeof job.id === "string" && typeof job.title === "string" && typeof job.company === "string")
        .map((job) => ({
          ...job,
          salary: /^\/\s*(year|hour)$/i.test(String(job.salary || "").trim()) ? "" : job.salary
        })),
      sources: parsed.sources.filter((source) => source && typeof source.id === "string" && typeof source.company === "string" && typeof source.url === "string"),
      resumeSkills: Array.isArray(parsed.resumeSkills) ? parsed.resumeSkills.filter((skill) => typeof skill === "string") : [],
      homeLocation: typeof parsed.homeLocation === "string" ? parsed.homeLocation : ""
    };
  } catch (error) {
    console.error("Could not load saved job tracker data.", error);
    showToast("Saved data could not be read. Check this browser's storage settings.");
    return { jobs: [], sources: [], resumeSkills: [], homeLocation: "" };
  }
}

// Keep a snapshot so failed storage writes can roll back in-memory edits.
let data = loadData();
persistedSnapshot = JSON.stringify(data);

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    persistedSnapshot = JSON.stringify(data);
    return true;
  } catch (error) {
    console.error("Could not save job tracker data.", error);
    // Restore the last successfully saved data after a failed storage write.
    data = JSON.parse(persistedSnapshot);
    showToast("Could not save changes. Check this browser's storage settings.");
    return false;
  }
}

function createId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

// Parse CSV fields while preserving commas and line breaks inside quoted cells.
function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  // Track quoted fields so commas and newlines inside a value aren't treated as separators.
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("The CSV has an unfinished quoted field.");
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function parseCsvDate(value) {
  const input = String(value || "").trim();
  const iso = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const slash = input.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  let year;
  let month;
  let day;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (slash) {
    month = Number(slash[1]);
    day = Number(slash[2]);
    year = slash[3] ? Number(slash[3]) : new Date().getFullYear();
    if (year < 100) year += year < 50 ? 2000 : 1900;
  } else {
    return "";
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeImportedLocation(value) {
  const location = String(value || "").trim().replace(/\s+/g, " ");
  const usMilitaryLocation = location.match(/^US-([A-Z]{2})-(.+)$/i);
  if (usMilitaryLocation) return `${usMilitaryLocation[2]}, ${usMilitaryLocation[1].toUpperCase()}`;
  const parts = location.match(/^(.+?)(?:,\s*|\s+)([a-z]{2})$/i);
  if (!parts || parts[1].includes("-")) return location;
  const city = parts[1].toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_, separator, letter) => `${separator}${letter.toUpperCase()}`);
  return `${city}, ${parts[2].toUpperCase()}`;
}

function applicationJobKey(job) {
  // Company, title, and location together identify an imported role for duplicate checks.
  return normalizeText([job.company, job.title, job.location].join("|"));
}

// Convert a supported export row into the tracker's shared job shape.
function importApplicationsCsv(text) {
  const rows = parseCsvRows(text);
  const headerIndex = rows.findIndex((row) => {
    const headers = row.map((cell) => cell.replace(/^\uFEFF/, "").trim().toUpperCase());
    return headers.includes("STATUS") && headers.includes("COMPANY NAME") && headers.includes("POSITION TITLE");
  });
  if (headerIndex < 0) throw new Error("Couldn't find STATUS, COMPANY NAME, and POSITION TITLE columns in this CSV.");

  const headers = rows[headerIndex].map((cell) => cell.replace(/^\uFEFF/, "").trim().toUpperCase());
  const existingKeys = new Set(data.jobs.map(applicationJobKey));
  const newJobs = [];
  let incomplete = 0;
  let duplicates = 0;
  let unsupportedStatuses = 0;
  let invalidDates = 0;
  let missingPostingDates = 0;
  let missingLinks = 0;
  const statusMap = {
    "applied": "Applied",
    "rejected": "Rejected",
    "need to apply": "Ready to apply"
  };
  const arrangementMap = {
    "in-person": "On-site",
    "in person": "On-site",
    "on-site": "On-site",
    "onsite": "On-site",
    "hybrid": "Hybrid",
    "remote": "Remote"
  };

  for (const row of rows.slice(headerIndex + 1)) {
    if (!row.some((cell) => cell.trim())) continue;
    const record = Object.fromEntries(headers.map((header, index) => [header, (row[index] || "").trim()]));
    const title = record["POSITION TITLE"] || "";
    const company = record["COMPANY NAME"] || "";
    if (!title || !company) {
      if (["STATUS", "COMPANY NAME", "POSITION TITLE", "OFFICE", "SALARY OFFERED", "SALARY", "APPLIED"]
        .some((header) => record[header])) incomplete += 1;
      continue;
    }
    const statusKey = normalizeText(record.STATUS);
    const status = statusMap[statusKey];
    if (!status) {
      unsupportedStatuses += 1;
      continue;
    }
    const location = normalizeImportedLocation(record.OFFICE);
    const salaryUnit = normalizeText(record.SALARY);
    const salaryAmount = record["SALARY OFFERED"] || "";
    const salarySuffix = salaryUnit === "yearly" ? "/ year" : salaryUnit === "hourly" ? "/ hour" : "";
    const job = {
      id: createId(),
      title,
      company,
      location,
      salary: salaryUnit === "not paid"
        ? "Unpaid"
        : salaryAmount ? `${salaryAmount} ${salarySuffix}`.trim() : "",
      arrangement: arrangementMap[normalizeText(record.LOCATION)] || "Not specified",
      postedAt: parseCsvDate(record["DATE POSTED"] || record.POSTED),
      appliedAt: status === "Applied" || status === "Rejected" ? parseCsvDate(record.APPLIED) : "",
      status,
      url: safeHttpUrl(record.URL),
      description: record["JOB DESCRIPTION"] || record.DESCRIPTION || "",
      saved: status === "Ready to apply"
    };
    if (record.APPLIED && (status === "Applied" || status === "Rejected") && !job.appliedAt) invalidDates += 1;
    if (!job.postedAt) missingPostingDates += 1;
    if (record.URL && !job.url) missingLinks += 1;
    const key = applicationJobKey(job);
    if (existingKeys.has(key)) {
      duplicates += 1;
      continue;
    }
    existingKeys.add(key);
    newJobs.push(job);
  }
  if (!newJobs.length && !duplicates && !incomplete && !unsupportedStatuses) {
    throw new Error("No complete job records were found in this CSV.");
  }
  data.jobs.push(...newJobs);
  return { added: newJobs.length, incomplete, duplicates, unsupportedStatuses, invalidDates, missingPostingDates, missingLinks };
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function normalizeText(text) {
  return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
}

let descriptionScanTimer;

function extractLabeledValue(description, labels) {
  const labelPattern = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const match = description.match(new RegExp(`(?:^|\\n)\\s*(?:${labelPattern})\\s*[:\\-]\\s*([^\\n\\r]+)`, "im"));
  return match ? match[1].replace(/\s+/g, " ").trim().replace(/[|]+$/, "").trim() : "";
}

function parseJobDescription(description) {
  const text = String(description || "").replace(/\r/g, "").trim();
  const parsed = {};
  if (!text) return parsed;

  parsed.title = extractLabeledValue(text, ["job title", "position title", "role title", "position", "role", "title"]);
  parsed.company = extractLabeledValue(text, ["company", "company name", "employer", "organization"]);
  parsed.location = extractLabeledValue(text, ["job location", "work location", "location"]);
  parsed.salary = extractLabeledValue(text, ["salary", "salary range", "pay", "pay range", "compensation"]);
  parsed.url = "";
  parsed.arrangement = "";

  if (!parsed.title) {
    const firstLine = text.split("\n").find((line) => {
      const cleaned = line.replace(/^[#*\-\s]+/, "").replace(/\s+/g, " ").trim();
      return cleaned.length >= 3 && cleaned.length <= 120 &&
        !/^(job description|position overview|about (the|this)|overview|responsibilities|requirements|qualifications|summary)\s*:/i.test(cleaned);
    });
    if (firstLine) {
      const fallback = firstLine.replace(/^[#*\-\s]+/, "").replace(/\s+/g, " ").trim();
      if (fallback.length <= 80 &&
          !/[:.!?]/.test(fallback) &&
          !/\b(?:we|our|the|a|an|looking|seeking|responsible|description|overview)\b/i.test(fallback)) {
        parsed.title = fallback;
      }
    }
  }

  if (!parsed.company) {
    const atCompany = text.match(/\b(?:at)\s+([A-Z][A-Za-z&'. -]{1,79})(?=[,\n.]|$)/);
    if (atCompany) parsed.company = atCompany[1].replace(/\s+/g, " ").trim();
  }

  if (!parsed.salary) {
    const salaryMatch = text.match(/\$\s*[\d,.]+(?:\s*(?:-|–|—|to)\s*\$?\s*[\d,.]+)?(?:\s*(?:per\s+(?:hour|year|month)|\/(?:hour|year|month)|annually|hourly|monthly))?/i);
    if (salaryMatch) parsed.salary = salaryMatch[0].replace(/\s+/g, " ").trim().slice(0, 80);
  }

  if (!parsed.location) {
    const locationMatch = text.match(/\b(?:location|based in)\s*[:\-]?\s*([A-Za-z][A-Za-z .'-]+,\s*[A-Z]{2}|[A-Za-z][A-Za-z .'-]+,\s*[A-Za-z .'-]+|remote)\b/im);
    if (locationMatch) parsed.location = locationMatch[1].replace(/\s+/g, " ").trim().slice(0, 100);
  }

  const lowerText = text.toLowerCase();
  if (/\b(?:fully\s+)?remote\b/.test(lowerText) && /\bhybrid\b/.test(lowerText)) parsed.arrangement = "Hybrid";
  else if (/\b(?:fully\s+)?remote\b/.test(lowerText)) parsed.arrangement = "Remote";
  else if (/\bhybrid\b/.test(lowerText)) parsed.arrangement = "Hybrid";
  else if (/\b(?:on[-\s]?site|in[-\s]?person)\b/.test(lowerText)) parsed.arrangement = "On-site";

  const urlMatch = text.match(/https?:\/\/[^\s<>"')\]]+/i);
  if (urlMatch) parsed.url = urlMatch[0].replace(/[.,;]+$/, "");

  const postedMatch = extractLabeledValue(text, ["date posted", "posting date", "posted"]);
  if (postedMatch) {
    const isoMatch = postedMatch.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) parsed.postedAt = `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
    else {
      const postedDate = new Date(postedMatch);
      if (!Number.isNaN(postedDate.getTime())) {
        parsed.postedAt = `${postedDate.getFullYear()}-${String(postedDate.getMonth() + 1).padStart(2, "0")}-${String(postedDate.getDate()).padStart(2, "0")}`;
      }
    }
  }

  return parsed;
}

function scanJobDescription({ notify = true } = {}) {
  const parsed = parseJobDescription($("#job-description").value);
  const updates = [];

  const fillField = (id, value, label) => {
    const field = $(`#${id}`);
    if (field && value && !field.value.trim()) {
      field.value = value;
      updates.push(label);
    }
  };

  fillField("job-title", parsed.title, "title");
  fillField("job-company", parsed.company, "company");
  fillField("job-location", parsed.location, "location");
  fillField("job-salary", parsed.salary, "salary");
  fillField("job-url", parsed.url, "posting URL");
  if (parsed.arrangement && !$("#job-arrangement").value) {
    $("#job-arrangement").value = parsed.arrangement;
    updates.push("work arrangement");
  }
  if (parsed.postedAt && !$("#job-date").value) {
    $("#job-date").value = parsed.postedAt;
    updates.push("date posted");
  }

  const status = $("#job-description-status");
  if (updates.length) {
    status.textContent = `Added ${updates.join(", ")}.`;
    if (notify) showToast(`Description scan added ${updates.join(", ")}.`);
  } else {
    status.textContent = parsed.title || parsed.company || parsed.location || parsed.salary
      ? "No empty fields matched the description."
      : "No details found yet. Try adding labeled fields.";
  }

  return updates;
}

// Match calculations use saved skill labels, never the uploaded resume text.
function matchForJob(job) {
  return window.CareerMatcher.matchForJob(job, data.resumeSkills);
}

function postedAgeMs(job) {
  if (!job.postedAt) return null;
  const posted = new Date(`${job.postedAt}T00:00:00`).getTime();
  return Number.isFinite(posted) ? Date.now() - posted : null;
}

function isRecent(job) {
  const age = postedAgeMs(job);
  return age !== null && age >= -DAY_MS && age <= RECENCY_MS;
}

function matchesPostingDateFilter(job, filter) {
  const age = postedAgeMs(job);
  if (filter === "recent") return age !== null && age >= -DAY_MS && age <= RECENCY_MS;
  if (filter === "week") return age !== null && age >= -DAY_MS && age <= 7 * DAY_MS;
  if (filter === "two-weeks") return age !== null && age >= -DAY_MS && age <= 14 * DAY_MS;
  if (filter === "month-plus") return age !== null && age >= 30 * DAY_MS;
  return true;
}

function isOlderThanThreeDays(job) {
  // Applied roles age from the application date; unsubmitted roles age from their posting date.
  const dateValue = APPLIED_STATUSES.has(job.status) && job.appliedAt ? job.appliedAt : job.postedAt;
  if (!dateValue) return false;
  const date = new Date(`${dateValue}T00:00:00`).getTime();
  return Number.isFinite(date) && Date.now() - date > RECENCY_MS;
}

function formatPostedDate(job) {
  if (!job.postedAt) return "Posting date unknown";
  const posted = new Date(`${job.postedAt}T00:00:00`);
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const postedStart = posted.getTime();
  const days = Math.floor((todayStart - postedStart) / (24 * 60 * 60 * 1000));
  const exactDate = posted.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  if (days <= 0) return `Posted today · ${exactDate}`;
  if (days === 1) return `Posted yesterday · ${exactDate}`;
  if (days < 0) return `Posted ${exactDate}`;
  return `Posted ${days} days ago · ${exactDate}`;
}

function formatAppliedDate(job) {
  if (!job.appliedAt) return "";
  const applied = new Date(`${job.appliedAt}T00:00:00`);
  if (Number.isNaN(applied.getTime())) return "";
  return `Applied ${applied.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
}

// Summary metrics are independent of the currently selected list filters.
function updateMetrics() {
  const recent = data.jobs.filter(isRecent).length;
  const pipeline = data.jobs.filter((job) => PIPELINE_STATUSES.has(job.status)).length;
  const strongMatches = data.jobs.filter((job) => {
    const match = matchForJob(job);
    return match && match.score !== null && match.score >= 65;
  }).length;
  $("#metric-recent").textContent = String(recent);
  $("#metric-pipeline").textContent = String(pipeline);
  $("#metric-matches").textContent = String(strongMatches);
}

function updateCompanyFilter() {
  const select = $("#company-filter");
  const current = select.value;
  const companies = [...new Set([...data.jobs.map((job) => job.company), ...data.sources.map((source) => source.company)])]
    .filter(Boolean).sort((a, b) => a.localeCompare(b));
  select.innerHTML = '<option value="">All Companies</option>' + companies.map((company) =>
    `<option value="${escapeHtml(company)}">${escapeHtml(company)}</option>`).join("");
  select.value = companies.includes(current) ? current : "";
}

// Escape every user-provided field before inserting it into a rendered card.
function createJobCard(job) {
  const match = matchForJob(job);
  const scoreClass = match && match.score !== null ? (match.score >= 65 ? "" : match.score >= 40 ? "medium" : "low") : "low";
  const matchText = !match
    ? data.resumeSkills.length ? "Add Description" : "Upload resume"
    : match.score === null ? "No Skills Detected" : `${match.score}% match`;
  const matchTitle = !match
    ? data.resumeSkills.length ? "Add job requirements to estimate your resume match" : "Upload a resume from Insights to calculate a match"
    : match.score === null
      ? "No known skills found in this job description"
      : `Resume skills mentioned: ${match.matched.join(", ") || "none"}; resume skills not mentioned: ${match.missing.join(", ") || "none"}`;
  const postedText = formatPostedDate(job);
  const appliedText = formatAppliedDate(job);
  const href = safeHttpUrl(job.url);
  const statusOptions = STATUSES.map((status) =>
    `<option value="${status}"${job.status === status ? " selected" : ""}>${status}</option>`).join("");
  return `
    <article class="job-card" data-job-id="${escapeHtml(job.id)}">
      <div class="job-card-top">
        <div class="job-title-wrap">
          <h3 class="job-title">${escapeHtml(job.title)}</h3>
          <p class="job-company">${escapeHtml(job.company)}</p>
        </div>
        <span class="job-score ${scoreClass}" title="${escapeHtml(matchTitle)}">${escapeHtml(matchText)}</span>
      </div>
      <div class="job-details">
        <span class="job-detail"><span class="job-detail-icon" aria-hidden="true">⌖</span>${escapeHtml(job.location || "Location not specified")}</span>
        <span class="job-detail"><span class="job-detail-icon" aria-hidden="true">◷</span>${escapeHtml(job.arrangement || "Not specified")}</span>
        <span class="job-detail"><span class="job-detail-icon" aria-hidden="true">$</span>${escapeHtml(job.salary || "Salary not listed")}</span>
      </div>
      <div class="job-card-bottom">
        <span class="job-posted ${isRecent(job) ? "fresh" : ""}">${escapeHtml(postedText)}${appliedText ? ` · ${escapeHtml(appliedText)}` : ""}</span>
        <div class="job-actions">
          ${href ? `<a class="job-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">View posting ↗</a>` : ""}
          <label class="sr-only" for="status-${escapeHtml(job.id)}">Application status for ${escapeHtml(job.title)}</label>
          <select class="status-select" id="status-${escapeHtml(job.id)}" data-action="status">${statusOptions}</select>
          <button class="save-button ${job.saved ? "is-saved" : ""}" type="button" data-action="save" aria-label="${job.saved ? "Remove saved flag" : "Save job"}" title="${job.saved ? "Saved" : "Save job"}">${job.saved ? "★" : "☆"}</button>
          <button class="edit-button" type="button" data-action="edit" aria-label="Edit ${escapeHtml(job.title)}" title="Edit job">✎</button>
        </div>
      </div>
    </article>`;
}

// Apply text, company, status, posting-date, and distance filters before sorting.
function getVisibleJobs() {
  const query = normalizeText($("#job-search").value);
  const company = $("#company-filter").value;
  const view = $("#view-filter").value;
  const area = normalizeLocation($("#search-area").value);
  const areaCoordinates = area ? locationCache.get(normalizeLocation(`${area}, USA`)) : null;
  const radius = Number($("#search-radius").value);
  return data.jobs.filter((job) => {
    if (company && job.company !== company) return false;
    if (!matchesPostingDateFilter(job, view)) return false;
    if (view === "saved" && !job.saved) return false;
    if (view === "pipeline" && !PIPELINE_STATUSES.has(job.status)) return false;
    if (query) {
      const contents = normalizeText([job.title, job.company, job.location, job.salary, job.arrangement, job.description].join(" "));
      if (!contents.includes(query)) return false;
    }
    if (areaCoordinates && radius && job.location && !APPLIED_STATUSES.has(job.status) && view !== "all" && view !== "pipeline") {
      const coordinates = locationCache.get(normalizeLocation(job.location));
      if (!coordinates || haversineMiles(areaCoordinates, coordinates) > radius) return false;
    }
    return true;
  }).sort((a, b) => {
    const aDateValue = a.postedAt || a.appliedAt;
    const bDateValue = b.postedAt || b.appliedAt;
    const aDate = aDateValue ? new Date(`${aDateValue}T00:00:00`).getTime() : 0;
    const bDate = bDateValue ? new Date(`${bDateValue}T00:00:00`).getTime() : 0;
    return bDate - aDate;
  });
}

function renderJobs() {
  const renderToken = ++jobRenderToken;
  const jobs = getVisibleJobs();
  // Keep disclosure sections open when a status edit or filter causes the cards to re-render.
  const olderExpanded = jobList.querySelector("#older-jobs-section")?.open || false;
  const closedExpanded = jobList.querySelector("#closed-jobs-section")?.open || false;
  const openJobs = jobs.filter((job) => !CLOSED_STATUSES.has(job.status));
  const older = openJobs.filter(isOlderThanThreeDays);
  const currentJobs = openJobs.filter((job) => !isOlderThanThreeDays(job));
  const opportunities = currentJobs.filter((job) => !ADVANCED_STATUSES.has(job.status));
  const advanced = currentJobs.filter((job) => ADVANCED_STATUSES.has(job.status));
  const closed = jobs.filter((job) => CLOSED_STATUSES.has(job.status));
  $("#results-label").textContent = `${jobs.length} matching ${jobs.length === 1 ? "job" : "jobs"}`;
  const dateFilterLabels = {
    recent: "Posted within 3 days",
    week: "Posted within 7 days",
    "two-weeks": "Posted within 2 weeks",
    "month-plus": "Posted 1 month+",
    all: "All posting dates",
    saved: "All posting dates",
    pipeline: "All posting dates"
  };
  $("#freshness-label").textContent = dateFilterLabels[$("#view-filter").value] || "All posting dates";

  const opportunityEmpty = data.jobs.length === 0
    ? `<div class="empty-state">
        <span class="empty-icon" aria-hidden="true">⌕</span>
        <h3>Your Search Starts Here!</h3>
        <p>Add a job posting to see its details, resume match, and application status in one place.</p>
        <button class="button button-dark" type="button" data-action="add">+ Add a Job</button>
      </div>`
    : '<p class="job-section-empty">No opportunities match these filters.</p>';
  const advancedEmpty = '<p class="job-section-empty">Set a job to Forwarded, Interviewing, or Offer to see it here.</p>';
  const closedEmpty = '<p class="job-section-empty">No rejected or withdrawn applications match these filters.</p>';
  const renderSection = (title, sectionJobs, emptyContent) => `
    <section class="job-section">
      <div class="job-section-heading">
        <h3>${title}</h3>
        <span class="job-section-count">${sectionJobs.length}</span>
      </div>
      <div class="job-section-list">${sectionJobs.length ? sectionJobs.map(createJobCard).join("") : emptyContent}</div>
    </section>`;
  const renderCollapsibleSection = (id, title, sectionJobs, isOpen) => `
    <details id="${id}" class="job-section collapsible-job-section"${isOpen ? " open" : ""}>
      <summary class="job-section-heading">
        <h3>${title}</h3>
        <span class="job-section-count">${sectionJobs.length}</span>
      </summary>
      <div class="job-section-list">${sectionJobs.map(createJobCard).join("")}</div>
    </details>`;

  jobList.innerHTML = `
    ${renderSection("Advanced Applications", advanced, advancedEmpty)}
    ${renderSection("Pending Opportunities", opportunities, opportunityEmpty)}
    ${older.length ? renderCollapsibleSection("Older-Jobs-Section", "Older than 3 days", older, olderExpanded) : ""}
    ${closed.length ? `
      ${renderCollapsibleSection("Closed-Jobs-Section", "Closed applications", closed, closedExpanded)}` : ""}`;
  resolveVisibleLocations(renderToken);
}

// Rebuild the saved employer links whenever tracker data changes.
function renderSources() {
  const container = $("#source-list");
  if (!data.sources.length) {
    container.innerHTML = '<p class="sources-copy">No company sources yet. Add the career sites you want to check.</p>';
    return;
  }
  container.innerHTML = data.sources.map((source) => {
    const href = safeHttpUrl(source.url);
    return `
      <div class="source-item">
        <span class="source-initial" aria-hidden="true">${escapeHtml(source.company.trim().charAt(0).toUpperCase())}</span>
        <span class="source-name" title="${escapeHtml(source.company)}">${escapeHtml(source.company)}</span>
        ${href ? `<a class="source-open" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ""}
        <button class="source-remove" type="button" data-source-id="${escapeHtml(source.id)}" aria-label="Remove ${escapeHtml(source.company)} source" title="Remove source">×</button>
      </div>`;
  }).join("");
}

function render() {
  $("#clear-applications").disabled = data.jobs.length === 0;
  updateMetrics();
  updateCompanyFilter();
  renderJobs();
  renderSources();
  refreshMap();
}

// Populate the shared form before opening it for a new or existing role.
function openJobDialog(job) {
  clearTimeout(descriptionScanTimer);
  $("#job-form").reset();
  $("#job-id").value = job ? job.id : "";
  $("#job-dialog-title").innerHTML = job ? "Edit a role<span class=\"heading-period\">.</span>" : "Add a role<span class=\"heading-period\">.</span>";
  $("#job-title").value = job ? job.title : "";
  $("#job-company").value = job ? job.company : "";
  $("#job-location").value = job ? job.location : "";
  $("#job-salary").value = job ? job.salary || "" : "";
  $("#job-arrangement").value = job ? job.arrangement === "Not specified" ? "" : job.arrangement || "" : "";
  $("#job-date").value = job ? job.postedAt || "" : "";
  $("#job-applied-date").value = job ? job.appliedAt || "" : "";
  $("#job-status").value = job ? job.status : "";
  $("#job-url").value = job ? job.url || "" : "";
  $("#job-description").value = job ? job.description || "" : "";
  $("#job-description-status").textContent = "Details will fill automatically when detected.";
  $("#delete-job").classList.toggle("hidden", !job);
  if (!job && $("#company-filter").value) $("#job-company").value = $("#company-filter").value;
  jobDialog.showModal();
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00`).getTime());
}

function saveJob(event) {
  event.preventDefault();
  const id = $("#job-id").value;
  const previous = data.jobs.find((job) => job.id === id);
  const urlInput = $("#job-url").value.trim();
  const parsedUrl = urlInput ? safeHttpUrl(urlInput) : "";
  if (urlInput && !parsedUrl) {
    showToast("Use a valid http or https job posting URL.");
    $("#job-url").focus();
    return;
  }
  const postedAt = $("#job-date").value;
  if (postedAt && !validDate(postedAt)) {
    showToast("Enter a valid job posting date.");
    $("#job-date").focus();
    return;
  }
  const appliedAt = $("#job-applied-date").value;
  if (appliedAt && !validDate(appliedAt)) {
    showToast("Enter a valid application date.");
    $("#job-applied-date").focus();
    return;
  }
  const status = $("#job-status").value;
  if (!STATUSES.includes(status)) {
    showToast("Choose a valid application status.");
    return;
  }
  const updated = {
    id: previous ? previous.id : createId(),
    title: $("#job-title").value.trim(),
    company: $("#job-company").value.trim(),
    location: $("#job-location").value.trim(),
    salary: $("#job-salary").value.trim(),
    arrangement: $("#job-arrangement").value || "Not specified",
    postedAt,
    appliedAt,
    status,
    url: parsedUrl,
    description: $("#job-description").value.trim(),
    saved: previous ? Boolean(previous.saved || status === "Saved") : status === "Saved"
  };
  if (!updated.title || !updated.company) {
    showToast("Add a title and company.");
    return;
  }
  if (previous) data.jobs = data.jobs.map((job) => job.id === previous.id ? updated : job);
  else data.jobs.unshift(updated);
  if (!persist()) return;
  jobDialog.close();
  render();
  showToast(previous ? "Job details updated." : "Job added to your tracker.");
}

function setJobStatus(id, status) {
  if (!STATUSES.includes(status)) return;
  data.jobs = data.jobs.map((job) => job.id === id ? { ...job, status, saved: job.saved || status === "Saved" } : job);
  if (persist()) render();
}

function toggleSaved(id) {
  data.jobs = data.jobs.map((job) => job.id === id ? { ...job, saved: !job.saved } : job);
  if (persist()) render();
}

function deleteJob() {
  const id = $("#job-id").value;
  if (!id || !data.jobs.some((job) => job.id === id)) return;
  data.jobs = data.jobs.filter((job) => job.id !== id);
  if (!persist()) return;
  jobDialog.close();
  render();
  showToast("Job removed from your tracker.");
}

function clearApplications() {
  if (!data.jobs.length) return;
  const confirmed = window.confirm(
    "Clear all applications? This will permanently remove all tracked roles, including saved and pending opportunities. Company sources and location settings will be kept."
  );
  if (!confirmed) return;
  data.jobs = [];
  if (!persist()) return;
  render();
  showToast("All applications cleared.");
}

// Source URLs are restricted to HTTP(S) and duplicate links are rejected.
function openSourceDialog() {
  $("#source-form").reset();
  sourceDialog.showModal();
}

function saveSource(event) {
  event.preventDefault();
  const company = $("#source-company").value.trim();
  const input = $("#source-url").value.trim();
  const url = safeHttpUrl(input);
  if (!url) {
    showToast("Use a valid http or https careers page URL.");
    $("#source-url").focus();
    return;
  }
  const duplicate = data.sources.some((source) => source.url.toLowerCase() === url.toLowerCase());
  if (duplicate) {
    showToast("That company source is already saved.");
    return;
  }
  data.sources.push({ id: createId(), company, url });
  if (!persist()) return;
  sourceDialog.close();
  render();
  showToast("Company source saved.");
}

function removeSource(id) {
  const source = data.sources.find((item) => item.id === id);
  if (!source) return;
  data.sources = data.sources.filter((item) => item.id !== id);
  if (!persist()) return;
  render();
  showToast(`${source.company} source removed.`);
}

function importCsvFile(event) {
  const fileInput = event.currentTarget;
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const result = importApplicationsCsv(String(reader.result || ""));
      if (!result.added) {
        const duplicateMessage = result.duplicates
          ? `No new jobs imported; ${result.duplicates} matching ${result.duplicates === 1 ? "job is" : "jobs are"} already tracked.`
          : "No new complete jobs were found in this CSV.";
        showToast(duplicateMessage, 5500);
        return;
      }
      $("#view-filter").value = "all";
      if (!persist()) return;
      render();
      const notes = [];
      if (result.incomplete) notes.push(`${result.incomplete} incomplete row${result.incomplete === 1 ? "" : "s"} skipped`);
      if (result.duplicates) notes.push(`${result.duplicates} duplicate${result.duplicates === 1 ? "" : "s"} skipped`);
      if (result.missingPostingDates) notes.push("posting dates not in CSV");
      if (result.missingLinks) notes.push("usable job links not in CSV");
      if (result.invalidDates) notes.push(`${result.invalidDates} application date${result.invalidDates === 1 ? "" : "s"} couldn't be read`);
      showToast(`Imported ${result.added} jobs${notes.length ? ` · ${notes.join(" · ")}` : ""}.`, 8000);
    } catch (error) {
      console.error("Could not import the applications CSV.", error);
      showToast(error instanceof Error ? error.message : "Could not import this CSV.");
    } finally {
      fileInput.value = "";
    }
  });
  reader.addEventListener("error", () => {
    console.error("Could not read the selected applications CSV.", reader.error);
    showToast("Could not read this file. Select a valid CSV and try again.");
    fileInput.value = "";
  });
  reader.readAsText(file, "UTF-8");
}

// Use the great-circle distance between two latitude/longitude coordinates.
function haversineMiles(a, b) {
  const radians = (value) => value * Math.PI / 180;
  const latDistance = radians(b.lat - a.lat);
  const lonDistance = radians(b.lon - a.lon);
  const value = Math.sin(latDistance / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(lonDistance / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function normalizeLocation(location) {
  return normalizeText(location).replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ").replace(/\.$/, "");
}

// Resolve unknown locations serially and reuse cached results to limit requests.
function geocode(location) {
  const normalized = normalizeLocation(location);
  if (!normalized) return Promise.resolve(null);
  if (locationCache.has(normalized)) return Promise.resolve(locationCache.get(normalized));
  if (locationRequests.has(normalized)) return locationRequests.get(normalized);
  const request = async () => {
    // Cache lookups and serialize uncached requests to respect Nominatim's public rate limit.
    const delay = Math.max(0, 1100 - (Date.now() - lastGeocodeTime));
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    lastGeocodeTime = Date.now();
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(location)}`;
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`Geocoder responded with HTTP ${response.status}`);
      const results = await response.json();
      const result = results[0];
      const coordinates = result ? { lat: Number(result.lat), lon: Number(result.lon) } : null;
      if (coordinates && (!Number.isFinite(coordinates.lat) || !Number.isFinite(coordinates.lon))) {
        throw new Error("Geocoder returned invalid coordinates.");
      }
      locationCache.set(normalized, coordinates);
      return coordinates;
    } catch (error) {
      console.error(`Could not locate "${location}".`, error);
      locationCache.set(normalized, null);
      return null;
    }
  };
  const promise = geocodeQueue.then(request, request);
  geocodeQueue = promise;
  locationRequests.set(normalized, promise);
  return promise.finally(() => locationRequests.delete(normalized));
}

async function resolveVisibleLocations(renderToken) {
  const view = $("#view-filter").value;
  if (view === "all" || view === "pipeline") return;
  const area = $("#search-area").value.trim();
  const areaCoordinates = area ? locationCache.get(normalizeLocation(`${area}, USA`)) : null;
  const jobs = getBaseVisibleJobs().filter((job) => job.location && !APPLIED_STATUSES.has(job.status));
  const locations = jobs.map((job) => job.location).filter(Boolean);
  if (area && !areaCoordinates) locations.push(`${area}, USA`);
  const unresolved = [...new Set(locations.filter((location) =>
    !locationCache.has(normalizeLocation(location))))];
  if (!unresolved.length) return;
  // Resolve unknown city coordinates before applying the distance filter, then render with the results.
  await Promise.all(unresolved.map((location) => geocode(location)));
  if (renderToken === jobRenderToken) renderJobs();
}

function formatTravelTime(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours} hr ${remainingMinutes} min` : `${hours} hr`;
}

function formatRouteDistance(meters) {
  const miles = meters / 1609.344;
  return `${miles < 0.1 ? "<0.1" : miles.toFixed(1)} mi`;
}

function roughTransitTime(distanceMiles, mode) {
  if (mode.maxMiles && distanceMiles > mode.maxMiles) return "Distance too long for this rough estimate";
  if (mode.minMiles && distanceMiles < mode.minMiles) return "Usually for longer trips";
  const routeMiles = distanceMiles * mode.routeFactor;
  const minutes = routeMiles / mode.milesPerHour * 60 + mode.extraMinutes;
  return `~${formatTravelTime(minutes * 60)} (rough)`;
}

function drivingRoute(origin, destination) {
  const routeKey = `${origin.lat},${origin.lon}|${destination.lat},${destination.lon}`;
  if (drivingRouteCache.has(routeKey)) return drivingRouteCache.get(routeKey);

  const url = `https://router.project-osrm.org/route/v1/driving/${origin.lon},${origin.lat};${destination.lon},${destination.lat}?overview=false&steps=false`;
  const request = fetch(url, { headers: { Accept: "application/json" } })
    .then(async (response) => {
      if (!response.ok) throw new Error(`Driving router responded with HTTP ${response.status}`);
      const result = await response.json();
      const route = result.code === "Ok" && Array.isArray(result.routes) ? result.routes[0] : null;
      if (!route || !Number.isFinite(route.duration) || !Number.isFinite(route.distance)) {
        throw new Error("Driving router did not return a usable route.");
      }
      return { duration: route.duration, distance: route.distance };
    })
    .catch((error) => {
      console.error("Could not estimate the driving route.", error);
      drivingRouteCache.delete(routeKey);
      return null;
    });
  drivingRouteCache.set(routeKey, request);
  return request;
}

function jobMapPopup(job, homeCoordinates, jobCoordinates) {
  const drivingText = homeCoordinates ? "Calculating driving estimate…" : "Add a home location to estimate this drive.";
  const straightLineMiles = homeCoordinates ? haversineMiles(homeCoordinates, jobCoordinates) : null;
  const busTime = straightLineMiles === null ? "Add a home location to estimate this trip." : roughTransitTime(straightLineMiles, ROUGH_TRANSIT_MODES.bus);
  const mbtaTime = straightLineMiles === null ? "Add a home location to estimate this trip." : roughTransitTime(straightLineMiles, ROUGH_TRANSIT_MODES.mbtaRail);
  const amtrakTime = straightLineMiles === null ? "Add a home location to estimate this trip." : roughTransitTime(straightLineMiles, ROUGH_TRANSIT_MODES.amtrak);
  return `
    <span class="map-popup-title">${escapeHtml(job.title)}</span><br>
    <span class="map-popup-company">${escapeHtml(job.company)} · ${escapeHtml(job.location)}</span>
    <div class="map-popup-options">
      <div class="map-popup-mode">
        <span class="map-popup-mode-icon" aria-hidden="true">🚗</span>
        <div class="map-popup-mode-copy">
          <strong>Driving</strong>
          <span data-driving-estimate>${escapeHtml(drivingText)}</span>
        </div>
      </div>
      <div class="map-popup-mode">
        <span class="map-popup-mode-icon" aria-hidden="true">🚌</span>
        <div class="map-popup-mode-copy">
          <strong>Bus</strong>
          <span>${escapeHtml(busTime)}</span>
          <a href="https://www.mbta.com/trip-planner" target="_blank" rel="noopener noreferrer">Check MBTA trip planner ↗</a>
        </div>
      </div>
      <div class="map-popup-mode">
        <span class="map-popup-mode-icon" aria-hidden="true">🚇</span>
        <div class="map-popup-mode-copy">
          <strong>MBTA rail</strong>
          <span>${escapeHtml(mbtaTime)}</span>
          <a href="https://www.mbta.com/trip-planner" target="_blank" rel="noopener noreferrer">Check MBTA trip planner ↗</a>
        </div>
      </div>
      <div class="map-popup-mode">
        <span class="map-popup-mode-icon" aria-hidden="true">🚆</span>
        <div class="map-popup-mode-copy">
          <strong>Amtrak</strong>
          <span>${escapeHtml(amtrakTime)}</span>
          <a href="https://www.amtrak.com/" target="_blank" rel="noopener noreferrer">Open Amtrak (enter stations) ↗</a>
        </div>
      </div>
    </div>
    <small class="map-popup-attribution">Transit times are rough city-center estimates from distance and average speeds; routes and schedules aren't verified. Driving via <a href="https://project-osrm.org/" target="_blank" rel="noopener noreferrer">OSRM</a> (no live traffic); map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>.</small>`;
}

function attachDrivingEstimate(marker, homeCoordinates, jobCoordinates) {
  marker.on("popupopen", async (event) => {
    if (!homeCoordinates) return;
    const status = event.popup.getElement()?.querySelector("[data-driving-estimate]");
    if (!status) return;
    status.textContent = "Calculating driving estimate…";

    const route = await drivingRoute(homeCoordinates, jobCoordinates);
    const popupElement = event.popup.getElement();
    const currentStatus = popupElement && popupElement.querySelector("[data-driving-estimate]");
    if (!currentStatus) return;
    currentStatus.textContent = route
      ? `${formatTravelTime(route.duration)} · ${formatRouteDistance(route.distance)}`
      : "Driving estimate unavailable right now.";
  });
}

function getBaseVisibleJobs() {
  const query = normalizeText($("#job-search").value);
  const company = $("#company-filter").value;
  const view = $("#view-filter").value;
  return data.jobs.filter((job) => {
    if (company && job.company !== company) return false;
    if (!matchesPostingDateFilter(job, view)) return false;
    if (view === "saved" && !job.saved) return false;
    if (view === "pipeline" && !PIPELINE_STATUSES.has(job.status)) return false;
    if (query) {
      const contents = normalizeText([job.title, job.company, job.location, job.salary, job.arrangement, job.description].join(" "));
      if (!contents.includes(query)) return false;
    }
    return true;
  });
}

function initializeMap() {
  const mapElement = $("#jobs-map");
  if (!window.L) {
    mapElement.classList.add("map-hidden");
    $("#map-empty").textContent = "Map tiles are unavailable. Check your internet connection.";
    $("#map-empty").style.position = "static";
    $("#map-empty").style.transform = "none";
    $("#map-empty").style.width = "auto";
    return;
  }
  map = L.map(mapElement, { scrollWheelZoom: false }).setView([20, 0], 2);
  const tiles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
  });
  let tileErrors = 0;
  tiles.on("tileerror", () => {
    tileErrors += 1;
    if (tileErrors === 1) {
      $("#map-empty").textContent = "Map tiles could not load. Check your internet connection.";
      $("#map-empty").classList.remove("hidden");
    }
  });
  tiles.on("tileload", () => {
    tileErrors = 0;
  });
  tiles.addTo(map);
  requestAnimationFrame(() => map.invalidateSize());
}

function appliedJobs() {
  return data.jobs.filter((job) => APPLIED_STATUSES.has(job.status) && job.location);
}

async function refreshMap() {
  const jobs = appliedJobs();
  $("#map-count").textContent = String(jobs.length);
  $("#map-empty").textContent = jobs.length || data.homeLocation
    ? "Could not place these locations. Check your connection or verify the city and state."
    : "Add a home location or apply to a role to see pins here.";
  if (!map || (!jobs.length && !data.homeLocation)) {
    if (map) {
      mapMarkers.forEach((marker) => marker.remove());
      mapMarkers = [];
      map.setView([20, 0], 2);
    }
    $("#map-empty").classList.remove("hidden");
    return;
  }
  const areaToken = ++areaUpdateToken;
  const located = [];
  for (const job of jobs) {
    const coordinates = await geocode(job.location);
    // Ignore slow results from an earlier refresh after a newer map update has started.
    if (areaToken !== areaUpdateToken) return;
    if (coordinates) located.push({ job, coordinates });
  }
  const homeCoordinates = data.homeLocation ? await geocode(`${data.homeLocation}, USA`) : null;
  if (areaToken !== areaUpdateToken) return;
  mapMarkers.forEach((marker) => marker.remove());
  mapMarkers = located.map(({ job, coordinates }) => {
    const marker = L.circleMarker([coordinates.lat, coordinates.lon], {
      radius: 7, color: "#ffffff", weight: 2, fillColor: "#5C574F", fillOpacity: 1
    }).bindPopup(jobMapPopup(job, homeCoordinates, coordinates));
    marker.addTo(map);
    attachDrivingEstimate(marker, homeCoordinates, coordinates);
    return marker;
  });
  if (homeCoordinates) {
    const homeMarker = L.marker([homeCoordinates.lat, homeCoordinates.lon], {
      icon: L.divIcon({
        className: "home-map-marker",
        html: '<span aria-hidden="true">★</span>',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      })
    }).bindPopup(`<span class="map-popup-title">Home</span><br><span class="map-popup-company">${escapeHtml(data.homeLocation)}</span>`);
    homeMarker.addTo(map);
    mapMarkers.push(homeMarker);
  }
  const mapLocations = [
    ...located.map(({ coordinates }) => coordinates),
    ...(homeCoordinates ? [homeCoordinates] : [])
  ];
  $("#map-empty").classList.toggle("hidden", mapLocations.length > 0);
  if (mapLocations.length === 1) {
    map.setView([mapLocations[0].lat, mapLocations[0].lon], 10);
  } else if (mapLocations.length > 1) {
    map.fitBounds(L.latLngBounds(mapLocations.map(({ lat, lon }) => [lat, lon])), { padding: [25, 25], maxZoom: 10 });
  }
}

async function saveHomeLocation() {
  const input = $("#home-location");
  const homeLocation = input.value.trim();
  if (!homeLocation) {
    showToast("Enter a city and state for your home pin.");
    input.focus();
    return;
  }
  const token = ++areaUpdateToken;
  const coordinates = await geocode(`${homeLocation}, USA`);
  if (token !== areaUpdateToken) return;
  if (!coordinates) {
    input.value = data.homeLocation;
    showToast("Couldn't locate that home location. Try a city and state.");
    return;
  }
  data.homeLocation = homeLocation;
  if (!persist()) {
    input.value = data.homeLocation;
    return;
  }
  $("#clear-home-location").classList.remove("hidden");
  await refreshMap();
  showToast(`Home pin set to ${homeLocation}.`);
}

async function clearHomeLocation() {
  data.homeLocation = "";
  if (!persist()) return;
  $("#home-location").value = "";
  $("#clear-home-location").classList.add("hidden");
  await refreshMap();
  showToast("Home pin removed.");
}

// Keep the last valid search area if the user enters a location we cannot resolve.
async function updateArea() {
  const input = $("#search-area");
  const area = input.value.trim();
  if (!area) {
    lastValidArea = "";
    renderJobs();
    showToast("Distance filtering is off.");
    return;
  }
  const areaToken = ++areaUpdateToken;
  const coordinates = await geocode(`${area}, USA`);
  if (areaToken !== areaUpdateToken) return;
  if (!coordinates) {
    input.value = lastValidArea;
    showToast("Couldn't locate that search area. Try a city and state.");
    return;
  }
  lastValidArea = area;
  renderJobs();
  await refreshMap();
  showToast(`Search area set to ${area}.`);
}

// Register page controls once; delegated job-list handlers survive list re-renders.
function attachEvents() {
  $("#add-job-top").addEventListener("click", () => openJobDialog());
  $("#add-job-main").addEventListener("click", () => openJobDialog());
  $("#import-csv").addEventListener("click", () => $("#csv-file").click());
  $("#csv-file").addEventListener("change", importCsvFile);
  $("#clear-applications").addEventListener("click", clearApplications);
  $("#add-source-button").addEventListener("click", openSourceDialog);
  $("#manage-sources-button").addEventListener("click", openSourceDialog);
  $("#job-form").addEventListener("submit", saveJob);
  $("#scan-job-description").addEventListener("click", () => scanJobDescription());
  $("#job-description").addEventListener("input", () => {
    clearTimeout(descriptionScanTimer);
    if ($("#job-description").value.trim().length < 30) return;
    descriptionScanTimer = setTimeout(() => scanJobDescription({ notify: false }), 700);
  });
  $("#job-description").addEventListener("blur", () => {
    if ($("#job-description").value.trim().length >= 30) scanJobDescription({ notify: false });
  });
  $("#source-form").addEventListener("submit", saveSource);
  $("#delete-job").addEventListener("click", deleteJob);
  document.querySelectorAll(".close-dialog").forEach((button) => button.addEventListener("click", () => {
    button.closest("dialog").close();
  }));
  [$("#job-search"), $("#company-filter"), $("#view-filter")].forEach((control) =>
    control.addEventListener(control.tagName === "INPUT" ? "input" : "change", renderJobs));
  $("#search-area").addEventListener("change", updateArea);
  $("#search-area").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      updateArea();
    }
  });
  $("#save-home-location").addEventListener("click", saveHomeLocation);
  $("#home-location").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveHomeLocation();
    }
  });
  $("#clear-home-location").addEventListener("click", clearHomeLocation);
  $("#search-radius").addEventListener("change", renderJobs);
  // Card controls are delegated because each render replaces the list's child elements.
  jobList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    if (action === "add") {
      openJobDialog();
      return;
    }
    const card = button.closest("[data-job-id]");
    if (!card) return;
    const id = card.dataset.jobId;
    if (action === "save") toggleSaved(id);
    if (action === "edit") openJobDialog(data.jobs.find((job) => job.id === id));
  });
  jobList.addEventListener("change", (event) => {
    if (event.target.matches('[data-action="status"]')) {
      const id = event.target.closest("[data-job-id]").dataset.jobId;
      setJobStatus(id, event.target.value);
    }
  });
  $("#source-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-source-id]");
    if (button) removeSource(button.dataset.sourceId);
  });
}

// Initialize the map and controls before the first data-driven render.
$("#home-location").value = data.homeLocation;
$("#clear-home-location").classList.toggle("hidden", !data.homeLocation);
initializeMap();
attachEvents();
render();
