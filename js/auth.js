(function () {
  const cloud = window.AzmoonCloud;
  const app = window.AzmoonApp;
  const escape = app.escapeHtml;

  document.querySelectorAll("[data-password-toggle]").forEach(button => button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.passwordToggle);
    if (!input) return;
    const showing = input.type === "password";
    input.type = showing ? "text" : "password";
    button.textContent = showing ? "پنهان" : "نمایش";
    button.setAttribute("aria-label", showing ? "پنهان کردن رمز عبور" : "نمایش رمز عبور");
    button.setAttribute("aria-pressed", String(showing));
  }));

  const registerForm = document.getElementById("registerForm");
  if (registerForm) registerForm.addEventListener("submit", async event => {
    event.preventDefault();
    const values = new FormData(registerForm);
    const submit = registerForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const username = String(values.get("username") || "").trim().toLowerCase();
      await cloud.register({
        username,
        fullName: String(values.get("fullName") || "").trim(),
        password: String(values.get("password") || "")
      });
      window.AzmoonStorage.rememberUsername(username);
      const legacy = cloud.prepareLegacyResults(username);
      const oldAccount = storageLegacyAccountExists(username);
      location.href = legacy.length || oldAccount ? "migrate.html" : "dashboard.html";
    } catch (error) {
      app.toast(error.message, "error");
      submit.disabled = false;
    }
  });

  const loginForm = document.getElementById("loginForm");
  if (loginForm) loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const values = new FormData(loginForm);
    const submit = loginForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      await cloud.login({
        username: String(values.get("username") || "").trim().toLowerCase(),
        password: String(values.get("password") || "")
      });
      if (values.get("rememberUsername") === "on") {
        window.AzmoonStorage.rememberUsername(String(values.get("username") || "").trim());
      } else {
        window.AzmoonStorage.forgetRememberedUsername();
      }
      location.href = "dashboard.html";
    } catch (error) {
      app.toast(error.message, "error");
      submit.disabled = false;
    }
  });
  if (loginForm) {
    const remembered = window.AzmoonStorage.rememberedUsername();
    if (remembered) {
      loginForm.elements.username.value = remembered;
      loginForm.elements.rememberUsername.checked = true;
    }
  }

  if (location.pathname.endsWith("logout.html")) {
    cloud.logout().catch(error => console.warn("Server-side logout did not complete.", error)).finally(() => location.replace("index.html"));
  }

  if (location.pathname.endsWith("dashboard.html")) initializeDashboard();

  function storageLegacyAccountExists(username) {
    return window.AzmoonStorage.users().some(user => user.username === username);
  }

  async function initializeDashboard() {
    if (!app.requireLogin()) return;
    let user = cloud.current();
    let results;
    try {
      user = await cloud.me();
      results = await cloud.results();
    } catch (error) {
      if (!navigator.onLine) results = cloud.getCachedResults(user);
      else {
        app.toast(error.message, "error");
        results = cloud.getCachedResults(user);
      }
    }
    if (!cloud.current()) {
      location.href = "login.html";
      return;
    }
    if (!user) {
      location.href = "login.html";
      return;
    }
    const heading = document.getElementById("welcomeTitle");
    if (heading) heading.textContent = `سلام ${user.fullName}!`;
    const average = results.length ? Math.round(results.reduce((sum, result) => sum + result.percent, 0) / results.length) : 0;
    const stats = document.getElementById("statsGrid");
    if (stats) stats.innerHTML = `
      <div class="stat-card"><strong>${app.persian(results.length)}</strong><span>آزمون انجام‌شده</span></div>
      <div class="stat-card"><strong>${app.persian(average)}٪</strong><span>میانگین عملکرد</span></div>
      <div class="stat-card"><strong>${app.persian(results.reduce((sum, result) => sum + result.correct, 0))}</strong><span>پاسخ صحیح</span></div>
      <div class="stat-card"><strong>${escape(results.length ? results[0].lesson : "—")}</strong><span>آخرین درس</span></div>`;
    const recent = document.getElementById("recentExams");
    if (recent) recent.innerHTML = results.length ? results.slice(0, 4).map(result => `
      <div class="question-card-head" style="padding:10px 0;border-bottom:1px solid var(--line)">
        <div><strong>${escape(result.lesson)}</strong><br><small class="muted">${new Date(result.date).toLocaleDateString("fa-IR")}</small></div>
        <strong>${app.persian(result.percent)}٪</strong>
      </div>`).join("") : '<div class="empty">هنوز آزمونی انجام نداده‌ای.</div>';
    const sync = document.getElementById("syncStatus");
    const renderSync = () => {
      if (!sync) return;
      sync.textContent = cloud.getCachedResults(user).some(result => result.syncStatus !== "synced") || !navigator.onLine
        ? "برخی تغییرها محلی و در انتظار همگام‌سازی هستند."
        : "نتیجه‌ها همگام هستند.";
    };
    renderSync();
    window.addEventListener("azmoon:sync", renderSync);
    window.addEventListener("online", renderSync);
    window.addEventListener("offline", renderSync);

    const remediationButton = document.getElementById("remediationBtn");
    if (remediationButton) remediationButton.onclick = () => {
      const last = results[0];
      if (!last || !last.wrongIds?.length) {
        app.toast("ابتدا آزمونی با پاسخ اشتباه انجام بده.");
        return;
      }
      sessionStorage.setItem("remediationIds", JSON.stringify(last.wrongIds));
      location.href = "exam.html?action=remediation";
    };

    const profileForm = document.getElementById("profileForm");
    if (profileForm) {
      profileForm.elements.fullName.value = user.fullName;
      profileForm.addEventListener("submit", async event => {
        event.preventDefault();
        const button = profileForm.querySelector('[type="submit"]');
        button.disabled = true;
        try {
          user = await cloud.updateProfile({ fullName: profileForm.elements.fullName.value.trim() });
          heading.textContent = `سلام ${user.fullName}!`;
          app.toast("پروفایل ذخیره شد.");
        } catch (error) {
          app.toast(error.message, "error");
        } finally {
          button.disabled = false;
        }
      });
    }

    const passwordForm = document.getElementById("passwordForm");
    if (passwordForm) passwordForm.addEventListener("submit", async event => {
      event.preventDefault();
      const values = new FormData(passwordForm);
      const button = passwordForm.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        await cloud.updatePassword({
          currentPassword: String(values.get("currentPassword") || ""),
          newPassword: String(values.get("newPassword") || "")
        });
        passwordForm.reset();
        app.toast("رمز عبور تغییر کرد؛ نشست‌های دیگر خارج شدند.");
      } catch (error) {
        app.toast(error.message, "error");
      } finally {
        button.disabled = false;
      }
    });

    const exportBackup = document.getElementById("exportUserBackup");
    const importBackup = document.getElementById("importUserBackup");
    const backupFile = document.getElementById("userBackupFile");
    if (exportBackup && importBackup && backupFile) {
      exportBackup.onclick = async () => {
        try {
          const currentResults = await cloud.results();
          app.downloadJSON({
            format: "azmoon-yar-user-backup",
            schemaVersion: 1,
            profile: { username: user.username, fullName: user.fullName },
            results: currentResults.map(({ syncStatus, ...result }) => result),
            exportedAt: new Date().toISOString()
          }, "azmoon-yar-user-backup.json");
        } catch (error) {
          app.toast(error.message, "error");
        }
      };
      importBackup.onclick = () => backupFile.click();
      backupFile.onchange = async () => {
        const file = backupFile.files[0];
        if (!file) return;
        try {
          const backup = JSON.parse(await file.text());
          if (backup.format !== "azmoon-yar-user-backup" || backup.schemaVersion !== 1 || !Array.isArray(backup.results)) {
            throw new Error("ساختار فایل پشتیبان معتبر نیست.");
          }
          if (!confirm(`${backup.results.length} نتیجه به حساب فعلی وارد شود؟ داده‌های موجود حذف نمی‌شوند.`)) return;
          for (let index = 0; index < backup.results.length; index += 100) {
            await cloud.importLegacyResults(backup.results.slice(index, index + 100));
          }
          app.toast("بازیابی انجام شد.");
          location.reload();
        } catch (error) {
          app.toast(error.message, "error");
        } finally {
          backupFile.value = "";
        }
      };
    }
  }
})();
