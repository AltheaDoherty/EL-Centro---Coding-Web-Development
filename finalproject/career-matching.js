"use strict";

(() => {
  function normalize(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function containsTerm(text, term) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`).test(text);
  }

  function extractSkills(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const skillsHeading = /^\s*(?:#{1,6}\s*)?(?:technical\s+skills|core\s+competencies|technical\s+competencies|competencies|skills|technologies|tools)\s*:?\s*(.*)$/i;
    const sectionHeading = /^\s*(?:#{1,6}\s*)?(?:professional\s+summary|summary|professional\s+experience|work\s+experience|experience|employment(?:\s+history)?|work\s+history|education|academic\s+background|certifications?(?:\s+and\s+licenses)?|licenses|projects|selected\s+projects|volunteer\s+experience|awards|references)\s*:?\s*$/i;
    const headingIndex = lines.findIndex((line) => skillsHeading.test(line));
    if (headingIndex === -1) return [];

    const skills = [];
    for (let index = headingIndex; index < lines.length; index += 1) {
      const line = lines[index].trim();
      if (index > headingIndex && sectionHeading.test(line)) break;
      const content = index === headingIndex ? line.replace(skillsHeading, "$1") : line;
      content.split(/[,;|•▪◦]+/)
        .map((skill) => skill.replace(/^\s*[-*]+\s*/, "").trim())
        .filter(Boolean)
        .forEach((skill) => skills.push(skill));
    }

    const uniqueSkills = new Map();
    skills.forEach((skill) => {
      const key = normalize(skill);
      if (key && !uniqueSkills.has(key)) uniqueSkills.set(key, skill);
    });
    return [...uniqueSkills.values()];
  }

  function matchForJob(job, resumeSkills) {
    if (!Array.isArray(resumeSkills) || resumeSkills.length === 0) return null;
    const description = normalize(`${job.title || ""} ${job.description || ""}`);
    if (!job.description || !description) return null;
    const skills = [...new Set(resumeSkills.filter((skill) => typeof skill === "string" && normalize(skill)))];
    if (!skills.length) return null;
    const matched = skills.filter((skill) => containsTerm(description, normalize(skill)));
    const missing = skills.filter((skill) => !containsTerm(description, normalize(skill)));
    return {
      score: Math.round(matched.length / skills.length * 100),
      matched,
      missing,
      total: skills.length
    };
  }

  window.CareerMatcher = { extractSkills, matchForJob };
})();
