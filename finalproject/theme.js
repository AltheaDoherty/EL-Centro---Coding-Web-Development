"use strict";

(() => {
  // Read the saved choice before styles render to avoid a light-to-dark flash.
  const storageKey = "career-tracker-theme-v1";
  const root = document.documentElement;
  const allowedThemes = new Set(["light", "dark"]);
  let theme = "light";
  let storageError = "";

  try {
    const savedTheme = localStorage.getItem(storageKey);
    if (allowedThemes.has(savedTheme)) theme = savedTheme;
  } catch (error) {
    console.error("Could not read the saved theme preference.", error);
    storageError = "Theme preference could not be read from this browser.";
  }

  function applyTheme(nextTheme) {
    theme = nextTheme;
    root.dataset.theme = theme;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = theme === "dark" ? "#171821" : "#464655";

    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      const nextLabel = theme === "dark" ? "Light theme" : "Dark theme";
      button.setAttribute("aria-label", `Switch to ${nextLabel.toLowerCase()}`);
      button.title = `Switch to ${nextLabel.toLowerCase()}`;
      const icon = button.querySelector(".theme-toggle-icon");
      const label = button.querySelector(".theme-toggle-label");
      if (icon) icon.textContent = theme === "dark" ? "☀" : "☾";
      if (label) label.textContent = nextLabel;
    });
  }

  applyTheme(theme);

  function attachThemeToggle() {
    const status = document.querySelector("#theme-status");
    if (storageError && status) status.textContent = storageError;
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        applyTheme(theme === "dark" ? "light" : "dark");
        try {
          // Theme preference is stored separately from jobs and resume-skill data.
          localStorage.setItem(storageKey, theme);
          if (status) status.textContent = `${theme === "dark" ? "Dark" : "Light"} theme enabled.`;
        } catch (error) {
          console.error("Could not save the theme preference.", error);
          if (status) status.textContent = "Theme changed for this visit, but the preference could not be saved.";
        }
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attachThemeToggle, { once: true });
  } else {
    attachThemeToggle();
  }
})();
