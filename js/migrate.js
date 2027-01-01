(function () {
  if (!AzmoonApp.requireLogin()) return;
  const user = AzmoonCloud.current();
  const list = document.getElementById("migrationList");
  const button = document.getElementById("confirmMigration");
  const status = document.getElementById("migrationStatus");
  const escape = AzmoonApp.escapeHtml;
  const results = AzmoonCloud.prepareLegacyResults(user.username);
  const hasLegacyAccount = AzmoonStorage.users().some(item => item.username === user.username);
  if (!results.length) {
    list.innerHTML = '<div class="empty">نتیجهٔ محلی برای این نام کاربری پیدا نشد.</div>';
    if (!hasLegacyAccount) return;
    status.textContent = "حساب قدیمی این مرورگر پیدا شد؛ رمز خام را می‌توان پس از تأیید از این دستگاه پاک کرد.";
  } else {
    list.innerHTML = results.map((result, index) => `
      <label class="question-card">
        <input type="checkbox" data-index="${index}" checked>
        <strong>${escape(result.lesson)}</strong>
        <span class="tag">${AzmoonApp.persian(result.count)} سؤال</span>
        <span>${new Date(result.date).toLocaleString("fa-IR")}</span>
        <span>نمره: ${AzmoonApp.persian(result.percent)}٪</span>
      </label>`).join("");
  }
  button.disabled = !results.length && !hasLegacyAccount;
  button.onclick = async () => {
    const selected = [...list.querySelectorAll("input:checked")].map(input => results[Number(input.dataset.index)]);
    if (!selected.length && !hasLegacyAccount) {
      AzmoonApp.toast("حداقل یک نتیجه را انتخاب کنید.", "error");
      return;
    }
    if (!confirm(`${selected.length} نتیجه به حساب ${user.username} منتقل شود؟ نسخهٔ محلی نتیجه‌ها حذف نمی‌شود.`)) return;
    button.disabled = true;
    try {
      for (let index = 0; index < selected.length; index += 100) {
        await AzmoonCloud.importLegacyResults(selected.slice(index, index + 100));
      }
      if (hasLegacyAccount && document.getElementById("clearLegacyPassword").checked) AzmoonStorage.clearLegacyPassword(user.username);
      status.textContent = `${AzmoonApp.persian(selected.length)} نتیجه منتقل شد. نسخهٔ محلی نتیجه‌ها حفظ شده است.`;
      AzmoonApp.toast("انتقال با موفقیت انجام شد.");
      setTimeout(() => { location.href = "dashboard.html"; }, 1200);
    } catch (error) {
      status.textContent = error.message;
      AzmoonApp.toast(error.message, "error");
      button.disabled = false;
    }
  };
  document.getElementById("cancelMigration").onclick = () => { location.href = "dashboard.html"; };
})();
