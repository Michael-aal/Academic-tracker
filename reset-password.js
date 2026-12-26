(() => {
  "use strict";
  const API_BASE = (window.AT_API_BASE || (["localhost", "127.0.0.1"].includes(window.location.hostname) ? window.location.origin : "https://academic-tracker-0b2q.onrender.com")).replace(/\/$/, "");
  const $ = id => document.getElementById(id);

  function showBox(box, otherBox, text) {
    otherBox.classList.remove("show");
    box.textContent = text;
    box.classList.add("show");
  }

  // Extract token from the URL fragment so it is never sent in Referer headers or server logs.
  const hashParams = new URLSearchParams((window.location.hash || "").replace(/^#/, ""));
  const resetToken = (hashParams.get("token") || "").trim();

  if (resetToken) {
    // Strip token from the visible address bar immediately.
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    $("request-section").hidden = true;
    $("reset-section").hidden = false;

    const resetForm = $("recovery-reset-form");
    const resetSubmit = $("reset-submit");
    resetForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const newPassword = $("new-password").value;
      const confirmPassword = $("confirm-password").value;
      if (newPassword.length < 10) {
        return showBox($("reset-error"), $("reset-success"), "Password must be at least 10 characters.");
      }
      if (newPassword !== confirmPassword) {
        return showBox($("reset-error"), $("reset-success"), "Passwords do not match.");
      }
      resetSubmit.disabled = true;
      resetSubmit.textContent = "Updating password…";
      try {
        const response = await fetch(API_BASE + "/api/auth/recovery-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: resetToken, newPassword })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || "Could not reset your password.");
        }
        resetForm.reset();
        resetSubmit.disabled = true;
        showBox($("reset-success"), $("reset-error"), data.message || "Your password has been updated. You can now sign in.");
      } catch (error) {
        resetSubmit.disabled = false;
        showBox($("reset-error"), $("reset-success"), error instanceof TypeError ? "Could not reach the server. Please check your connection." : error.message);
      } finally {
        if (!resetSubmit.disabled) resetSubmit.textContent = "Update my password →";
        else resetSubmit.textContent = "Password updated";
      }
    });
    return;
  }

  const requestForm = $("recovery-request-form");
  const requestSubmit = $("rec-submit");
  requestForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = $("rec-email").value.trim().toLowerCase();
    const note = $("rec-note").value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return showBox($("rec-error"), $("rec-success"), "Enter a valid email address.");
    }
    requestSubmit.disabled = true;
    requestSubmit.textContent = "Submitting…";
    try {
      const response = await fetch(API_BASE + "/api/auth/recovery-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, note })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || "Could not submit your recovery request.");
      }
      requestForm.reset();
      showBox($("rec-success"), $("rec-error"), data.message || "If an account matches that email, your request has been queued for administrator review.");
    } catch (error) {
      showBox($("rec-error"), $("rec-success"), error instanceof TypeError ? "Could not reach the server. Please check your connection." : error.message);
    } finally {
      requestSubmit.disabled = false;
      requestSubmit.textContent = "Submit recovery request →";
    }
  });
})();
