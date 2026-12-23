"use strict";

(() => {
  // Each category has a stable label and synonyms used to recognize resume/job terms.}
  function normalize(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function extractSkills(text) {
    const resume = normalize(text);
    return categories
      .filter(({ terms }) => terms.some((term) => resume.includes(term)))
      .map(({ name }) => name);
  }

  function matchForJob(job, resumeSkills) {
    if (!Array.isArray(resumeSkills) || resumeSkills.length === 0) return null;
    const description = normalize(`${job.title || ""} ${job.description || ""}`);
    if (!job.description || !description) return null;
    const found = categories.filter(({ terms }) => terms.some((term) => description.includes(term)));
    if (!found.length) return { score: null, matched: [], missing: [], total: 0 };
    const resumeSkillSet = new Set(resumeSkills);
    // The percentage is the share of recognized job requirements present in the resume.
    const matched = found.filter(({ name }) => resumeSkillSet.has(name));
    const missing = found.filter(({ name }) => !resumeSkillSet.has(name));
    return {
      score: Math.round(matched.length / found.length * 100),
      matched: matched.map(({ name }) => name),
      missing: missing.map(({ name }) => name),
      total: found.length
    };
  }

  window.CareerMatcher = { extractSkills, matchForJob };
})();
