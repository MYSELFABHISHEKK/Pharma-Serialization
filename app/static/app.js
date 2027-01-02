// BT SN Portal - Frontend Logic

let registeredProducts = [];
let registeredGtins = [];
let registeredLines = [];
let registeredBatches = [];
let registeredManufacturers = [];
let registeredPlants = [];
window.registeredLines = registeredLines;
window.registeredBatches = registeredBatches;
window.registeredManufacturers = registeredManufacturers;
window.registeredPlants = registeredPlants;
let currentProductFormMode = "ADD"; // "ADD" or "EDIT"
let currentProductFormId = "";
let currentGtinFormMode = "ADD"; // "ADD" or "EDIT"
let currentGtinFormId = "";
let currentMfgFormMode = "ADD"; // "ADD" or "EDIT"
let currentMfgFormId = "";
let currentPlantFormMode = "ADD"; // "ADD" or "EDIT"
let currentPlantFormId = "";

// Image base64 caching
let productBase64Image = "";

function safeAddListener(id, event, handler) {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener(event, handler);
    }
}

// ==========================================================================
// 21 CFR PART 11 AUTHENTICATION, RBAC & SESSION GOVERNANCE
// ==========================================================================
const AUTH_TOKEN_KEY = "bt_sn_auth_token";
const AUTH_USER_KEY = "bt_sn_auth_user";

function getAuthToken() {
    return localStorage.getItem(AUTH_TOKEN_KEY) || sessionStorage.getItem(AUTH_TOKEN_KEY);
}

function getAuthUser() {
    try {
        const u = localStorage.getItem(AUTH_USER_KEY) || sessionStorage.getItem(AUTH_USER_KEY);
        return u ? JSON.parse(u) : null;
    } catch {
        return null;
    }
}

function setAuthSession(token, user, rememberMe = true) {
    clearAuthSession();
    const storage = rememberMe ? localStorage : sessionStorage;
    storage.setItem(AUTH_TOKEN_KEY, token);
    storage.setItem(AUTH_USER_KEY, JSON.stringify(user));
    try {
        document.cookie = `bt_sn_auth_token=${encodeURIComponent(token)}; path=/; SameSite=Lax`;
    } catch (e) {}
}

function clearAuthSession() {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(AUTH_USER_KEY);
    try {
        document.cookie = "bt_sn_auth_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    } catch (e) {}
}

// Sync existing session token to cookie for seamless browser file downloads
try {
    const existingToken = getAuthToken();
    if (existingToken) {
        document.cookie = `bt_sn_auth_token=${encodeURIComponent(existingToken)}; path=/; SameSite=Lax`;
    }
} catch (e) {}

function isAuthenticated() {
    return !!getAuthToken();
}

// Universal authenticated file downloader for reports and exports
window.downloadAuthenticatedFile = async function(url, defaultFilename) {
    try {
        const token = getAuthToken();
        const headers = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const res = await fetch(url, { headers });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            alert(`Download failed (${res.status}): ${err.detail || res.statusText}`);
            return;
        }
        let filename = defaultFilename || "export.csv";
        const disposition = res.headers.get("Content-Disposition");
        if (disposition && disposition.indexOf("filename=") !== -1) {
            const match = disposition.match(/filename=["']?([^"';]+)["']?/);
            if (match && match[1]) filename = match[1];
        }
        const blob = await res.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.style.display = "none";
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 2000);
    } catch (err) {
        alert("Download error: " + err.message);
    }
};

// Global fetch interceptor ensuring all API requests include 21 CFR Part 11 Bearer credentials
const originalFetch = window.fetch;
window.fetch = async function (url, options = {}) {
    const token = getAuthToken();
    if (token) {
        options = options || {};
        options.headers = options.headers || {};
        if (options.headers instanceof Headers) {
            if (!options.headers.has("Authorization")) {
                options.headers.set("Authorization", `Bearer ${token}`);
            }
        } else if (Array.isArray(options.headers)) {
            options.headers.push(["Authorization", `Bearer ${token}`]);
        } else {
            if (!options.headers["Authorization"]) {
                options.headers["Authorization"] = `Bearer ${token}`;
            }
        }
    }
    const res = await originalFetch(url, options);
    if (res.status === 401 && typeof url === "string" && !url.includes("/api/v1/auth/login") && !url.includes("/api/v1/auth/demo-users")) {
        if (token) {
            clearAuthSession();
            updateAuthUI();
            showAuthOverlay();
            setAuthError("Session has expired or credentials were invalidated. Please sign in again.");
        }
    }
    return res;
};

function hasPermission(moduleKey, actionKey = "view") {
    const user = getAuthUser();
    if (!user) return false;
    const roleStr = (user.role || "").toLowerCase();
    if (user.username === "admin" || roleStr.includes("administrator") || roleStr.includes("lead")) {
        return true;
    }
    const perms = user.permissions || {};
    const modActions = perms[moduleKey] || [];
    return modActions.includes(actionKey);
}

window.hasPermission = hasPermission;

function filterNavigationByPermissions() {
    const user = getAuthUser();
    if (!user) return;

    // Navigation dropdown toggles
    const productsDropdown = document.querySelector("#sub-add-product")?.closest(".portal-nav-dropdown");
    if (productsDropdown) {
        productsDropdown.style.display = hasPermission("products", "view") ? "" : "none";
    }
    const linesDropdown = document.querySelector("#sub-add-line")?.closest(".portal-nav-dropdown");
    if (linesDropdown) {
        linesDropdown.style.display = hasPermission("lines", "view") ? "" : "none";
    }
    const batchesDropdown = document.querySelector("#sub-add-batch")?.closest(".portal-nav-dropdown");
    if (batchesDropdown) {
        batchesDropdown.style.display = hasPermission("batches", "view") ? "" : "none";
    }
    const canReports = hasPermission("reports", "view") || hasPermission("audit_logs", "view");
    const canVerif = hasPermission("verification", "view");
    const canSgtin = hasPermission("sgtin", "view");

    const reportsDropdown = document.querySelector("#sub-audit-logs")?.closest(".portal-nav-dropdown");
    if (reportsDropdown) {
        reportsDropdown.style.display = (canReports || canVerif || canSgtin) ? "" : "none";
    }
    const verifBtn = document.querySelector('[data-view="view-verification"]');
    if (verifBtn) {
        verifBtn.style.display = canVerif ? "" : "none";
    }
    const sgtinBtn = document.querySelector('[data-view="view-sgtin"]');
    if (sgtinBtn) {
        sgtinBtn.style.display = canSgtin ? "" : "none";
    }
    const verifNested = document.getElementById("nested-menu-verification");
    if (verifNested) {
        verifNested.style.display = (canVerif || canSgtin) ? "" : "none";
    }

    // Sub-items based on specific action permissions
    const subAddProd = document.getElementById("sub-add-product");
    if (subAddProd) subAddProd.style.display = hasPermission("products", "create") ? "" : "none";

    const subManageProd = document.getElementById("sub-manage-products");
    if (subManageProd) subManageProd.style.display = hasPermission("products", "view") ? "" : "none";

    const subAddGtin = document.getElementById("sub-add-gtin");
    if (subAddGtin) subAddGtin.style.display = hasPermission("gtin_store", "create") ? "" : "none";

    const subManageGtin = document.getElementById("sub-manage-gtins");
    if (subManageGtin) subManageGtin.style.display = hasPermission("gtin_store", "view") ? "" : "none";

    const subImportSn = document.getElementById("sub-import-sn");
    if (subImportSn) subImportSn.style.display = hasPermission("code_pool", "import") ? "" : "none";

    const prodNested = document.getElementById("nested-menu-product");
    if (prodNested) {
        const canProd = hasPermission("products", "view") || hasPermission("products", "create");
        prodNested.style.display = canProd ? "" : "none";
    }
    const gtinNested = document.getElementById("nested-menu-gtin");
    if (gtinNested) {
        const canGtin = hasPermission("gtin_store", "view") || hasPermission("gtin_store", "create");
        gtinNested.style.display = canGtin ? "" : "none";
    }
    const lineNested = document.getElementById("nested-menu-line");
    if (lineNested) {
        const canLine = hasPermission("lines", "view") || hasPermission("lines", "create");
        lineNested.style.display = canLine ? "" : "none";
    }

    const subAddLine = document.getElementById("sub-add-line");
    if (subAddLine) subAddLine.style.display = hasPermission("lines", "create") ? "" : "none";

    const subAddBatch = document.getElementById("sub-add-batch");
    if (subAddBatch) subAddBatch.style.display = hasPermission("batches", "create") ? "" : "none";

    const adminDropdown = document.getElementById("nav-dropdown-admin");
    const canUserMgmt = hasPermission("user_management", "view");
    const canRoles = hasPermission("roles", "view");
    const canMasterData = canUserMgmt || hasPermission("products", "create");
    const canImportSn = hasPermission("code_pool", "import");
    const canAddIo = hasPermission("lines", "view");
    if (adminDropdown) {
        adminDropdown.style.display = (canUserMgmt || canRoles || canMasterData || canImportSn || canAddIo) ? "" : "none";
    }
    const adminTab = document.getElementById("nav-btn-users");
    if (adminTab) adminTab.style.display = canUserMgmt ? "" : "none";
    const rolesTab = document.getElementById("nav-btn-roles");
    if (rolesTab) rolesTab.style.display = canRoles ? "" : "none";
    const subAddMfg = document.getElementById("sub-add-manufacturer");
    if (subAddMfg) subAddMfg.style.display = canMasterData ? "" : "none";
    const subAddPlant = document.getElementById("sub-add-plant");
    if (subAddPlant) subAddPlant.style.display = canMasterData ? "" : "none";
    const subAddIo = document.getElementById("sub-add-io");
    if (subAddIo) subAddIo.style.display = canAddIo ? "" : "none";
}

function showAuthOverlay() {
    const overlay = document.getElementById("auth-overlay");
    if (overlay) {
        overlay.classList.remove("hidden");
        overlay.style.display = "flex";
        const errBanner = document.getElementById("auth-error-banner");
        if (errBanner) errBanner.classList.add("hidden");
        const uInput = document.getElementById("login-username");
        if (uInput) setTimeout(() => uInput.focus(), 150);
    }
}

function hideAuthOverlay() {
    const overlay = document.getElementById("auth-overlay");
    if (overlay) {
        overlay.classList.add("hidden");
        overlay.style.display = "none";
    }
}

window.showAuthOverlay = showAuthOverlay;
window.hideAuthOverlay = hideAuthOverlay;
window.isAuthenticated = isAuthenticated;
window.getAuthToken = getAuthToken;
window.getAuthUser = getAuthUser;

function setAuthError(msg) {
    const errBanner = document.getElementById("auth-error-banner");
    const errText = document.getElementById("auth-error-text");
    if (errBanner && errText) {
        errText.textContent = msg || "Authentication failed. Access rejected.";
        errBanner.classList.remove("hidden");
    }
}

let sessionClockTimer = null;

function formatLiveSessionDateTime(now = new Date()) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const day = String(now.getDate()).padStart(2, "0");
    const mon = months[now.getMonth()];
    const year = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    return {
        dateStr: `${day} ${mon} ${year}`,
        timeStr: `${hh}:${mm}:${ss}`
    };
}

function updateLiveSessionClockElements() {
    const timeEl = document.getElementById("session-live-time");
    const dateEl = document.getElementById("session-live-date");
    if (!timeEl && !dateEl) return;
    const { dateStr, timeStr } = formatLiveSessionDateTime(new Date());
    if (timeEl) timeEl.textContent = timeStr;
    if (dateEl) dateEl.textContent = dateStr;
}

function startSessionClock() {
    stopSessionClock();
    updateLiveSessionClockElements();
    sessionClockTimer = setInterval(updateLiveSessionClockElements, 1000);
}

function stopSessionClock() {
    if (sessionClockTimer !== null) {
        clearInterval(sessionClockTimer);
        sessionClockTimer = null;
    }
}

function updateAuthUI() {
    const user = getAuthUser();
    const wrapper = document.getElementById("auth-header-wrapper");
    const adminDropdown = document.getElementById("nav-dropdown-admin");
    const adminTab = document.getElementById("nav-btn-users");
    const rolesTab = document.getElementById("nav-btn-roles");

    if (user && isAuthenticated()) {
        const initials = (user.full_name || user.username || "U")
            .split(" ")
            .filter(Boolean)
            .slice(0, 2)
            .map(w => w[0].toUpperCase())
            .join("");
        const { dateStr, timeStr } = formatLiveSessionDateTime(new Date());

        if (wrapper) {
            wrapper.innerHTML = `
                <div class="user-session-badge" title="Authenticated session for ${escapeHtml(user.email || user.username)}">
                    <div class="user-avatar-circle">${escapeHtml(initials)}</div>
                    <div class="user-session-info">
                        <span class="user-session-name">${escapeHtml(user.full_name || user.username)}</span>
                        <div class="user-session-sub">
                            <span class="user-session-role">${escapeHtml(user.role || 'Operator')}</span>
                            <span class="user-session-plant">${escapeHtml(user.plant || 'TESTPLANT')}</span>
                        </div>
                    </div>
                    <div class="user-session-clock" aria-live="off" title="Live workstation date and 24-hour system time">
                        <div class="session-clock-time-row">
                            <span class="session-clock-dot" aria-hidden="true"></span>
                            <span class="session-clock-time" id="session-live-time">${escapeHtml(timeStr)}</span>
                        </div>
                        <span class="session-clock-date" id="session-live-date">${escapeHtml(dateStr)}</span>
                    </div>
                    <button type="button" class="btn-user-signout" id="btn-header-logout" title="Sign out of serialization portal">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                        <span>Sign Out</span>
                    </button>
                </div>
            `;
            const logoutBtn = document.getElementById("btn-header-logout");
            if (logoutBtn) logoutBtn.addEventListener("click", handleLogout);
            startSessionClock();
        }

        const canUserMgmt = hasPermission("user_management", "view");
        const canRoles = hasPermission("roles", "view");
        const canImportSn = hasPermission("code_pool", "import");
        const canAddIo = hasPermission("lines", "view");
        if (adminDropdown) {
            adminDropdown.style.display = (canUserMgmt || canRoles || canImportSn || canAddIo) ? "" : "none";
        }
        if (adminTab) {
            adminTab.style.display = canUserMgmt ? "" : "none";
        }
        if (rolesTab) {
            rolesTab.style.display = canRoles ? "" : "none";
        }

        filterNavigationByPermissions();

        if (user.require_password_change) {
            showMandatoryPwdChangeModal();
        }
    } else {
        stopSessionClock();
        if (wrapper) {
            wrapper.innerHTML = `
                <button type="button" class="btn-nav-signin" id="btn-header-login">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                    <span>Sign In</span>
                </button>
            `;
            const loginBtn = document.getElementById("btn-header-login");
            if (loginBtn) loginBtn.addEventListener("click", showAuthOverlay);
        }
        if (adminDropdown) adminDropdown.style.display = "none";
        if (adminTab) adminTab.style.display = "none";
        if (rolesTab) rolesTab.style.display = "none";
    }
}

async function verifySession() {
    const token = getAuthToken();
    if (!token) {
        updateAuthUI();
        return false;
    }
    try {
        const res = await fetch("/api/v1/auth/me");
        if (res.ok) {
            const user = await res.json();
            try {
                const pRes = await fetch("/api/v1/auth/me/permissions");
                if (pRes.ok) {
                    const pData = await pRes.json();
                    user.permissions = pData.permissions || {};
                    user.require_password_change = pData.require_password_change || false;
                }
            } catch (e) {
                console.warn("Could not refresh permissions:", e);
            }
            setAuthSession(token, user, true);
            updateAuthUI();
            return true;
        } else {
            clearAuthSession();
            updateAuthUI();
            return false;
        }
    } catch (err) {
        console.warn("Session verification network issue:", err);
        if (getAuthUser()) {
            updateAuthUI();
            return true;
        }
        clearAuthSession();
        updateAuthUI();
        return false;
    }
}

async function handleLoginSubmit(e) {
    if (e) e.preventDefault();
    const uInput = document.getElementById("login-username");
    const pInput = document.getElementById("login-password");
    const rememberBox = document.getElementById("login-remember");
    const spinner = document.getElementById("login-spinner");
    const btnText = document.getElementById("login-btn-text");
    const submitBtn = document.getElementById("btn-submit-login");

    const identifier = uInput ? uInput.value.trim() : "";
    const password = pInput ? pInput.value : "";
    const rememberMe = rememberBox ? rememberBox.checked : true;

    if (!identifier || !password) {
        setAuthError("Please provide both User ID and password.");
        return;
    }

    if (spinner) spinner.classList.remove("hidden");
    if (btnText) btnText.textContent = "Verifying Credentials...";
    if (submitBtn) submitBtn.disabled = true;

    try {
        const res = await fetch("/api/v1/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username_or_email: identifier,
                password: password,
                remember_me: rememberMe
            })
        });

        if (res.ok) {
            const data = await res.json();
            const userObj = data.user || {};
            userObj.permissions = data.permissions || {};
            userObj.require_password_change = data.require_password_change || false;
            setAuthSession(data.access_token || data.token, userObj, rememberMe);
            hideAuthOverlay();
            updateAuthUI();
            loadAllData();

            if (pInput) pInput.value = "";

            if (userObj.require_password_change) {
                showMandatoryPwdChangeModal();
            } else {
                const serSection = document.getElementById("serialization");
                if (serSection) {
                    serSection.scrollIntoView({ behavior: "smooth" });
                }
            }
        } else {
            const err = await res.json().catch(() => ({}));
            setAuthError(err.detail || "Invalid User ID or password. Electronic access rejected.");
        }
    } catch (err) {
        console.error("Login request failed:", err);
        setAuthError("Unable to reach authorization server. Please verify network status.");
    } finally {
        if (spinner) spinner.classList.add("hidden");
        if (btnText) btnText.textContent = "Sign In";
        if (submitBtn) submitBtn.disabled = false;
    }
}

function showMandatoryPwdChangeModal() {
    const modal = document.getElementById("modal-mandatory-pwd-change");
    if (modal) {
        modal.classList.remove("hidden");
        modal.style.display = "flex";
    }
}

window.showMandatoryPwdChangeModal = showMandatoryPwdChangeModal;

async function handleMandatoryPwdChange() {
    const oldP = document.getElementById("change-old-password")?.value;
    const newP = document.getElementById("change-new-password")?.value;
    const confP = document.getElementById("change-confirm-password")?.value;
    const errBanner = document.getElementById("pwd-change-error-banner");
    const errText = document.getElementById("pwd-change-error-text");

    if (!oldP || !newP || !confP) {
        if (errBanner && errText) {
            errText.textContent = "Please fill in all mandatory fields.";
            errBanner.classList.remove("hidden");
        }
        return;
    }
    if (newP !== confP) {
        if (errBanner && errText) {
            errText.textContent = "New passwords do not match. Please re-enter.";
            errBanner.classList.remove("hidden");
        }
        return;
    }
    if (newP.length < 8) {
        if (errBanner && errText) {
            errText.textContent = "New password must be at least 8 characters with upper, lower, digit & special char.";
            errBanner.classList.remove("hidden");
        }
        return;
    }

    try {
        const res = await fetch("/api/v1/auth/change-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ old_password: oldP, new_password: newP })
        });
        if (res.ok) {
            const user = getAuthUser();
            if (user) {
                user.require_password_change = false;
                setAuthSession(getAuthToken(), user, true);
            }
            const modal = document.getElementById("modal-mandatory-pwd-change");
            if (modal) {
                modal.classList.add("hidden");
                modal.style.display = "none";
            }
            alert("Password updated successfully! Welcome to BharatTraq.");
        } else {
            const err = await res.json().catch(() => ({}));
            if (errBanner && errText) {
                errText.textContent = err.detail || "Failed to update password.";
                errBanner.classList.remove("hidden");
            }
        }
    } catch (e) {
        if (errBanner && errText) {
            errText.textContent = "Network error: " + e.message;
            errBanner.classList.remove("hidden");
        }
    }
}

window.handleLoginSubmit = handleLoginSubmit;
window.handleLogout = handleLogout;

async function handleLogout() {
    const token = getAuthToken();
    if (token) {
        try {
            await fetch("/api/v1/auth/logout", {
                method: "POST",
                headers: { "Authorization": `Bearer ${token}` }
            });
        } catch (e) {
            console.warn("Logout notification failed:", e);
        }
    }
    clearAuthSession();
    updateAuthUI();
    showAuthOverlay();
}

// ----------------- Password Visibility Toggle -----------------
let lastPwdToggleTimestamp = 0;
window.togglePasswordVisibility = function (e) {
    if (e) {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    }
    const now = Date.now();
    if (now - lastPwdToggleTimestamp < 120) {
        return; // debounce against accidental double triggers
    }
    lastPwdToggleTimestamp = now;

    const pInput = document.getElementById("login-password");
    const eyeBtn = document.getElementById("btn-toggle-pwd");
    if (!pInput) return;

    const isPwd = (pInput.type === "password" || pInput.getAttribute("type") === "password");
    if (isPwd) {
        pInput.type = "text";
        pInput.setAttribute("type", "text");
        if (eyeBtn) {
            eyeBtn.setAttribute("title", "Hide password");
            eyeBtn.setAttribute("aria-label", "Hide password");
            eyeBtn.innerHTML = `<svg id="pwd-eye-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events: none;"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;
        }
    } else {
        pInput.type = "password";
        pInput.setAttribute("type", "password");
        if (eyeBtn) {
            eyeBtn.setAttribute("title", "Show password");
            eyeBtn.setAttribute("aria-label", "Show password");
            eyeBtn.innerHTML = `<svg id="pwd-eye-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events: none;"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
        }
    }
    try {
        pInput.focus();
    } catch (_) {}
};

function setupAuthListeners() {
    safeAddListener("login-form", "submit", handleLoginSubmit);
    safeAddListener("btn-submit-login", "click", handleLoginSubmit);

    // Password visibility toggle
    safeAddListener("btn-toggle-pwd", "click", (e) => {
        window.togglePasswordVisibility(e);
    });

    // Quick Fill Admin credentials
    safeAddListener("quick-fill-admin", "click", () => {
        const u = document.getElementById("login-username");
        const p = document.getElementById("login-password");
        if (u) u.value = "admin";
        if (p) p.value = "Admin@1234";
        const errBanner = document.getElementById("auth-error-banner");
        if (errBanner) errBanner.classList.add("hidden");
    });

    // Quick Fill Operator credentials
    safeAddListener("quick-fill-operator", "click", () => {
        const u = document.getElementById("login-username");
        const p = document.getElementById("login-password");
        if (u) u.value = "operator";
        if (p) p.value = "Operator@1234";
        const errBanner = document.getElementById("auth-error-banner");
        if (errBanner) errBanner.classList.add("hidden");
    });

    // Browse Documentation Dismiss
    safeAddListener("btn-browse-docs", "click", () => {
        hideAuthOverlay();
        const topEl = document.getElementById("top");
        if (topEl) topEl.scrollIntoView({ behavior: "smooth" });
    });

    // Top Header Sign In button
    safeAddListener("btn-header-login", "click", showAuthOverlay);

    // Prompt login on console navigation if unauthenticated
    const consoleLinks = ["nav-open-portal"];
    consoleLinks.forEach(id => {
        safeAddListener(id, "click", (e) => {
            if (!isAuthenticated()) {
                e.preventDefault();
                showAuthOverlay();
            }
        });
    });
}

// ----------------- Admin User Management & RBAC Governance -----------------
let allRolesList = [];
let availableModulesMetadata = {};
let currentSelectedRoleId = null;

async function loadUsersTable() {
    const tbody = document.getElementById("users-table-body");
    if (!tbody) return;

    tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted">Retrieving authorized users from directory...</td></tr>`;

    try {
        const res = await fetch("/api/v1/auth/users");
        if (!res.ok) throw new Error("Failed to load user directory");
        const users = await res.json();

        if (users.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted">No users found in database.</td></tr>`;
            return;
        }

        tbody.innerHTML = users.map(u => {
            const roleBadge = u.role.includes("Lead") || u.role.includes("Administrator")
                ? `<span class="role-badge role-badge-admin">${escapeHtml(u.role)}</span>`
                : `<span class="role-badge role-badge-user">${escapeHtml(u.role)}</span>`;
            
            const statusBadge = u.is_active
                ? `<span class="status-pill status-active">Active</span>`
                : `<span class="status-pill status-disabled">Disabled</span>`;

            const pwdChangeBadge = u.require_password_change
                ? `<span class="status-pill status-pending">Pending</span>`
                : `<span class="status-pill status-complete">Set</span>`;

            const lastLoginFmt = u.last_login ? new Date(u.last_login).toLocaleString() : "Never";

            return `
                <tr>
                    <td class="cell-id">#${u.id}</td>
                    <td class="cell-mono">${escapeHtml(u.username)}</td>
                    <td class="cell-name">${escapeHtml(u.full_name)}</td>
                    <td>${roleBadge}</td>
                    <td><span class="user-session-plant">${escapeHtml(u.plant || 'TESTPLANT')}</span></td>
                    <td><a href="mailto:${escapeHtml(u.email)}" class="user-email-link">${escapeHtml(u.email)}</a></td>
                    <td>${statusBadge}</td>
                    <td>${pwdChangeBadge}</td>
                    <td><span class="cell-muted">${escapeHtml(lastLoginFmt)}</span></td>
                    <td>
                        <div class="user-actions-group">
                            <button type="button" class="btn-action-small ${u.is_active ? 'btn-deact' : 'btn-act'}" onclick="toggleUserStatus(${u.id}, ${u.is_active})">
                                ${u.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                            <button type="button" class="btn-action-small" onclick="openAdminResetPwdModal(${u.id}, '${escapeHtml(u.username)}')">
                                Reset Pwd
                            </button>
                            <button type="button" class="btn-action-small" onclick="openUserOverridesModal(${u.id}, '${escapeHtml(u.username)}', '${escapeHtml(u.role)}')">
                                Overrides
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join("");
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="10" class="text-center text-danger">Error loading users: ${escapeHtml(err.message)}</td></tr>`;
    }
}

async function toggleUserStatus(userId, isCurrentlyActive) {
    const actionName = isCurrentlyActive ? "deactivate" : "activate";
    const msg = isCurrentlyActive 
        ? "Are you sure you want to deactivate this account? All active workstation sessions will be terminated immediately."
        : "Reactivate this account and permit system login?";
    if (!confirm(msg)) return;

    try {
        const res = await fetch(`/api/v1/auth/users/${userId}/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_active: !isCurrentlyActive })
        });
        if (res.ok) {
            loadUsersTable();
        } else {
            const err = await res.json().catch(() => ({}));
            alert(err.detail || `Failed to ${actionName} user account.`);
        }
    } catch (e) {
        alert("Network error: " + e.message);
    }
}

function openAdminResetPwdModal(userId, username) {
    const modal = document.getElementById("admin-reset-pwd-modal");
    const targetIdEl = document.getElementById("reset-target-user-id");
    const targetUserEl = document.getElementById("reset-target-username");
    const newPwdInput = document.getElementById("reset-new-password");
    const reqChangeBox = document.getElementById("reset-require-change");

    if (targetIdEl) targetIdEl.value = userId;
    if (targetUserEl) targetUserEl.textContent = username;
    if (newPwdInput) newPwdInput.value = "";
    if (reqChangeBox) reqChangeBox.checked = true;

    if (modal) modal.classList.remove("hidden");
}

async function submitAdminResetPassword() {
    const userId = document.getElementById("reset-target-user-id")?.value;
    const newPwd = document.getElementById("reset-new-password")?.value;
    const reqChange = document.getElementById("reset-require-change")?.checked ?? true;

    if (!userId || !newPwd || newPwd.length < 8) {
        alert("Please enter a password of at least 8 characters (including upper, lower, digit & special char).");
        return;
    }

    try {
        const res = await fetch(`/api/v1/auth/users/${userId}/reset-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                new_password: newPwd,
                require_password_change: reqChange
            })
        });

        if (res.ok) {
            const modal = document.getElementById("admin-reset-pwd-modal");
            if (modal) modal.classList.add("hidden");
            loadUsersTable();
            alert("Temporary password has been set. User must update password upon next login.");
        } else {
            const err = await res.json().catch(() => ({}));
            alert(err.detail || "Failed to reset password.");
        }
    } catch (e) {
        alert("Network error: " + e.message);
    }
}

async function openUserOverridesModal(userId, username, roleName) {
    const modal = document.getElementById("user-overrides-modal");
    const targetIdEl = document.getElementById("override-target-user-id");
    const targetUserEl = document.getElementById("override-target-username");
    const targetRoleEl = document.getElementById("override-target-role");
    const tbody = document.getElementById("user-overrides-table-body");

    if (targetIdEl) targetIdEl.value = userId;
    if (targetUserEl) targetUserEl.textContent = username;
    if (targetRoleEl) targetRoleEl.textContent = roleName;
    if (tbody) tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">Loading permissions...</td></tr>`;

    if (modal) modal.classList.remove("hidden");

    try {
        // Fetch permissions matrix metadata
        if (Object.keys(availableModulesMetadata).length === 0) {
            const metaRes = await fetch("/api/v1/auth/permissions-matrix");
            if (metaRes.ok) availableModulesMetadata = await metaRes.json();
        }

        const mods = Object.keys(availableModulesMetadata);
        let rows = [];

        mods.forEach(modKey => {
            const meta = availableModulesMetadata[modKey] || {};
            const actions = meta.actions || [];
            actions.forEach(act => {
                const displayAct = act.replace(/_/g, ' ');
                rows.push(`
                    <tr>
                        <td class="col-module-cell"><span class="module-title">${escapeHtml(meta.name || modKey)}</span></td>
                        <td><span class="action-chip">${escapeHtml(displayAct)}</span></td>
                        <td><span class="cell-muted">Role Default</span></td>
                        <td><span class="cell-muted" id="override-status-${escapeHtml(modKey)}-${escapeHtml(act)}">Inherited</span></td>
                        <td>
                            <button type="button" class="btn-action-small btn-act" onclick="setUserOverride(${userId}, '${escapeHtml(modKey)}', '${escapeHtml(act)}', true)">Grant</button>
                            <button type="button" class="btn-action-small btn-deact" onclick="setUserOverride(${userId}, '${escapeHtml(modKey)}', '${escapeHtml(act)}', false)">Deny</button>
                        </td>
                    </tr>
                `);
            });
        });

        if (tbody) tbody.innerHTML = rows.join("");
    } catch (e) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="5" class="text-danger">Failed to load override matrix: ${escapeHtml(e.message)}</td></tr>`;
    }
}

async function setUserOverride(userId, moduleKey, actionKey, isAllowed) {
    try {
        const res = await fetch(`/api/v1/auth/users/${userId}/permissions`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                module_key: moduleKey,
                action_key: actionKey,
                is_allowed: isAllowed
            })
        });
        if (res.ok) {
            const statusEl = document.getElementById(`override-status-${moduleKey}-${actionKey}`);
            if (statusEl) {
                statusEl.innerHTML = isAllowed 
                    ? `<span style="color:#0b663b; font-weight:700;">Granted</span>`
                    : `<span style="color:#b31d1d; font-weight:700;">Denied</span>`;
            }
        } else {
            const err = await res.json().catch(() => ({}));
            alert(err.detail || "Failed to set permission override.");
        }
    } catch (e) {
        alert("Network error: " + e.message);
    }
}

// ----------------- Roles & Privileges (RBAC) -----------------
async function loadRolesView() {
    try {
        const [rolesRes, metaRes] = await Promise.all([
            fetch("/api/v1/auth/roles"),
            fetch("/api/v1/auth/permissions-matrix")
        ]);
        if (rolesRes.ok) {
            allRolesList = await rolesRes.json();
        }
        if (metaRes.ok) {
            availableModulesMetadata = await metaRes.json();
        }
        renderRolesPillBar();
        populateRoleDropdownInUserModal();
        if (allRolesList.length > 0) {
            if (!currentSelectedRoleId || !allRolesList.some(r => r.id === currentSelectedRoleId)) {
                currentSelectedRoleId = allRolesList[0].id;
            }
            selectRole(currentSelectedRoleId);
        }
    } catch (e) {
        console.error("Error loading roles view:", e);
    }
}

function renderRolesPillBar() {
    const container = document.getElementById("roles-pill-container");
    if (!container) return;
    container.innerHTML = allRolesList.map(r => {
        const activeClass = r.id === currentSelectedRoleId ? "active" : "";
        const sysTag = r.is_system_role ? `<span class="role-sys-tag">System</span>` : "";
        return `
            <button type="button" class="role-pill-btn ${activeClass}" onclick="selectRole(${r.id})">
                <span>${escapeHtml(r.role_name)}</span>
                ${sysTag}
            </button>
        `;
    }).join("");
}

function selectRole(roleId) {
    currentSelectedRoleId = roleId;
    renderRolesPillBar();
    const role = allRolesList.find(r => r.id === roleId);
    if (!role) return;

    const titleEl = document.getElementById("current-role-title");
    const descEl = document.getElementById("current-role-desc");
    const badgeEl = document.getElementById("current-role-system-badge");
    const delBtn = document.getElementById("btn-delete-role");

    if (titleEl) titleEl.textContent = role.role_name;
    if (descEl) descEl.textContent = role.description || "No description provided.";
    if (badgeEl) {
        if (role.is_system_role) {
            badgeEl.textContent = "System Template";
            badgeEl.className = "role-status-tag role-status-system";
        } else {
            badgeEl.textContent = "Custom Role";
            badgeEl.className = "role-status-tag role-status-custom";
        }
    }
    if (delBtn) {
        delBtn.style.display = role.is_system_role ? "none" : "inline-flex";
    }

    renderRolePermissionsTable(role);
}

function renderRolePermissionsTable(role) {
    const tbody = document.getElementById("role-permissions-table-body");
    if (!tbody) return;

    const rolePerms = role.permissions || {};
    const modules = Object.keys(availableModulesMetadata);

    if (modules.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" class="text-center text-muted">No modules registered.</td></tr>`;
        return;
    }

    tbody.innerHTML = modules.map(modKey => {
        const meta = availableModulesMetadata[modKey] || {};
        const modName = meta.name || modKey;
        const modDesc = meta.description || "";
        const modActions = meta.actions || [];
        const grantedActions = rolePerms[modKey] || [];
        const isSystemAdmin = role.role_name === "System Administrator";

        const actionCheckboxes = modActions.map(act => {
            const isChecked = grantedActions.includes(act);
            const displayLabel = act.replace(/_/g, ' ');
            return `
                <label class="action-checkbox-item ${isChecked ? 'checked' : ''} ${isSystemAdmin ? 'is-disabled' : ''}">
                    <input type="checkbox" data-module="${escapeHtml(modKey)}" data-action="${escapeHtml(act)}" ${isChecked ? 'checked' : ''} ${isSystemAdmin ? 'disabled' : ''} onchange="this.parentElement.classList.toggle('checked', this.checked)">
                    <span class="action-label">${escapeHtml(displayLabel)}</span>
                </label>
            `;
        }).join("");

        return `
            <tr>
                <td class="col-module-cell">
                    <span class="module-title">${escapeHtml(modName)}</span>
                </td>
                <td class="col-desc-cell">
                    <span class="module-desc">${escapeHtml(modDesc)}</span>
                </td>
                <td class="col-actions-cell">
                    <div class="action-checkbox-grid">${actionCheckboxes}</div>
                </td>
            </tr>
        `;
    }).join("");
}

async function saveCurrentRolePermissions() {
    const role = allRolesList.find(r => r.id === currentSelectedRoleId);
    if (!role) return;

    if (role.role_name === "System Administrator") {
        alert("System Administrator permissions are immutable to ensure compliance with 21 CFR Part 11.");
        return;
    }

    const tbody = document.getElementById("role-permissions-table-body");
    if (!tbody) return;

    const newPerms = {};
    tbody.querySelectorAll("input[type='checkbox']").forEach(cb => {
        if (cb.checked) {
            const mod = cb.getAttribute("data-module");
            const act = cb.getAttribute("data-action");
            if (!newPerms[mod]) newPerms[mod] = [];
            newPerms[mod].push(act);
        }
    });

    try {
        const res = await fetch(`/api/v1/auth/roles/${role.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                description: role.description,
                permissions: newPerms
            })
        });
        if (res.ok) {
            const updated = await res.json();
            const idx = allRolesList.findIndex(r => r.id === role.id);
            if (idx !== -1) allRolesList[idx] = updated;
            selectRole(role.id);
            alert(`Permissions matrix for "${role.role_name}" updated and committed to audit trail!`);
        } else {
            const err = await res.json().catch(() => ({}));
            alert(err.detail || "Failed to update role permissions.");
        }
    } catch (e) {
        alert("Error saving role permissions: " + e.message);
    }
}

function openCreateRoleModal() {
    const modal = document.getElementById("create-role-modal");
    const nameInput = document.getElementById("new-role-name");
    const descInput = document.getElementById("new-role-desc");
    const tbody = document.getElementById("new-role-perms-body");

    if (nameInput) nameInput.value = "";
    if (descInput) descInput.value = "";

    if (tbody) {
        const modules = Object.keys(availableModulesMetadata);
        tbody.innerHTML = modules.map(modKey => {
            const meta = availableModulesMetadata[modKey] || {};
            const actions = meta.actions || [];
            const checkboxes = actions.map(act => {
                const displayLabel = act.replace(/_/g, ' ');
                return `
                    <label class="action-checkbox-item">
                        <input type="checkbox" data-module="${escapeHtml(modKey)}" data-action="${escapeHtml(act)}" onchange="this.parentElement.classList.toggle('checked', this.checked)">
                        <span class="action-label">${escapeHtml(displayLabel)}</span>
                    </label>
                `;
            }).join("");

            return `
                <tr>
                    <td class="col-module-cell"><span class="module-title">${escapeHtml(meta.name || modKey)}</span></td>
                    <td class="col-actions-cell"><div class="action-checkbox-grid">${checkboxes}</div></td>
                </tr>
            `;
        }).join("");
    }

    if (modal) modal.classList.remove("hidden");
}

async function submitCreateRole() {
    const nameInput = document.getElementById("new-role-name");
    const descInput = document.getElementById("new-role-desc");
    const roleName = nameInput ? nameInput.value.trim() : "";
    const roleDesc = descInput ? descInput.value.trim() : "";

    if (!roleName) {
        alert("Please enter a role name.");
        return;
    }

    const tbody = document.getElementById("new-role-perms-body");
    const perms = {};
    if (tbody) {
        tbody.querySelectorAll("input[type='checkbox']").forEach(cb => {
            if (cb.checked) {
                const mod = cb.getAttribute("data-module");
                const act = cb.getAttribute("data-action");
                if (!perms[mod]) perms[mod] = [];
                perms[mod].push(act);
            }
        });
    }

    try {
        const res = await fetch("/api/v1/auth/roles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                role_name: roleName,
                description: roleDesc,
                permissions: perms
            })
        });

        if (res.ok) {
            const newRole = await res.json();
            const modal = document.getElementById("create-role-modal");
            if (modal) modal.classList.add("hidden");
            await loadRolesView();
            selectRole(newRole.id);
            alert(`Custom Role "${newRole.role_name}" provisioned successfully!`);
        } else {
            const err = await res.json().catch(() => ({}));
            alert(err.detail || "Failed to create custom role.");
        }
    } catch (e) {
        alert("Network error: " + e.message);
    }
}

async function deleteCurrentRole() {
    const role = allRolesList.find(r => r.id === currentSelectedRoleId);
    if (!role) return;
    if (role.is_system_role) {
        alert("System Roles are permanent and protected under 21 CFR Part 11.");
        return;
    }

    if (!confirm(`Are you sure you want to permanently delete custom role "${role.role_name}"?`)) {
        return;
    }

    try {
        const res = await fetch(`/api/v1/auth/roles/${role.id}`, {
            method: "DELETE"
        });
        if (res.ok) {
            currentSelectedRoleId = null;
            await loadRolesView();
            alert(`Role "${role.role_name}" has been removed.`);
        } else {
            const err = await res.json().catch(() => ({}));
            alert(err.detail || "Failed to delete role.");
        }
    } catch (e) {
        alert("Network error: " + e.message);
    }
}

function populateRoleDropdownInUserModal() {
    const select = document.getElementById("new-user-role");
    if (!select || allRolesList.length === 0) return;
    select.innerHTML = allRolesList.map(r => `
        <option value="${escapeHtml(r.role_name)}" data-role-id="${r.id}">${escapeHtml(r.role_name)} ${r.is_system_role ? '(Standard)' : '(Custom)'}</option>
    `).join("");
}

window.toggleUserStatus = toggleUserStatus;
window.openAdminResetPwdModal = openAdminResetPwdModal;
window.submitAdminResetPassword = submitAdminResetPassword;
window.openUserOverridesModal = openUserOverridesModal;
window.setUserOverride = setUserOverride;
window.selectRole = selectRole;
window.saveCurrentRolePermissions = saveCurrentRolePermissions;
window.openCreateRoleModal = openCreateRoleModal;
window.submitCreateRole = submitCreateRole;
window.deleteCurrentRole = deleteCurrentRole;

function setupUserManagement() {
    safeAddListener("btn-open-create-user-modal", "click", () => {
        const modal = document.getElementById("create-user-modal");
        const errBanner = document.getElementById("create-user-error-banner");
        if (errBanner) errBanner.classList.add("hidden");
        populateRoleDropdownInUserModal();
        if (modal) modal.classList.remove("hidden");
    });

    safeAddListener("btn-close-create-user-modal", "click", () => {
        const modal = document.getElementById("create-user-modal");
        if (modal) modal.classList.add("hidden");
    });

    safeAddListener("create-user-form", "submit", handleCreateUserSubmit);
    safeAddListener("btn-submit-create-user", "click", handleCreateUserSubmit);

    // Reset password modal
    safeAddListener("btn-close-admin-reset-modal", "click", () => {
        const m = document.getElementById("admin-reset-pwd-modal");
        if (m) m.classList.add("hidden");
    });
    safeAddListener("btn-submit-admin-reset-pwd", "click", submitAdminResetPassword);

    // Overrides modal
    safeAddListener("btn-close-overrides-modal", "click", () => {
        const m = document.getElementById("user-overrides-modal");
        if (m) m.classList.add("hidden");
    });

    // Roles & Privileges
    safeAddListener("btn-save-role-permissions", "click", saveCurrentRolePermissions);
    safeAddListener("btn-open-create-role-modal", "click", openCreateRoleModal);
    safeAddListener("btn-close-create-role-modal", "click", () => {
        const m = document.getElementById("create-role-modal");
        if (m) m.classList.add("hidden");
    });
    safeAddListener("btn-submit-create-role", "click", submitCreateRole);
    safeAddListener("btn-delete-role", "click", deleteCurrentRole);

    // Mandatory Password Change submit
    safeAddListener("btn-submit-pwd-change", "click", handleMandatoryPwdChange);
}

async function handleCreateUserSubmit(e) {
    if (e) e.preventDefault();
    const fullName = document.getElementById("new-user-fullname")?.value.trim();
    const username = document.getElementById("new-user-username")?.value.trim();
    const email = document.getElementById("new-user-email")?.value.trim();
    const roleSelect = document.getElementById("new-user-role");
    const role = roleSelect ? roleSelect.value : "";
    const selectedOption = roleSelect ? roleSelect.options[roleSelect.selectedIndex] : null;
    const roleId = selectedOption ? parseInt(selectedOption.getAttribute("data-role-id") || "0") : null;
    const plant = document.getElementById("new-user-plant")?.value;
    const password = document.getElementById("new-user-password")?.value;
    const reqChange = document.getElementById("new-user-require-pwd-change")?.checked ?? true;
    const errBanner = document.getElementById("create-user-error-banner");
    const errText = document.getElementById("create-user-error-text");

    if (!fullName || !username || !email || !password) {
        if (errBanner && errText) {
            errText.textContent = "Please complete all mandatory fields.";
            errBanner.classList.remove("hidden");
        }
        return;
    }

    try {
        const res = await fetch("/api/v1/auth/users", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                full_name: fullName,
                username: username,
                email: email,
                role: role,
                role_id: roleId || undefined,
                plant: plant,
                password: password,
                require_password_change: reqChange
            })
        });

        if (res.ok) {
            const newUser = await res.json();
            const modal = document.getElementById("create-user-modal");
            if (modal) modal.classList.add("hidden");
            
            document.getElementById("create-user-form")?.reset();
            loadUsersTable();
            alert(`Authorized user account "${newUser.username}" (${newUser.full_name}) created successfully!`);
        } else {
            const err = await res.json().catch(() => ({}));
            if (errBanner && errText) {
                errText.textContent = err.detail || "Failed to provision user.";
                errBanner.classList.remove("hidden");
            }
        }
    } catch (err) {
        if (errBanner && errText) {
            errText.textContent = err.message || "Network error while creating user.";
            errBanner.classList.remove("hidden");
        }
    }
}

document.addEventListener("DOMContentLoaded", () => {
    initApp();
});

function initApp() {
    checkSystemHealth();
    setInterval(checkSystemHealth, 10000);
    setInterval(() => {
        const dashView = document.getElementById("view-dashboard");
        if (dashView && !dashView.classList.contains("hidden")) {
            loadBatches();
        }
    }, 15000);
    
    // Auth & Identity Governance
    setupAuthListeners();
    setupUserManagement();
    verifySession();

    // Setup routing and UI controls immediately
    setupRouting();
    setupDropdownToggles();
    setupProductDropdownListeners();
    setupSerialTypeHandlers();
    setupStatusToggleListeners();
    setupEventListeners();
    setupFileHandlers();
    
    // Initial data loading
    loadAllData();
    
    // Set initial batch idempotency keys
    generateNewBatchIdempotencyKey();

    // Prompt login screen if not authenticated
    if (!isAuthenticated()) {
        showAuthOverlay();
    }
}

function setupDropdownToggles() {
    const navEl = document.querySelector(".portal-nav");
    const sidebarEl = document.getElementById("portal-sidebar");
    const toggleSidebarBtn = document.getElementById("btn-sidebar-toggle");
    const closeSidebarBtn = document.getElementById("btn-sidebar-close");
    const backdropEl = document.getElementById("sidebar-backdrop");
    if (!navEl) return;

    function isVisibleElement(el) {
        return !!(el && el.offsetParent !== null && getComputedStyle(el).display !== "none");
    }

    function isMobileView() {
        return window.innerWidth <= 768;
    }

    function isTabletView() {
        return window.innerWidth >= 769 && window.innerWidth <= 1080;
    }

    function isCompactRail() {
        if (isMobileView()) return false;
        if (isTabletView()) return !document.body.classList.contains("tablet-sidebar-expanded");
        return document.body.classList.contains("sidebar-collapsed");
    }

    function syncTooltipAttributes() {
        const compact = isCompactRail();
        navEl.querySelectorAll(".portal-nav-btn").forEach(btn => {
            const labelEl = btn.querySelector(".nav-item-label");
            const labelText = (btn.dataset.originalTitle || btn.getAttribute("title") || (labelEl ? labelEl.textContent : "")).trim();
            if (labelText && !btn.dataset.originalTitle) {
                btn.dataset.originalTitle = labelText;
            }
            if (compact) {
                if (labelText) btn.setAttribute("data-tooltip", labelText);
                btn.removeAttribute("title");
            } else {
                btn.removeAttribute("data-tooltip");
                if (btn.dataset.originalTitle) {
                    btn.setAttribute("title", btn.dataset.originalTitle);
                }
            }
        });
    }

    function syncToggleButtonState() {
        if (!toggleSidebarBtn) return;
        let expanded = false;
        if (isMobileView()) {
            expanded = !!(sidebarEl && sidebarEl.classList.contains("drawer-open"));
            toggleSidebarBtn.setAttribute("aria-label", expanded ? "Close navigation menu" : "Open navigation menu");
        } else if (isTabletView()) {
            expanded = document.body.classList.contains("tablet-sidebar-expanded");
            toggleSidebarBtn.setAttribute("aria-label", expanded ? "Collapse navigation sidebar" : "Expand navigation sidebar");
        } else {
            expanded = !document.body.classList.contains("sidebar-collapsed");
            toggleSidebarBtn.setAttribute("aria-label", expanded ? "Collapse navigation sidebar" : "Expand navigation sidebar");
        }
        toggleSidebarBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
        toggleSidebarBtn.classList.toggle("is-expanded", expanded);
        syncTooltipAttributes();
    }

    function expandActiveBranchInSidebar() {
        if (isCompactRail()) return;
        const activeSub = navEl.querySelector(".portal-nav-sub-btn.active");
        if (!activeSub) return;
        const parentDropdown = activeSub.closest(".portal-nav-dropdown");
        if (parentDropdown) {
            const toggleBtn = parentDropdown.querySelector(":scope > .portal-nav-toggle");
            const content = parentDropdown.querySelector(":scope > .portal-nav-dropdown-content");
            parentDropdown.classList.add("is-open");
            if (content) content.classList.add("show-dropdown");
            if (toggleBtn) toggleBtn.setAttribute("aria-expanded", "true");
        }
        const nestedItem = activeSub.closest(".portal-nav-nested-item");
        if (nestedItem) {
            nestedItem.classList.add("is-open");
            const nestedToggle = nestedItem.querySelector(":scope > .portal-nav-nested-toggle");
            if (nestedToggle) nestedToggle.setAttribute("aria-expanded", "true");
        }
    }

    function openMobileSidebar() {
        if (!sidebarEl) return;
        sidebarEl.classList.add("drawer-open");
        if (backdropEl) backdropEl.classList.add("is-visible");
        expandActiveBranchInSidebar();
        syncToggleButtonState();
    }

    function closeMobileSidebar() {
        if (!sidebarEl) return;
        sidebarEl.classList.remove("drawer-open");
        if (backdropEl) backdropEl.classList.remove("is-visible");
        syncToggleButtonState();
    }

    if (toggleSidebarBtn && !toggleSidebarBtn.dataset.sidebarBound) {
        toggleSidebarBtn.dataset.sidebarBound = "1";
        toggleSidebarBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (isMobileView()) {
                if (sidebarEl && sidebarEl.classList.contains("drawer-open")) {
                    closeMobileSidebar();
                } else {
                    openMobileSidebar();
                }
            } else if (isTabletView()) {
                const willExpand = !document.body.classList.contains("tablet-sidebar-expanded");
                document.body.classList.toggle("tablet-sidebar-expanded", willExpand);
                if (willExpand) {
                    expandActiveBranchInSidebar();
                } else {
                    closeAllDropdowns();
                }
                syncToggleButtonState();
            } else {
                const willCollapse = !document.body.classList.contains("sidebar-collapsed");
                document.body.classList.toggle("sidebar-collapsed", willCollapse);
                if (willCollapse) {
                    closeAllDropdowns();
                } else {
                    expandActiveBranchInSidebar();
                }
                syncToggleButtonState();
            }
        });
    }

    if (closeSidebarBtn && !closeSidebarBtn.dataset.sidebarBound) {
        closeSidebarBtn.dataset.sidebarBound = "1";
        closeSidebarBtn.addEventListener("click", () => {
            closeMobileSidebar();
            if (toggleSidebarBtn) toggleSidebarBtn.focus();
        });
    }

    if (backdropEl && !backdropEl.dataset.sidebarBound) {
        backdropEl.dataset.sidebarBound = "1";
        backdropEl.addEventListener("click", () => {
            closeMobileSidebar();
        });
    }

    function getTopLevelTriggers() {
        return Array.from(
            navEl.querySelectorAll(":scope > .portal-nav-btn, :scope > .portal-nav-dropdown > .portal-nav-toggle")
        ).filter(isVisibleElement);
    }

    function getMenuItems(menuEl) {
        if (!menuEl) return [];
        const items = [];
        Array.from(menuEl.children).forEach(child => {
            if (!isVisibleElement(child)) return;
            if (child.classList.contains("portal-nav-nested-item")) {
                const nestedToggle = child.querySelector(":scope > .portal-nav-nested-toggle");
                if (isVisibleElement(nestedToggle)) items.push(nestedToggle);
            } else if (child.classList.contains("portal-nav-sub-btn")) {
                items.push(child);
            }
        });
        return items;
    }

    // Close all dropdowns helper
    function closeAllDropdowns() {
        navEl.querySelectorAll(".portal-nav-dropdown").forEach(dd => {
            dd.classList.remove("is-open");
            const toggle = dd.querySelector(":scope > .portal-nav-toggle");
            if (toggle) toggle.setAttribute("aria-expanded", "false");
        });
        navEl.querySelectorAll(".portal-nav-dropdown-content").forEach(c => {
            c.classList.remove("show-dropdown");
        });
        navEl.querySelectorAll(".portal-nav-nested-item").forEach(item => {
            item.classList.remove("is-open");
            const nestedToggle = item.querySelector(":scope > .portal-nav-nested-toggle");
            if (nestedToggle) nestedToggle.setAttribute("aria-expanded", "false");
        });
    }

    function closeDropdown(dropdownEl) {
        if (!dropdownEl) return;
        const toggleBtn = dropdownEl.querySelector(":scope > .portal-nav-toggle");
        const content = dropdownEl.querySelector(":scope > .portal-nav-dropdown-content");
        dropdownEl.classList.remove("is-open");
        if (content) content.classList.remove("show-dropdown");
        if (toggleBtn) toggleBtn.setAttribute("aria-expanded", "false");
    }

    function openDropdown(dropdownEl, focusFirst = false) {
        if (!dropdownEl) return;
        const toggleBtn = dropdownEl.querySelector(":scope > .portal-nav-toggle");
        const content = dropdownEl.querySelector(":scope > .portal-nav-dropdown-content");
        if (!toggleBtn || !content) return;
        if (isCompactRail()) {
            closeAllDropdowns();
        }
        dropdownEl.classList.add("is-open");
        content.classList.add("show-dropdown");
        toggleBtn.setAttribute("aria-expanded", "true");
        if (focusFirst) {
            const firstItem = getMenuItems(content)[0];
            if (firstItem) firstItem.focus();
        }
    }

    function openNestedItem(nestedItem, focusFirst = false) {
        if (!nestedItem) return;
        if (isCompactRail()) {
            const parentMenu = nestedItem.parentElement;
            if (parentMenu) {
                parentMenu.querySelectorAll(":scope > .portal-nav-nested-item").forEach(item => {
                    if (item !== nestedItem) {
                        item.classList.remove("is-open");
                        const t = item.querySelector(":scope > .portal-nav-nested-toggle");
                        if (t) t.setAttribute("aria-expanded", "false");
                    }
                });
            }
        }
        nestedItem.classList.add("is-open");
        const toggle = nestedItem.querySelector(":scope > .portal-nav-nested-toggle");
        if (toggle) toggle.setAttribute("aria-expanded", "true");
        if (focusFirst) {
            const nestedMenu = nestedItem.querySelector(":scope > .portal-nav-nested-menu");
            const firstSub = getMenuItems(nestedMenu)[0];
            if (firstSub) firstSub.focus();
        }
    }

    // Toggle buttons (parent dropdown labels) — expand/collapse independently on accordion; flyout on compact rail
    navEl.querySelectorAll(".portal-nav-toggle").forEach(toggleBtn => {
        if (toggleBtn.dataset.navDropdownBound) return;
        toggleBtn.dataset.navDropdownBound = "1";
        toggleBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const dropdownEl = toggleBtn.closest(".portal-nav-dropdown");
            const content = toggleBtn.nextElementSibling;
            if (!dropdownEl || !content) return;
            const isOpen = content.classList.contains("show-dropdown");
            if (isCompactRail()) {
                closeAllDropdowns();
                if (!isOpen) openDropdown(dropdownEl, false);
            } else {
                if (isOpen) {
                    closeDropdown(dropdownEl);
                } else {
                    openDropdown(dropdownEl, false);
                }
            }
        });
    });

    // Nested toggles (e.g., Product, GTIN's, Line, Verification) — expand/collapse independently
    navEl.querySelectorAll(".portal-nav-nested-toggle").forEach(toggle => {
        if (toggle.dataset.navNestedBound) return;
        toggle.dataset.navNestedBound = "1";
        toggle.addEventListener("click", (e) => {
            e.stopPropagation();
            const parent = toggle.closest(".portal-nav-nested-item");
            if (!parent) return;
            const wasOpen = parent.classList.contains("is-open");
            if (isCompactRail()) {
                parent.parentElement.querySelectorAll(":scope > .portal-nav-nested-item").forEach(item => {
                    item.classList.remove("is-open");
                    const t = item.querySelector(":scope > .portal-nav-nested-toggle");
                    if (t) t.setAttribute("aria-expanded", "false");
                });
                if (!wasOpen) openNestedItem(parent, false);
            } else {
                if (wasOpen) {
                    parent.classList.remove("is-open");
                    toggle.setAttribute("aria-expanded", "false");
                } else {
                    openNestedItem(parent, false);
                }
            }
        });
    });

    // Vertical sidebar keyboard navigation & Escape handling
    if (!navEl.dataset.navKeyboardBound) {
        navEl.dataset.navKeyboardBound = "1";

        navEl.addEventListener("pointermove", () => {
            navEl.classList.remove("keyboard-nav-active");
        });

        navEl.addEventListener("keydown", (e) => {
            const activeEl = document.activeElement;
            if (!activeEl || !navEl.contains(activeEl)) return;
            navEl.classList.add("keyboard-nav-active");

            const topTriggers = getTopLevelTriggers();
            const topIdx = topTriggers.indexOf(activeEl);

            if (topIdx !== -1) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const dir = e.key === "ArrowDown" ? 1 : -1;
                    const nextTrigger = topTriggers[(topIdx + dir + topTriggers.length) % topTriggers.length];
                    nextTrigger.focus();
                } else if (e.key === "Home") {
                    e.preventDefault();
                    if (topTriggers[0]) topTriggers[0].focus();
                } else if (e.key === "End") {
                    e.preventDefault();
                    if (topTriggers.length) topTriggers[topTriggers.length - 1].focus();
                } else if (e.key === "ArrowRight") {
                    if (activeEl.classList.contains("portal-nav-toggle")) {
                        e.preventDefault();
                        openDropdown(activeEl.closest(".portal-nav-dropdown"), true);
                    }
                } else if (e.key === "ArrowLeft" || e.key === "Escape") {
                    e.preventDefault();
                    closeAllDropdowns();
                    if (e.key === "Escape" && window.innerWidth <= 768) {
                        closeMobileSidebar();
                        if (toggleSidebarBtn) toggleSidebarBtn.focus();
                    }
                }
                return;
            }

            const nestedMenu = activeEl.closest(".portal-nav-nested-menu");
            if (nestedMenu) {
                const nestedItems = getMenuItems(nestedMenu);
                const idx = nestedItems.indexOf(activeEl);
                if (e.key === "ArrowDown" && nestedItems.length) {
                    e.preventDefault();
                    nestedItems[(idx + 1) % nestedItems.length].focus();
                } else if (e.key === "ArrowUp" && nestedItems.length) {
                    e.preventDefault();
                    nestedItems[(idx - 1 + nestedItems.length) % nestedItems.length].focus();
                } else if (e.key === "ArrowLeft" || e.key === "Escape") {
                    e.preventDefault();
                    const nestedItem = nestedMenu.closest(".portal-nav-nested-item");
                    if (nestedItem) {
                        nestedItem.classList.remove("is-open");
                        const t = nestedItem.querySelector(":scope > .portal-nav-nested-toggle");
                        if (t) {
                            t.setAttribute("aria-expanded", "false");
                            t.focus();
                        }
                    }
                }
                return;
            }

            const dropContent = activeEl.closest(".portal-nav-dropdown-content");
            if (dropContent) {
                const items = getMenuItems(dropContent);
                const idx = items.indexOf(activeEl);
                if (e.key === "ArrowDown" && items.length) {
                    e.preventDefault();
                    items[(idx + 1) % items.length].focus();
                } else if (e.key === "ArrowUp" && items.length) {
                    e.preventDefault();
                    items[(idx - 1 + items.length) % items.length].focus();
                } else if (e.key === "ArrowRight" && activeEl.classList.contains("portal-nav-nested-toggle")) {
                    e.preventDefault();
                    openNestedItem(activeEl.closest(".portal-nav-nested-item"), true);
                } else if (e.key === "ArrowLeft" || e.key === "Escape") {
                    e.preventDefault();
                    const dropdownEl = dropContent.closest(".portal-nav-dropdown");
                    const toggle = dropdownEl ? dropdownEl.querySelector(":scope > .portal-nav-toggle") : null;
                    closeAllDropdowns();
                    if (toggle) toggle.focus();
                }
            }
        });

        navEl.addEventListener("focusout", (e) => {
            if (isCompactRail() && (!e.relatedTarget || !navEl.contains(e.relatedTarget))) {
                closeAllDropdowns();
            }
        });
    }

    // Expose helpers for routing clicks & viewport changes
    window.closePortalNavDropdowns = closeAllDropdowns;
    window.closeMobileSidebar = closeMobileSidebar;
    window.isSidebarCompactRail = isCompactRail;
    window.expandActiveSidebarBranch = expandActiveBranchInSidebar;

    // Close compact-rail flyouts on outside click; close mobile drawer on Escape
    if (!document.body.dataset.navOutsideClickBound) {
        document.body.dataset.navOutsideClickBound = "1";
        document.addEventListener("click", (e) => {
            if (!e.target.closest(".portal-nav-dropdown")) {
                if (isCompactRail()) {
                    closeAllDropdowns();
                }
            }
        });
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && sidebarEl && sidebarEl.classList.contains("drawer-open")) {
                closeMobileSidebar();
                if (toggleSidebarBtn) toggleSidebarBtn.focus();
            } else if (e.key === "Escape" && isCompactRail()) {
                closeAllDropdowns();
            }
        });
        window.addEventListener("resize", () => {
            if (!isMobileView() && sidebarEl && sidebarEl.classList.contains("drawer-open")) {
                closeMobileSidebar();
            }
            if (isCompactRail()) {
                closeAllDropdowns();
            } else {
                expandActiveBranchInSidebar();
            }
            syncToggleButtonState();
        });
    }

    syncToggleButtonState();
}

// ----------------- Routing & Tab Switching -----------------
function setupRouting() {
    // Direct nav buttons (no dropdown)
    document.querySelectorAll(".portal-nav-btn[data-view]").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (typeof window.isSidebarCompactRail === "function" && window.isSidebarCompactRail() &&
                typeof window.closePortalNavDropdowns === "function") {
                window.closePortalNavDropdowns();
            }
            if (typeof window.closeMobileSidebar === "function") {
                window.closeMobileSidebar();
            }
            switchView(btn.getAttribute("data-view"));
        });
    });

    // Sub-menu buttons inside dropdowns
    document.querySelectorAll(".portal-nav-sub-btn[data-view]").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (typeof window.isSidebarCompactRail === "function" && window.isSidebarCompactRail() &&
                typeof window.closePortalNavDropdowns === "function") {
                window.closePortalNavDropdowns();
            }
            if (typeof window.closeMobileSidebar === "function") {
                window.closeMobileSidebar();
            }

            const viewId = btn.getAttribute("data-view");
            // Reset forms when navigating to add views
            if (btn.id === "sub-add-product") resetProductForm();
            if (btn.id === "sub-add-gtin")    resetGtinForm();
            if (btn.id === "sub-add-batch")   resetBatchForm();
            if (btn.id === "sub-add-line")    resetLineForm();
            if (btn.id === "sub-add-io")      populateIoForm();

            switchView(viewId);
        });
    });
}

function convertDateInputToApiExpiry(dateString) {
    if (!dateString) return "";
    const clean = dateString.trim();
    if (/^\d{6}$/.test(clean)) return clean;
    if (clean.includes("-")) {
        const parts = clean.split("-");
        if (parts.length === 3) {
            if (parts[0].length === 4) return parts[0].slice(2) + parts[1].padStart(2, "0") + parts[2].padStart(2, "0");
            if (parts[2].length === 4) return parts[2].slice(2) + parts[1].padStart(2, "0") + parts[0].padStart(2, "0");
        }
    }
    if (clean.includes("/")) {
        const parts = clean.split("/");
        if (parts.length === 3) {
            if (parts[2].length === 4) return parts[2].slice(2) + parts[1].padStart(2, "0") + parts[0].padStart(2, "0");
            if (parts[0].length === 4) return parts[0].slice(2) + parts[1].padStart(2, "0") + parts[2].padStart(2, "0");
        }
    }
    return clean;
}

function convertApiExpiryToDateInput(val) {
    if (!/^\d{6}$/.test(val || "")) return "";
    return `20${val.slice(0, 2)}-${val.slice(2, 4)}-${val.slice(4, 6)}`;
}

function convertDateInputToMfgDisplay(dateString) {
    if (!dateString) return "";
    const clean = dateString.trim();
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) return clean;
    if (clean.includes("-")) {
        const parts = clean.split("-");
        if (parts.length === 3) {
            if (parts[0].length === 4) return `${parts[2].padStart(2, "0")}/${parts[1].padStart(2, "0")}/${parts[0]}`;
            if (parts[2].length === 4) return `${parts[0].padStart(2, "0")}/${parts[1].padStart(2, "0")}/${parts[2]}`;
        }
    }
    if (clean.includes("/")) {
        const parts = clean.split("/");
        if (parts.length === 3) {
            if (parts[2].length === 4) return `${parts[0].padStart(2, "0")}/${parts[1].padStart(2, "0")}/${parts[2]}`;
        }
    }
    return clean;
}

function convertMfgDisplayToDateInput(val) {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(val || "")) return "";
    const parts = val.split("/");
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function loadAllData() {
    loadMastersData();
    loadProducts();
    loadGtins();
    loadBatches();
    loadAuditLogs();
    loadLines();
}

// ==========================================================================
// MASTER DATA: MANUFACTURER & PLANT CONTEXT MANAGEMENT
// ==========================================================================
async function loadMastersData() {
    if (!isAuthenticated()) return;
    try {
        const [mfgRes, plantRes] = await Promise.all([
            fetch("/api/v1/manufacturers"),
            fetch("/api/v1/plants")
        ]);
        if (mfgRes.ok) {
            registeredManufacturers = await mfgRes.json();
            window.registeredManufacturers = registeredManufacturers;
            renderManufacturersTable();
        }
        if (plantRes.ok) {
            registeredPlants = await plantRes.json();
            window.registeredPlants = registeredPlants;
            renderPlantsTable();
        }
        populateMasterContextDropdowns();
    } catch (e) {
        console.error("Failed to load Manufacturer & Plant master data:", e);
    }
}

function findManufacturerRecord(val) {
    if (!val) return null;
    const target = String(val).trim().toLowerCase();
    return registeredManufacturers.find(
        m => m.name.toLowerCase() === target || m.manufacturer_id.toLowerCase() === target
    ) || null;
}

function syncManufacturerSelect(selectEl, selectedVal = "", opts = {}) {
    if (!selectEl) return;
    const {
        activeOnly = true,
        placeholder = "-- Select Manufacturer --",
        disablePlaceholder = true,
        valueKey = "name"
    } = opts;

    const currentVal = selectedVal !== undefined && selectedVal !== null ? String(selectedVal) : (selectEl.value || "");
    selectEl.innerHTML = "";

    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = placeholder;
    if (disablePlaceholder) defOpt.disabled = true;
    defOpt.selected = !currentVal;
    selectEl.appendChild(defOpt);

    const list = registeredManufacturers.filter(m => !activeOnly || m.is_active);
    let matchedCurrent = false;

    list.forEach(m => {
        const opt = document.createElement("option");
        const val = valueKey === "manufacturer_id" ? m.manufacturer_id : m.name;
        opt.value = val;
        opt.textContent = valueKey === "manufacturer_id" ? `${m.name} (${m.manufacturer_id})` : m.name;
        if (currentVal && val.toLowerCase() === currentVal.toLowerCase()) {
            opt.selected = true;
            matchedCurrent = true;
        }
        selectEl.appendChild(opt);
    });

    if (currentVal && !matchedCurrent) {
        const existingMfg = findManufacturerRecord(currentVal);
        const opt = document.createElement("option");
        opt.value = existingMfg ? (valueKey === "manufacturer_id" ? existingMfg.manufacturer_id : existingMfg.name) : currentVal;
        opt.textContent = existingMfg
            ? `${existingMfg.name}${existingMfg.is_active ? "" : " (Disabled)"}`
            : `${currentVal} (Legacy)`;
        opt.selected = true;
        selectEl.appendChild(opt);
    }

    if (currentVal) {
        selectEl.value = currentVal;
    }
}

function syncPlantSelect(selectEl, manufacturerVal = "", selectedPlantVal = "", opts = {}) {
    if (!selectEl) return;
    const {
        activeOnly = true,
        placeholder = "-- Select Plant --",
        disablePlaceholder = true,
        showAllWhenNoMfg = false,
        includeFacilityName = false
    } = opts;

    const currentPlant = selectedPlantVal !== undefined && selectedPlantVal !== null ? String(selectedPlantVal) : (selectEl.value || "");
    const mfgRec = findManufacturerRecord(manufacturerVal);
    selectEl.innerHTML = "";

    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = (!manufacturerVal && !showAllWhenNoMfg)
        ? "-- Select Manufacturer First --"
        : placeholder;
    if (disablePlaceholder) defOpt.disabled = true;
    defOpt.selected = !currentPlant;
    selectEl.appendChild(defOpt);

    let list = registeredPlants.filter(p => !activeOnly || p.is_active);
    if (manufacturerVal) {
        const mfgLower = String(manufacturerVal).trim().toLowerCase();
        list = list.filter(p =>
            (p.manufacturer_name && p.manufacturer_name.toLowerCase() === mfgLower) ||
            (p.manufacturer_id && p.manufacturer_id.toLowerCase() === mfgLower) ||
            (mfgRec && p.manufacturer_id === mfgRec.manufacturer_id)
        );
    } else if (!showAllWhenNoMfg) {
        // When no manufacturer is chosen yet on Add forms, still allow selecting any active plant if desired,
        // or show all active plants so existing workflows remain frictionless.
        list = registeredPlants.filter(p => !activeOnly || p.is_active);
    }

    let matchedCurrent = false;
    list.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.plant_id;
        opt.textContent = (includeFacilityName && p.plant_name && p.plant_name !== p.plant_id)
            ? `${p.plant_id} (${p.plant_name})`
            : p.plant_id;
        if (currentPlant && p.plant_id.toLowerCase() === currentPlant.toLowerCase()) {
            opt.selected = true;
            matchedCurrent = true;
        }
        selectEl.appendChild(opt);
    });

    if (currentPlant && !matchedCurrent) {
        const existingPlant = registeredPlants.find(p => p.plant_id.toLowerCase() === currentPlant.toLowerCase());
        const opt = document.createElement("option");
        opt.value = existingPlant ? existingPlant.plant_id : currentPlant;
        opt.textContent = existingPlant
            ? `${existingPlant.plant_id}${existingPlant.is_active ? "" : " (Disabled)"}`
            : `${currentPlant} (Legacy)`;
        opt.selected = true;
        selectEl.appendChild(opt);
    }

    if (currentPlant) {
        selectEl.value = currentPlant;
    }
}

function updateProductMasterContext() {
    const mfgEl = document.getElementById("prod-manufacturer");
    const plantEl = document.getElementById("prod-plant");
    const gtinEl = document.getElementById("prod-gtin");
    const codeProvEl = document.getElementById("prod-codeprovider");
    const mfgHint = document.getElementById("prod-mfg-context-hint");
    const plantHint = document.getElementById("prod-plant-context-hint");
    const gtinHint = document.getElementById("prod-gtin-prefix-hint");

    const mfgVal = mfgEl ? mfgEl.value : "";
    const plantVal = plantEl ? plantEl.value : "";
    const mfg = findManufacturerRecord(mfgVal);
    const plant = registeredPlants.find(p => p.plant_id === plantVal);

    if (mfgHint) {
        if (mfg) {
            mfgHint.textContent = `ID: ${mfg.manufacturer_id} • GS1 Company Prefix: ${mfg.company_prefix}`;
            mfgHint.classList.remove("hidden");
        } else {
            mfgHint.textContent = "";
            mfgHint.classList.add("hidden");
        }
    }

    if (plantHint) {
        if (plant) {
            plantHint.textContent = `${plant.plant_name ? plant.plant_name + " — " : ""}${plant.address}`;
            plantHint.classList.remove("hidden");
        } else {
            plantHint.textContent = "";
            plantHint.classList.add("hidden");
        }
    }

    if (gtinHint) {
        const prov = codeProvEl ? codeProvEl.value : "";
        const gtinVal = gtinEl ? gtinEl.value.trim() : "";
        gtinHint.classList.remove("is-warning");
        if (mfg && mfg.company_prefix && (!prov || prov === "GS1")) {
            const pfx = mfg.company_prefix;
            if (!gtinVal) {
                gtinHint.textContent = `Active GS1 Company Prefix for ${mfg.name}: ${pfx}`;
                gtinHint.classList.remove("hidden");
            } else if (gtinVal.startsWith(pfx) || (gtinVal.length >= pfx.length + 1 && gtinVal.slice(1).startsWith(pfx))) {
                gtinHint.textContent = `✓ Matches ${mfg.name} GS1 Company Prefix (${pfx}).`;
                gtinHint.classList.remove("hidden");
            } else {
                gtinHint.textContent = `Note: ${mfg.name} GS1 Company Prefix is ${pfx} (verify GTIN prefix alignment).`;
                gtinHint.classList.add("is-warning");
                gtinHint.classList.remove("hidden");
            }
        } else {
            gtinHint.textContent = "";
            gtinHint.classList.add("hidden");
        }
    }
}

function populateMasterContextDropdowns() {
    // 1. Add Plant form Manufacturer selector (only Enabled Manufacturers by default)
    syncManufacturerSelect(document.getElementById("plant-mfg-select"), document.getElementById("plant-mfg-select")?.value, {
        activeOnly: currentPlantFormMode !== "EDIT",
        valueKey: "manufacturer_id"
    });

    // 2. Product Add/Edit Manufacturer & contextual Plant
    const prodMfgEl = document.getElementById("prod-manufacturer");
    const prodPlantEl = document.getElementById("prod-plant");
    const prodMfgVal = prodMfgEl ? prodMfgEl.value : "";
    syncManufacturerSelect(prodMfgEl, prodMfgVal, { activeOnly: currentProductFormMode !== "EDIT" });
    syncPlantSelect(prodPlantEl, prodMfgEl ? prodMfgEl.value : "", prodPlantEl ? prodPlantEl.value : "", {
        activeOnly: currentProductFormMode !== "EDIT",
        showAllWhenNoMfg: true
    });
    updateProductMasterContext();

    // 3. Manage Product Filters (all registered so historical records remain filterable)
    const filtProdMfg = document.getElementById("filt-prod-mfg");
    const filtProdPlant = document.getElementById("filt-prod-plant");
    syncManufacturerSelect(filtProdMfg, filtProdMfg ? filtProdMfg.value : "", {
        activeOnly: false,
        placeholder: "-- Select Manufacturer --",
        disablePlaceholder: false
    });
    syncPlantSelect(filtProdPlant, filtProdMfg ? filtProdMfg.value : "", filtProdPlant ? filtProdPlant.value : "", {
        activeOnly: false,
        placeholder: "-- Select Plant --",
        disablePlaceholder: false,
        showAllWhenNoMfg: true
    });

    // 4. Add GTIN Manufacturer & contextual Plant
    const gtinMfgEl = document.getElementById("gtin-manufacturer");
    const gtinPlantEl = document.getElementById("gtin-plant");
    syncManufacturerSelect(gtinMfgEl, gtinMfgEl ? gtinMfgEl.value : "", { activeOnly: currentGtinFormMode !== "EDIT" });
    syncPlantSelect(gtinPlantEl, gtinMfgEl ? gtinMfgEl.value : "", gtinPlantEl ? gtinPlantEl.value : "", {
        activeOnly: currentGtinFormMode !== "EDIT",
        showAllWhenNoMfg: true
    });

    // 5. Manage GTIN Filters
    const filtGtinMfg = document.getElementById("filt-gtin-mfg");
    const filtGtinPlant = document.getElementById("filt-gtin-plant");
    syncManufacturerSelect(filtGtinMfg, filtGtinMfg ? filtGtinMfg.value : "", {
        activeOnly: false,
        placeholder: "-- Select Manufacturer --",
        disablePlaceholder: false
    });
    syncPlantSelect(filtGtinPlant, filtGtinMfg ? filtGtinMfg.value : "", filtGtinPlant ? filtGtinPlant.value : "", {
        activeOnly: false,
        placeholder: "-- Select Plant --",
        disablePlaceholder: false,
        showAllWhenNoMfg: true
    });

    // 6. Add Batch Manufacturer & contextual Plant
    const batchMfgEl = document.getElementById("batch-manufacturer");
    const batchPlantEl = document.getElementById("batch-plant");
    syncManufacturerSelect(batchMfgEl, batchMfgEl ? batchMfgEl.value : "", { activeOnly: true });
    syncPlantSelect(batchPlantEl, batchMfgEl ? batchMfgEl.value : "", batchPlantEl ? batchPlantEl.value : "", {
        activeOnly: true,
        showAllWhenNoMfg: true
    });

    // 7. Add Line Plant & Provision User Plant
    syncPlantSelect(document.getElementById("line-plant-input"), "", document.getElementById("line-plant-input")?.value || "TESTPLANT", {
        activeOnly: true,
        placeholder: "-- Select Plant --",
        showAllWhenNoMfg: true
    });
    syncPlantSelect(document.getElementById("new-user-plant"), "", document.getElementById("new-user-plant")?.value || "TESTPLANT", {
        activeOnly: true,
        placeholder: "-- Select Plant --",
        showAllWhenNoMfg: true,
        includeFacilityName: true
    });
}

function renderManufacturersTable() {
    const tbody = document.getElementById("manufacturers-table-body");
    if (!tbody) return;
    tbody.innerHTML = "";
    if (!registeredManufacturers || registeredManufacturers.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">No manufacturers registered yet.</td></tr>`;
        return;
    }
    registeredManufacturers.forEach(m => {
        const tr = document.createElement("tr");
        const statusBadge = m.is_active
            ? `<span class="badge badge-success">Enabled</span>`
            : `<span class="badge badge-secondary">Disabled</span>`;
        tr.innerHTML = `
            <td>${escapeHtml(m.manufacturer_id)}</td>
            <td><strong>${escapeHtml(m.name)}</strong></td>
            <td><code>${escapeHtml(m.company_prefix)}</code></td>
            <td>${statusBadge}</td>
            <td><button type="button" class="btn secondary-btn btn-sm" onclick="window.editManufacturer('${escapeHtml(m.manufacturer_id)}')">Edit</button></td>
        `;
        tbody.appendChild(tr);
    });
}

function renderPlantsTable() {
    const tbody = document.getElementById("plants-table-body");
    if (!tbody) return;
    tbody.innerHTML = "";
    if (!registeredPlants || registeredPlants.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted">No plants registered yet.</td></tr>`;
        return;
    }
    registeredPlants.forEach(p => {
        const tr = document.createElement("tr");
        const statusBadge = p.is_active
            ? `<span class="badge badge-success">Enabled</span>`
            : `<span class="badge badge-secondary">Disabled</span>`;
        tr.innerHTML = `
            <td>${escapeHtml(p.plant_id)}</td>
            <td><strong>${escapeHtml(p.plant_name || p.plant_id)}</strong></td>
            <td>${escapeHtml(p.manufacturer_name)}</td>
            <td>${escapeHtml(p.address)}</td>
            <td>${statusBadge}</td>
            <td><button type="button" class="btn secondary-btn btn-sm" onclick="window.editPlant('${escapeHtml(p.plant_id)}')">Edit</button></td>
        `;
        tbody.appendChild(tr);
    });
}

function resetManufacturerForm() {
    currentMfgFormMode = "ADD";
    currentMfgFormId = "";
    const title = document.getElementById("mfg-form-title");
    if (title) title.textContent = "Add Manufacturer";
    const form = document.getElementById("manufacturer-form");
    if (form) form.reset();
    const idInput = document.getElementById("mfg-id-input");
    if (idInput) {
        idInput.readOnly = false;
        idInput.classList.remove("readonly-input");
    }
    document.getElementsByName("mfg-status").forEach(r => {
        r.checked = (r.value === "true");
        const btn = r.closest(".status-toggle-btn");
        if (btn) btn.classList.toggle("is-checked", r.checked);
    });
    const msg = document.getElementById("mfg-message");
    if (msg) { msg.textContent = ""; msg.className = "form-message"; }
}

window.editManufacturer = function(mfgId) {
    const m = registeredManufacturers.find(x => x.manufacturer_id === mfgId);
    if (!m) return;
    currentMfgFormMode = "EDIT";
    currentMfgFormId = m.manufacturer_id;

    const title = document.getElementById("mfg-form-title");
    if (title) title.textContent = `Edit Manufacturer: ${m.manufacturer_id}`;
    const idInput = document.getElementById("mfg-id-input");
    if (idInput) {
        idInput.value = m.manufacturer_id;
        idInput.readOnly = true;
        idInput.classList.add("readonly-input");
    }
    const nameInput = document.getElementById("mfg-name-input");
    if (nameInput) nameInput.value = m.name;
    const prefixInput = document.getElementById("mfg-prefix-input");
    if (prefixInput) prefixInput.value = m.company_prefix;

    document.getElementsByName("mfg-status").forEach(r => {
        r.checked = (r.value === "true" && m.is_active) || (r.value === "false" && !m.is_active);
        const btn = r.closest(".status-toggle-btn");
        if (btn) btn.classList.toggle("is-checked", r.checked);
    });

    const msg = document.getElementById("mfg-message");
    if (msg) { msg.textContent = ""; msg.className = "form-message"; }
    document.getElementById("view-manufacturer")?.scrollIntoView({ behavior: "smooth", block: "start" });
};

async function handleManufacturerSaveSubmit(e) {
    e.preventDefault();
    const manufacturerId = (document.getElementById("mfg-id-input")?.value || "").trim();
    const name = (document.getElementById("mfg-name-input")?.value || "").trim();
    const companyPrefix = (document.getElementById("mfg-prefix-input")?.value || "").trim();
    const statusRadio = document.querySelector('input[name="mfg-status"]:checked');
    const isActive = statusRadio ? statusRadio.value === "true" : true;
    const msg = document.getElementById("mfg-message");

    if (!manufacturerId) return alert("Please enter Manufacturer ID.");
    if (!name) return alert("Please enter Manufacturer Name.");
    if (!/^\d{4,12}$/.test(companyPrefix)) return alert("Company Prefix must be 4 to 12 numeric digits.");

    if (msg) { msg.textContent = "Saving manufacturer..."; msg.className = "form-message"; }

    try {
        const isAdd = currentMfgFormMode === "ADD";
        const url = isAdd ? "/api/v1/manufacturers" : `/api/v1/manufacturers/${encodeURIComponent(currentMfgFormId)}`;
        const payload = isAdd
            ? { manufacturer_id: manufacturerId, name, company_prefix: companyPrefix, is_active: isActive }
            : { name, company_prefix: companyPrefix, is_active: isActive };

        const res = await fetch(url, {
            method: isAdd ? "POST" : "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            if (msg) {
                msg.textContent = `Manufacturer saved successfully: ${data.name} (${data.manufacturer_id})`;
                msg.className = "form-message success";
            }
            resetManufacturerForm();
            await loadMastersData();
            loadAuditLogs();
        } else {
            if (msg) {
                msg.textContent = `Error: ${data.detail || "Failed to save manufacturer."}`;
                msg.className = "form-message error";
            }
        }
    } catch (err) {
        if (msg) {
            msg.textContent = `Error: ${err.message || "connection failed."}`;
            msg.className = "form-message error";
        }
    }
}

function resetPlantForm() {
    currentPlantFormMode = "ADD";
    currentPlantFormId = "";
    const title = document.getElementById("plant-form-title");
    if (title) title.textContent = "Add Plant";
    const form = document.getElementById("plant-form");
    if (form) form.reset();
    const idInput = document.getElementById("plant-id-input");
    if (idInput) {
        idInput.readOnly = false;
        idInput.classList.remove("readonly-input");
    }
    syncManufacturerSelect(document.getElementById("plant-mfg-select"), "", {
        activeOnly: true,
        valueKey: "manufacturer_id"
    });
    document.getElementsByName("plant-status").forEach(r => {
        r.checked = (r.value === "true");
        const btn = r.closest(".status-toggle-btn");
        if (btn) btn.classList.toggle("is-checked", r.checked);
    });
    const msg = document.getElementById("plant-message");
    if (msg) { msg.textContent = ""; msg.className = "form-message"; }
}

window.editPlant = function(plantId) {
    const p = registeredPlants.find(x => x.plant_id === plantId);
    if (!p) return;
    currentPlantFormMode = "EDIT";
    currentPlantFormId = p.plant_id;

    const title = document.getElementById("plant-form-title");
    if (title) title.textContent = `Edit Plant: ${p.plant_id}`;
    syncManufacturerSelect(document.getElementById("plant-mfg-select"), p.manufacturer_id, {
        activeOnly: false,
        valueKey: "manufacturer_id"
    });

    const idInput = document.getElementById("plant-id-input");
    if (idInput) {
        idInput.value = p.plant_id;
        idInput.readOnly = true;
        idInput.classList.add("readonly-input");
    }
    const nameInput = document.getElementById("plant-name-input");
    if (nameInput) nameInput.value = p.plant_name || "";
    const addrInput = document.getElementById("plant-address-input");
    if (addrInput) addrInput.value = p.address || "";

    document.getElementsByName("plant-status").forEach(r => {
        r.checked = (r.value === "true" && p.is_active) || (r.value === "false" && !p.is_active);
        const btn = r.closest(".status-toggle-btn");
        if (btn) btn.classList.toggle("is-checked", r.checked);
    });

    const msg = document.getElementById("plant-message");
    if (msg) { msg.textContent = ""; msg.className = "form-message"; }
    document.getElementById("view-plant")?.scrollIntoView({ behavior: "smooth", block: "start" });
};

async function handlePlantSaveSubmit(e) {
    e.preventDefault();
    const manufacturerId = (document.getElementById("plant-mfg-select")?.value || "").trim();
    const plantId = (document.getElementById("plant-id-input")?.value || "").trim();
    const plantName = (document.getElementById("plant-name-input")?.value || "").trim();
    const address = (document.getElementById("plant-address-input")?.value || "").trim();
    const statusRadio = document.querySelector('input[name="plant-status"]:checked');
    const isActive = statusRadio ? statusRadio.value === "true" : true;
    const msg = document.getElementById("plant-message");

    if (!manufacturerId) return alert("Please Select Manufacturer.");
    if (!plantId) return alert("Please enter Plant ID.");
    if (!address) return alert("Please enter Plant Address.");

    if (msg) { msg.textContent = "Saving plant..."; msg.className = "form-message"; }

    try {
        const isAdd = currentPlantFormMode === "ADD";
        const url = isAdd ? "/api/v1/plants" : `/api/v1/plants/${encodeURIComponent(currentPlantFormId)}`;
        const payload = isAdd
            ? { manufacturer_id: manufacturerId, plant_id: plantId, plant_name: plantName || null, address, is_active: isActive }
            : { manufacturer_id: manufacturerId, plant_name: plantName || null, address, is_active: isActive };

        const res = await fetch(url, {
            method: isAdd ? "POST" : "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            if (msg) {
                msg.textContent = `Plant saved successfully: ${data.plant_id} (${data.manufacturer_name})`;
                msg.className = "form-message success";
            }
            resetPlantForm();
            await loadMastersData();
            loadAuditLogs();
        } else {
            if (msg) {
                msg.textContent = `Error: ${data.detail || "Failed to save plant."}`;
                msg.className = "form-message error";
            }
        }
    } catch (err) {
        if (msg) {
            msg.textContent = `Error: ${err.message || "connection failed."}`;
            msg.className = "form-message error";
        }
    }
}

async function loadAllCounts() {
    const prodCount = document.getElementById("dash-prod-count");
    const gtinCount = document.getElementById("dash-gtin-count");
    const batchCount = document.getElementById("dash-batch-count");

    if (prodCount) prodCount.textContent = registeredProducts.length;
    if (gtinCount) gtinCount.textContent = registeredGtins.length;
    
    try {
        const res = await fetch("/api/v1/serialization/batches");
        if (res.ok) {
            const data = await res.json();
            if (batchCount) batchCount.textContent = data.length;
            renderLiveBatches(data);
        }
    } catch (e) {
        console.error("Failed to load batch count for dashboard.", e);
    }
}

// ----------------- Core Data Loaders -----------------
async function loadProducts() {
    try {
        const res = await fetch("/api/v1/products");
        if (res.ok) {
            registeredProducts = await res.json();
            renderProductList(registeredProducts);
            if (Array.isArray(registeredBatches) && registeredBatches.length > 0) {
                renderBatchList(registeredBatches);
            }
            loadAllCounts();
            populateProductDropdowns();
        }
    } catch (e) {
        console.error("Failed to load products", e);
    }
}

async function loadGtins() {
    try {
        const res = await fetch("/api/v1/gtin-store");
        if (res.ok) {
            registeredGtins = await res.json();
            renderGtinList(registeredGtins);
            loadAllCounts();
        }
    } catch (e) {
        console.error("Failed to load GTIN store", e);
    }
}

async function loadBatches() {
    try {
        const res = await fetch("/api/v1/serialization/batches");
        if (res.ok) {
            const batches = await res.json();
            registeredBatches = Array.isArray(batches) ? batches : [];
            window.registeredBatches = registeredBatches;
            renderBatchList(batches);
            renderLiveBatches(batches);
            loadAllCounts();
            if (typeof populateDispatchDropdowns === "function") populateDispatchDropdowns();
            if (typeof populateUploadDropdowns === "function") populateUploadDropdowns();
            if (typeof populateReconFilterDropdowns === "function") populateReconFilterDropdowns();
        }
    } catch (e) {
        console.error("Failed to load batches", e);
    }
}

async function loadAuditLogs() {
    try {
        const res = await fetch("/api/v1/audit-logs");
        if (res.ok) {
            const logs = await res.json();
            renderAuditLogs(logs);
        }
    } catch (e) {
        console.error("Failed to load audit logs", e);
    }
}

async function loadLines() {
    try {
        const res = await fetch("/api/v1/lines");
        if (res.ok) {
            const linesData = await res.json();
            registeredLines = Array.isArray(linesData) ? linesData : [];
            window.registeredLines = registeredLines;
            populateLineDropdown();
            renderLineList(registeredLines);
            populateIoLineDropdown();
            if (typeof populateDispatchDropdowns === "function") populateDispatchDropdowns();
            if (typeof populateUploadDropdowns === "function") populateUploadDropdowns();
            if (typeof populateReconFilterDropdowns === "function") populateReconFilterDropdowns();
        }
    } catch (e) {
        console.error("Failed to load packaging lines", e);
    }
}

function populateLineDropdown() {
    const sel = document.getElementById("batch-line");
    if (!sel) return;
    const currentVal = sel.value;
    sel.innerHTML = `<option value="" disabled selected>-- Select Packaging Line --</option>`;
    registeredLines.forEach(l => {
        const opt = document.createElement("option");
        opt.value = l.line_id;
        const lineName = l.name || l.line_name || l.line_id;
        const proto = l.io_protocol || l.protocol || "DIRECT_API";
        opt.textContent = `${lineName} (${l.line_id}) - ${proto}`;
        sel.appendChild(opt);
    });
    if (currentVal) sel.value = currentVal;
}

function updateRecipeCalculation() {
    const qtyInput = document.getElementById("batch-qty");
    const secRatioInput = document.getElementById("batch-ratio-sec");
    const terRatioInput = document.getElementById("batch-ratio-ter");
    const prodIdInput = document.getElementById("batch-product-id");

    const priEl = document.getElementById("calc-pri-qty");
    const secEl = document.getElementById("calc-sec-qty");
    const terEl = document.getElementById("calc-ter-qty");
    const totalEl = document.getElementById("calc-total-qty");
    const zeroNote = document.getElementById("recipe-zero-limit-note");

    if (!qtyInput) return;

    const qPri = Math.max(parseInt(qtyInput.value || 0, 10), 0);
    const rSec = Math.max(parseInt(secRatioInput ? secRatioInput.value : 10, 10) || 1, 1);
    const rTer = Math.max(parseInt(terRatioInput ? terRatioInput.value : 10, 10) || 1, 1);

    let qSec = qPri > 0 ? Math.ceil(qPri / rSec) : 0;
    let qTer = qSec > 0 ? Math.ceil(qSec / rTer) : 0;

    let zeroLimitHit = false;
    const productId = prodIdInput ? prodIdInput.value : "";
    if (productId && registeredGtins && registeredGtins.length > 0) {
        const productGtins = registeredGtins.filter(g => g.product_id === productId);
        productGtins.forEach(g => {
            const level = (g.packaging_level || "").toLowerCase();
            if (g.limit === 0) {
                zeroLimitHit = true;
                if (level.includes("sec")) qSec = 0;
                if (level.includes("ter")) qTer = 0;
            }
        });
    }

    if (priEl) priEl.textContent = qPri;
    if (secEl) secEl.textContent = qSec;
    if (terEl) terEl.textContent = qTer;
    if (totalEl) totalEl.textContent = (qPri + qSec + qTer);
    if (zeroNote) {
        if (zeroLimitHit) zeroNote.classList.remove("hidden");
        else zeroNote.classList.add("hidden");
    }
}

// ----------------- Data Renderers -----------------
function renderProductList(products) {
    const tbody = document.getElementById("prod-list-body");
    if (!tbody) return;
    tbody.innerHTML = "";

    if (products.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center">No products found.</td></tr>`;
        return;
    }

    products.forEach(p => {
        const tr = document.createElement("tr");
        const statusClass = p.is_active ? "badge-success" : "badge-secondary";
        const statusText = p.is_active ? "Activated" : "Inactive";
        
        tr.innerHTML = `
            <td>${p.manufacturer || "N/A"}</td>
            <td>${p.plant || "N/A"}</td>
            <td><strong>${p.product_id}</strong></td>
            <td>${p.name}</td>
            <td>${p.marketing_level || "N/A"}</td>
            <td><span class="badge ${statusClass}">${statusText}</span></td>
            <td>
                <button class="btn secondary-btn btn-sm" onclick="editProduct('${p.product_id}')">Edit</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderGtinList(gtins) {
    const tbody = document.getElementById("gtin-list-body");
    if (!tbody) return;
    tbody.innerHTML = "";

    if (gtins.length === 0) {
        tbody.innerHTML = `<tr><td colspan="12" class="text-center">No GTIN mapping records found.</td></tr>`;
        return;
    }

    gtins.forEach(g => {
        const tr = document.createElement("tr");
        const statusText = g.enable_gtin ? "Activated" : "Inactive";
        const statusClass = g.enable_gtin ? "badge-success" : "badge-secondary";
        
        // Find product name
        const prod = registeredProducts.find(p => p.product_id === g.product_id);
        const prodName = prod ? prod.name : g.product_id;

        const isSscc = (g.serial_no_type === "SSCC");
        const typeBadgeClass = isSscc ? "badge-warning" : "badge-info";

        tr.innerHTML = `
            <td>${g.manufacturer}</td>
            <td>${g.plant}</td>
            <td>${prodName}</td>
            <td><strong>${g.product_code}</strong></td>
            <td>${g.packaging_level}</td>
            <td>${g.packing_size}</td>
            <td><code>${g.gtin}</code></td>
            <td>
                <span class="badge ${typeBadgeClass}" style="font-weight: 600; font-size: 0.78rem;">${g.serial_no_type || "SGTIN"}</span>
                <small class="text-muted" style="display:block; font-size: 0.72rem; margin-top: 2px;">${g.packaging_category || ""}</small>
            </td>
            <td>${g.limit}</td>
            <td>${g.case_quantity !== null ? g.case_quantity : "N/A"}</td>
            <td><span class="badge ${statusClass}">${statusText}</span></td>
            <td>
                <button class="btn secondary-btn btn-sm" onclick="window.editGtin(${g.id})">Edit</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderBatchList(batches) {
    const tbody = document.getElementById("batches-body");
    if (!tbody) return;
    tbody.innerHTML = "";

    if (batches.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center">No batch generations found.</td></tr>`;
        return;
    }

    batches.forEach(b => {
        const tr = document.createElement("tr");
        
        let statusClass = "badge-secondary";
        let statusLabel = b.status || "UNKNOWN";
        if (b.status === "COMPLETED") { statusClass = "badge-success"; }
        else if (b.status === "LOADED") { statusClass = "badge-info"; }
        else if (b.status === "STARTED") { statusClass = "badge-warning"; }
        else if (b.status === "RECONCILED") { statusClass = "badge-primary"; }
        else if (b.status === "CLOSED") { statusClass = "badge-dark"; statusLabel = "CLOSED"; }
        else if (b.status === "FAILED") { statusClass = "badge-danger"; }

        const prod = registeredProducts.find(p => p.product_id === b.product_id);
        const prodName = prod ? prod.name : "N/A";

        let actionButtons = [];
        
        // Phase 2: Load
        if (b.status === "COMPLETED" || b.status === "CREATED") {
            actionButtons.push(`<button class="btn primary-btn btn-sm" onclick="window.loadBatch('${b.batch_id}')" style="margin-right:4px;" title="Phase 2: Dispatch batch to Level 2 Line">Load</button>`);
        }
        // Phase 3: Start
        else if (b.status === "LOADED") {
            actionButtons.push(`<button class="btn primary-btn btn-sm" onclick="window.startBatch('${b.batch_id}')" style="margin-right:4px;" title="Phase 3: Trigger start on Level 2 Line">Start</button>`);
        }
        // Phase 3: Reconcile
        else if (b.status === "STARTED") {
            const totalSerials = b.generated_quantity || b.requested_quantity || 0;
            actionButtons.push(`<button class="btn primary-btn btn-sm" onclick="window.openReconcileModal('${b.batch_id}', ${totalSerials})" style="margin-right:4px;" title="Phase 3: Submit Good/Rejected/Unused counts">Reconcile</button>`);
        }
        // Phase 4: Close
        else if (b.status === "RECONCILED") {
            actionButtons.push(`<button class="btn primary-btn btn-sm" onclick="window.closeBatch('${b.batch_id}')" style="margin-right:4px;" title="Phase 4: Close and lock batch">Close</button>`);
        }

        // Compliance Reports
        if (b.status === "RECONCILED" || b.status === "CLOSED" || b.reconciled_good_count !== null) {
            actionButtons.push(`<button class="btn secondary-btn btn-sm" onclick="window.downloadXmlReport('${b.batch_id}')" style="margin-right:4px;" title="Export GS1 EPCIS XML compliance report">EPCIS</button>`);
            actionButtons.push(`<button class="btn secondary-btn btn-sm" onclick="window.showBatchSummary('${b.batch_id}')" style="margin-right:4px;" title="View Batch Summary and Metrics">Summary</button>`);
        }

        tr.innerHTML = `
            <td><strong>${escapeHtml(b.batch_lot || "N/A")}</strong></td>
            <td>${escapeHtml(b.product_id || "N/A")}</td>
            <td>${escapeHtml(prodName)}</td>
            <td>${escapeHtml(formatPharmaDateForDisplay(b.mfg_date))}</td>
            <td>${escapeHtml(formatExpiryForDisplay(b.expiry_date))}</td>
            <td><span class="badge ${statusClass}">${statusLabel}</span></td>
            <td>${actionButtons.join(" ")}</td>
        `;
        tbody.appendChild(tr);
    });
}

function formatBatchTimestamp(ts) {
    if (!ts) return "Just now";
    try {
        const d = new Date(ts);
        if (isNaN(d.getTime())) return ts;
        return d.toLocaleString(undefined, {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    } catch (_) {
        return ts;
    }
}

function renderLiveBatches(batches) {
    const tbody = document.getElementById("live-batches-body");
    if (!tbody) return;
    tbody.innerHTML = "";

    if (!batches || batches.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center text-muted" style="padding: 32px 16px;">
                    <div style="display: flex; flex-direction: column; align-items: center; gap: 8px;">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.5"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                        <span style="font-weight: 500; color: #64748b;">No active live batches found.</span>
                        <button class="btn primary-btn btn-sm" onclick="window.goToAddBatch()" style="margin-top: 4px; font-size: 0.8rem;">+ Create First Batch</button>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    // Sort by created_at descending and take up to five batches
    const liveFive = [...batches].sort((a, b) => {
        const tA = new Date(a.created_at || 0).getTime();
        const tB = new Date(b.created_at || 0).getTime();
        return tB - tA;
    }).slice(0, 5);

    liveFive.forEach(b => {
        const tr = document.createElement("tr");

        let statusClass = "badge-secondary";
        let statusLabel = b.status || "UNKNOWN";
        if (b.status === "COMPLETED") { statusClass = "badge-success"; }
        else if (b.status === "LOADED") { statusClass = "badge-info"; }
        else if (b.status === "STARTED") { statusClass = "badge-warning"; statusLabel = "IN PROGRESS"; }
        else if (b.status === "RECONCILED") { statusClass = "badge-primary"; }
        else if (b.status === "CLOSED") { statusClass = "badge-dark"; statusLabel = "CLOSED"; }
        else if (b.status === "FAILED") { statusClass = "badge-danger"; }

        const prod = registeredProducts.find(p => p.product_id === b.product_id);
        const prodName = prod ? prod.name : b.product_id;
        const timeStr = formatBatchTimestamp(b.created_at);
        const qty = (b.generated_quantity || b.requested_quantity || 0).toLocaleString();
        const lotDisplay = b.batch_lot || b.batch_id || "—";
        const lineSubtitle = b.line_id ? `<div style="font-size:0.75rem; color:#64748b; margin-top:2px;">Packaging Line: <strong>${escapeHtml(b.line_id)}</strong></div>` : "";

        tr.innerHTML = `
            <td>
                <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
                    <strong style="color:#0f172a; font-size:0.84rem; font-family:'JetBrains Mono', SFMono-Regular, Menlo, Monaco, Consolas, monospace; letter-spacing:-0.01em;">${escapeHtml(lotDisplay)}</strong>
                </div>
                ${lineSubtitle}
            </td>
            <td>
                <div style="font-weight:600; color:#1e293b;">${escapeHtml(prodName)}</div>
                <div style="font-size:0.75rem; color:#64748b;">Product ID: ${escapeHtml(b.product_id)}</div>
            </td>
            <td>
                <div style="font-weight:600; color:#1e293b; font-size:0.83rem;">${timeStr}</div>
            </td>
            <td>
                <span style="font-weight:600; color:#0f172a; font-variant-numeric:tabular-nums;">${qty}</span> <span style="font-size:0.78rem; color:#64748b;">units</span>
            </td>
            <td>
                <span class="badge ${statusClass}" style="font-size:0.72rem;">${statusLabel}</span>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

window.renderLiveBatches = renderLiveBatches;
window.refreshLiveBatches = async function(btnFeedback) {
    const btn = document.getElementById("btn-refresh-live-batches");
    if (btn && btnFeedback) {
        btn.disabled = true;
        btn.style.opacity = "0.6";
    }
    try {
        await loadBatches();
    } finally {
        if (btn && btnFeedback) {
            btn.disabled = false;
            btn.style.opacity = "";
        }
    }
};

function renderAuditLogs(logs) {
    window.currentAuditLogs = logs || [];
    const tbody = document.getElementById("audit-logs-body");
    if (!tbody) return;
    tbody.innerHTML = "";

    if (logs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center">No logs recorded.</td></tr>`;
        return;
    }

    logs.forEach(l => {
        const tr = document.createElement("tr");
        const timeStr = new Date(l.timestamp).toLocaleString();
        
        tr.innerHTML = `
            <td><small class="text-muted">${timeStr}</small></td>
            <td><span class="badge badge-info">${l.event_type}</span></td>
            <td><code>${l.table_name}</code></td>
            <td><strong>${l.record_id}</strong></td>
            <td><code>${l.performed_by}</code></td>
            <td>
                <button class="btn secondary-btn btn-sm" onclick="viewAuditDetails(${l.id}, '${escapeHtml(l.previous_value || '')}', '${escapeHtml(l.updated_value || '')}')">Details</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

const VIEW_MODULE_MAP = {
    "view-dashboard": "dashboard",
    "view-product-add": "products",
    "view-product-list": "products",
    "view-gtin-add": "gtin_store",
    "view-gtin-list": "gtin_store",
    "view-sn-import": "code_pool",
    "view-line-add": "lines",
    "view-line-io": "lines",
    "view-line-list": "lines",
    "view-batch-add": "batches",
    "view-batch-list": "batches",
    "view-batch-xml": "batches",
    "view-report-summary": "reports",
    "view-report-detail": "reports",
    "view-verification": "verification",
    "view-sgtin": "sgtin",
    "view-audit-logs": "audit_logs",
    "view-users": "user_management",
    "view-roles": "roles",
    "view-manufacturer": "user_management",
    "view-plant": "user_management"
};

function switchView(viewId) {
    if (!isAuthenticated() && viewId !== "view-dashboard") {
        showAuthOverlay();
        return;
    }

    const modKey = VIEW_MODULE_MAP[viewId];
    if (modKey && modKey !== "dashboard" && !hasPermission(modKey, "view")) {
        alert(`Access Denied: Your account does not have permission to view the ${modKey.toUpperCase()} module.`);
        switchView("view-dashboard");
        return;
    }

    document.querySelectorAll(".portal-view").forEach(view => {
        view.classList.add("hidden");
    });
    
    const target = document.getElementById(viewId);
    if (target) {
        target.classList.remove("hidden");
    }

    // Update active class on nav buttons
    document.querySelectorAll(".portal-nav-btn, .portal-nav-sub-btn, .portal-nav-nested-toggle").forEach(btn => {
        btn.classList.remove("active");
    });

    const activeBtn = document.querySelector(`.portal-nav-btn[data-view="${viewId}"]`) ||
                      document.querySelector(`.portal-nav-sub-btn[data-view="${viewId}"]`);
    if (activeBtn) {
        activeBtn.classList.add("active");
        
        // highlight parent dropdown & nested toggle if it's a sub-menu button
        const parentDropdown = activeBtn.closest(".portal-nav-dropdown");
        if (parentDropdown) {
            const dropBtn = parentDropdown.querySelector(".portal-nav-btn");
            if (dropBtn) dropBtn.classList.add("active");
        }
        const parentNested = activeBtn.closest(".portal-nav-nested-item");
        if (parentNested) {
            const nestedToggle = parentNested.querySelector(":scope > .portal-nav-nested-toggle");
            if (nestedToggle) nestedToggle.classList.add("active");
        }

        // Automatically keep the active submenu expanded in expanded sidebar mode
        if (typeof window.expandActiveSidebarBranch === "function") {
            window.expandActiveSidebarBranch();
        }
    }

    // Auto-refresh data when landing on views
    if (viewId === "view-dashboard") {
        loadBatches();
        loadAllCounts();
    } else if (viewId === "view-line-list") {
        loadLines();
        if (!registeredBatches || registeredBatches.length === 0) loadBatches();
        if (typeof window.switchLineTab === "function") window.switchLineTab("overview");
    } else if (viewId === "view-line-io") {
        populateIoForm();
    } else if (viewId === "view-sn-import") {
        setupPoolImportView();
        window.loadCodePoolStats();
    } else if (viewId === "view-batch-xml") {
        setupXmlReportView();
    } else if (viewId === "view-report-summary") {
        window.loadBatchSummaryReport();
    } else if (viewId === "view-report-detail") {
        setupBatchReportDetailView();
    } else if (viewId === "view-product-add") {
        if (!registeredManufacturers.length || !registeredPlants.length) {
            loadMastersData();
        } else {
            populateMasterContextDropdowns();
        }
    } else if (viewId === "view-product-list") {
        loadMastersData();
        loadProducts();
    } else if (viewId === "view-gtin-add") {
        if (!registeredManufacturers.length || !registeredPlants.length) {
            loadMastersData();
        } else {
            populateMasterContextDropdowns();
        }
    } else if (viewId === "view-gtin-list") {
        loadMastersData();
        loadGtins();
    } else if (viewId === "view-batch-add" || viewId === "view-line-add") {
        if (!registeredManufacturers.length || !registeredPlants.length) {
            loadMastersData();
        } else {
            populateMasterContextDropdowns();
        }
    } else if (viewId === "view-batch-list") {
        loadBatches();
    } else if (viewId === "view-audit-logs") {
        loadAuditLogs();
    } else if (viewId === "view-users") {
        loadUsersTable();
        loadMastersData();
    } else if (viewId === "view-roles") {
        loadRolesView();
    } else if (viewId === "view-manufacturer") {
        loadMastersData();
    } else if (viewId === "view-plant") {
        loadMastersData();
    }
}

window.switchView = switchView;

window.goToAddBatch = function() {
    resetBatchForm();
    switchView("view-batch-add");
};

window.goToAddProduct = function() {
    resetProductForm();
    switchView("view-product-add");
};

window.goToAddGtin = function() {
    resetGtinForm();
    switchView("view-gtin-add");
};

// ----------------- Edit Actions -----------------
window.editProduct = function(productId) {
    const product = registeredProducts.find(p => p.product_id === productId);
    if (!product) return;

    currentProductFormMode = "EDIT";
    currentProductFormId = productId;

    document.getElementById("product-form-title").textContent = `Edit Product: ${productId}`;
    
    // Fill in values
    document.getElementById("prod-regulatory").value = product.regulatory_authority || "";
    document.getElementById("prod-codeprovider").value = product.code_provider || "";
    syncManufacturerSelect(document.getElementById("prod-manufacturer"), product.manufacturer || "", { activeOnly: false });
    syncPlantSelect(document.getElementById("prod-plant"), product.manufacturer || "", product.plant || "", {
        activeOnly: false,
        showAllWhenNoMfg: true
    });
    document.getElementById("prod-marketinglevel").value = product.marketing_level || "";
    
    const prodIdInput = document.getElementById("prod-id");
    prodIdInput.value = product.product_id;
    prodIdInput.readOnly = true;
    prodIdInput.classList.add("readonly-input");

    document.getElementById("prod-name").value = product.name;
    document.getElementById("prod-name2").value = product.product_name_2 || "";
    document.getElementById("prod-name3").value = product.product_name_3 || "";
    document.getElementById("prod-stk").value = product.stk || "";
    document.getElementById("prod-mfgby").value = product.manufactured_by || "";
    document.getElementById("prod-distby").value = product.distributed_by || "";
    document.getElementById("prod-storage").value = product.storage_condition || "";
    document.getElementById("prod-license").value = product.license || "";
    document.getElementById("prod-generic").value = product.generic_name || "";
    document.getElementById("prod-composition").value = product.composition || "";
    document.getElementById("prod-usagedose").value = product.usage_dose || "";
    document.getElementById("prod-remark").value = product.remark || "";
    document.getElementById("prod-price").value = product.unit_price || "";
    document.getElementById("prod-gtin").value = product.gtin;
    
    document.getElementById("prod-ndc").value = product.ndc || "";
    document.getElementById("prod-ndctype").value = product.ndc_type || "";
    document.getElementById("prod-countrycode-type").value = product.country_drug_code_type || "";
    document.getElementById("prod-countrycode").value = product.country_drug_code || "";
    document.getElementById("prod-materialnumber").value = product.internal_material_number || "";
    document.getElementById("prod-nnhrn").value = product.nnhrn || "";
    document.getElementById("prod-nhrnai-type").value = product.nhrn_ai_type || "";
    
    document.getElementById("prod-itemcode-type").value = product.item_code_type || "";
    document.getElementById("prod-itemcode").value = product.item_code || "";
    
    // Toggle active state radio
    const activeRadios = document.getElementsByName("prod-active");
    activeRadios.forEach(radio => {
        radio.checked = (radio.value === "true" && product.is_active) || (radio.value === "false" && !product.is_active);
    });

    document.getElementById("prod-add1").value = product.additional_field_1 || "";
    document.getElementById("prod-add2").value = product.additional_field_2 || "";
    
    // Load image preview
    const preview = document.getElementById("prod-img-preview");
    const previewInfo = document.getElementById("prod-img-size-info");
    if (product.product_image) {
        productBase64Image = product.product_image;
        preview.src = product.product_image;
        preview.classList.remove("hidden");
        previewInfo.textContent = "Existing image loaded.";
    } else {
        productBase64Image = "";
        preview.src = "";
        preview.classList.add("hidden");
        previewInfo.textContent = "";
    }

    // Profile accordion settings (if present)
    const profLenEl = document.getElementById("prof-len");
    if (profLenEl && product.profile) profLenEl.value = product.profile.length;
    const profDupsEl = document.getElementById("prof-dups");
    if (profDupsEl && product.profile) profDupsEl.value = product.profile.allow_duplicate_characters ? "true" : "false";

    // Toggle panels based on authority selection
    toggleAuthorityPanels(product.regulatory_authority);
    updateProductMasterContext();

    // Populate Product Packaging Details from GTIN Store (when linked) + Product profile
    const linkedGtins = (registeredGtins || []).filter(g => g.product_id === product.product_id);
    const primaryGtinRec = linkedGtins.find(g => (g.gtin || "") === (product.gtin || "")) || linkedGtins[0] || null;
    const pkgCatEl = document.getElementById("prod-pkg-category");
    if (pkgCatEl) pkgCatEl.value = (primaryGtinRec && (primaryGtinRec.packaging_category || primaryGtinRec.packaging_level)) || "Primary";
    const codeLenEl = document.getElementById("prod-codelen");
    if (codeLenEl) codeLenEl.value = (primaryGtinRec && primaryGtinRec.code_length) || (product.profile && product.profile.length) || 20;
    const bankLimitEl = document.getElementById("prod-codebank-limit");
    if (bankLimitEl) bankLimitEl.value = (primaryGtinRec && primaryGtinRec.limit) || "";
    const caseQtyEl = document.getElementById("prod-caseqty");
    if (caseQtyEl) caseQtyEl.value = (primaryGtinRec && primaryGtinRec.case_quantity !== null && primaryGtinRec.case_quantity !== undefined) ? primaryGtinRec.case_quantity : "";

    const pkgSizeEl = document.getElementById("prod-pkgsize");
    const pkgSizeCustomEl = document.getElementById("prod-pkgsize-custom");
    if (pkgSizeEl) {
        const sizeVal = (primaryGtinRec && primaryGtinRec.packing_size) || "";
        const hasOpt = Array.from(pkgSizeEl.options).some(o => o.value === sizeVal);
        if (!sizeVal) {
            pkgSizeEl.value = "";
            if (pkgSizeCustomEl) { pkgSizeCustomEl.value = ""; pkgSizeCustomEl.classList.add("hidden"); }
        } else if (hasOpt) {
            pkgSizeEl.value = sizeVal;
            if (pkgSizeCustomEl) { pkgSizeCustomEl.value = ""; pkgSizeCustomEl.classList.add("hidden"); }
        } else {
            pkgSizeEl.value = "__CUSTOM__";
            if (pkgSizeCustomEl) { pkgSizeCustomEl.value = sizeVal; pkgSizeCustomEl.classList.remove("hidden"); }
        }
    }

    const extraContainer = document.getElementById("extra-packaging-levels-container");
    if (extraContainer) {
        extraContainer.innerHTML = "";
        linkedGtins.filter(g => primaryGtinRec && g.id !== primaryGtinRec.id).forEach(extraG => {
            if (typeof window.addExtraPackagingRow === "function") {
                window.addExtraPackagingRow({
                    category: extraG.packaging_category || extraG.packaging_level,
                    gtin: extraG.gtin,
                    codeLength: extraG.code_length,
                    codeProvider: product.code_provider || "Internal",
                    limit: extraG.limit,
                    caseQty: extraG.case_quantity,
                    packSize: extraG.packing_size
                });
            }
        });
    }

    switchView("view-product-add");
};

window.editGtin = function(gtinId) {
    const gtin = registeredGtins.find(g => g.id === gtinId || String(g.id) === String(gtinId));
    if (!gtin) {
        console.warn("GTIN record not found for ID:", gtinId);
        return;
    }

    currentGtinFormMode = "EDIT";
    currentGtinFormId = gtin.id;

    const titleEl = document.getElementById("gtin-form-title");
    if (titleEl) titleEl.textContent = `Edit GTIN Mappings`;

    const mfgEl = document.getElementById("gtin-manufacturer");
    syncManufacturerSelect(mfgEl, gtin.manufacturer || "", { activeOnly: false });

    const plantEl = document.getElementById("gtin-plant");
    syncPlantSelect(plantEl, gtin.manufacturer || "", gtin.plant || "", {
        activeOnly: false,
        showAllWhenNoMfg: true
    });

    const pkgLevelEl = document.getElementById("gtin-pkglevel");
    if (pkgLevelEl) pkgLevelEl.value = gtin.packaging_level || "";
    
    // Set product input, select (if any), and hidden ID safely
    const prod = registeredProducts.find(p => p.product_id === gtin.product_id);
    const prodInput = document.getElementById("gtin-product-input");
    if (prodInput) {
        prodInput.value = prod ? `${prod.name} (${prod.product_id})` : gtin.product_id;
    }
    const prodSelect = document.getElementById("gtin-product-select");
    if (prodSelect) prodSelect.value = gtin.product_id;

    const prodIdEl = document.getElementById("gtin-product-id");
    if (prodIdEl) prodIdEl.value = gtin.product_id;
    
    const prodCodeEl = document.getElementById("gtin-productcode");
    if (prodCodeEl) prodCodeEl.value = gtin.product_code || "";

    const pkgSizeEl = document.getElementById("gtin-pkgsize");
    if (pkgSizeEl) pkgSizeEl.value = gtin.packing_size || "";

    const valEl = document.getElementById("gtin-val");
    if (valEl) valEl.value = gtin.gtin || "";
    
    const enabledRadios = document.getElementsByName("gtin-enabled");
    enabledRadios.forEach(radio => {
        radio.checked = (radio.value === "true" && gtin.enable_gtin) || (radio.value === "false" && !gtin.enable_gtin);
    });

    const caseQtyEl = document.getElementById("gtin-caseqty");
    if (caseQtyEl) caseQtyEl.value = (gtin.case_quantity !== null && gtin.case_quantity !== undefined) ? gtin.case_quantity : "";

    const limitEl = document.getElementById("gtin-limit");
    if (limitEl) limitEl.value = (gtin.limit !== null && gtin.limit !== undefined) ? gtin.limit : "";

    const codeLenEl = document.getElementById("gtin-codelen");
    if (codeLenEl) codeLenEl.value = gtin.code_length || 20;

    // Populate Serial No Type and Packaging Category
    const serialTypeRadios = document.getElementsByName("gtin-serial-type");
    serialTypeRadios.forEach(radio => {
        radio.checked = (radio.value === (gtin.serial_no_type || "SGTIN"));
    });
    const pkgCatSelect = document.getElementById("gtin-pkgcategory");
    if (pkgCatSelect) {
        pkgCatSelect.value = gtin.packaging_category || (gtin.serial_no_type === "SSCC" ? "Tertiary" : "Primary");
    }
    const helperContainer = document.getElementById("serial-type-helper");
    const helperText = document.getElementById("serial-type-helper-text");
    if (helperContainer && helperText) {
        if (gtin.serial_no_type === "SSCC") {
            helperContainer.style.background = "#fff8e6";
            helperContainer.style.borderColor = "#fde293";
            helperContainer.style.color = "#7c4a03";
            helperText.innerHTML = `<strong>SSCC Mode Active:</strong> Encodes AI (00) Serial Shipping Container Code for logistics packaging (Tertiary / Pallet).`;
        } else {
            helperContainer.style.background = "#eaf4fe";
            helperContainer.style.borderColor = "#d0e7fc";
            helperContainer.style.color = "#08445f";
            helperText.innerHTML = `<strong>SGTIN Mode Active:</strong> Encodes AI (01) GTIN + AI (21) Serial Number for saleable trade packaging (Primary / Secondary / Inner).`;
        }
    }

    switchView("view-gtin-add");
};

function editGtin(gtinId) {
    window.editGtin(gtinId);
}

window.editBatch = function(batchId) {
    // Load batch details
    alert(`Editing Batch properties for batch ${batchId}. The serial generated counts cannot be altered, but header attributes can be updated.`);
    
    // We fetch batch and load it into Add Batch form
    fetch(`/api/v1/serialization/batches/${batchId}`)
        .then(res => res.json())
        .then(batch => {
            document.getElementById("batch-form-title").textContent = `Edit Batch: ${batch.batch_id}`;
            syncManufacturerSelect(document.getElementById("batch-manufacturer"), batch.manufacturer || "", { activeOnly: false });
            syncPlantSelect(document.getElementById("batch-plant"), batch.manufacturer || "", batch.plant || "", {
                activeOnly: false,
                showAllWhenNoMfg: true
            });
            document.getElementById("batch-pkglevel").value = batch.packaging_level || "";
            
            // Set product input, select (if any), and hidden ID safely
            const prod = registeredProducts.find(p => p.product_id === batch.product_id);
            const batchProdInput = document.getElementById("batch-product-input");
            if (batchProdInput) {
                batchProdInput.value = prod ? `${prod.name} (${prod.product_id})` : batch.product_id;
            }
            const batchProdSelect = document.getElementById("batch-product-select");
            if (batchProdSelect) batchProdSelect.value = batch.product_id;
            const batchProdId = document.getElementById("batch-product-id");
            if (batchProdId) batchProdId.value = batch.product_id;
            
            document.getElementById("batch-pkgsize").value = batch.packaging_size || "";
            document.getElementById("batch-workorder").value = batch.work_order_no || "";
            document.getElementById("batch-num").value = batch.batch_lot;
            document.getElementById("batch-gtin").value = batch.gtin;
            document.getElementById("batch-mfgdate").value = convertMfgDisplayToDateInput(batch.mfg_date);
            
            // Format expiry YYMMDD back to display or standard text
            document.getElementById("batch-expiry").value = convertApiExpiryToDateInput(batch.expiry_date);
            
            const enabledRadios = document.getElementsByName("batch-enabled");
            enabledRadios.forEach(radio => {
                radio.checked = (radio.value === "true" && batch.is_enabled) || (radio.value === "false" && !batch.is_enabled);
            });

            const aggBatchRadios = document.getElementsByName("batch-aggregated");
            aggBatchRadios.forEach(radio => {
                radio.checked = (radio.value === "true" && batch.aggregated_batch) || (radio.value === "false" && !batch.aggregated_batch);
            });

            document.getElementById("batch-aggregation").checked = batch.package_aggregation;
            document.getElementById("batch-parentcode").checked = batch.parent_code_required;

            // Hide quantity field group for existing edits
            const qtyEl = document.getElementById("batch-qty");
            if (qtyEl) {
                const grp = qtyEl.closest(".form-group");
                if (grp) grp.classList.add("hidden");
            }
            
            // Store edit keys
            const form = document.getElementById("batch-form");
            if (form) {
                form.dataset.mode = "EDIT";
                form.dataset.batchId = batch.batch_id;
            }

            switchView("view-batch-add");
        });
};

// ----------------- Resets -----------------
function resetProductForm() {
    currentProductFormMode = "ADD";
    currentProductFormId = "";
    const title = document.getElementById("product-form-title");
    if (title) title.textContent = "Add Product";
    const form = document.getElementById("product-form");
    if (form) form.reset();
    
    const prodIdInput = document.getElementById("prod-id");
    if (prodIdInput) {
        prodIdInput.readOnly = false;
        prodIdInput.classList.remove("readonly-input");
    }

    const preview = document.getElementById("prod-img-preview");
    if (preview) preview.classList.add("hidden");
    const previewInfo = document.getElementById("prod-img-size-info");
    if (previewInfo) previewInfo.textContent = "";
    productBase64Image = "";

    const dscsa = document.getElementById("panel-dscsa");
    if (dscsa) {
        dscsa.classList.add("hidden");
        dscsa.style.setProperty("display", "none", "important");
    }
    const eufmd = document.getElementById("panel-eufmd");
    if (eufmd) {
        eufmd.classList.add("hidden");
        eufmd.style.setProperty("display", "none", "important");
    }
    const nhrnPanel = document.getElementById("panel-material-nhrn");
    if (nhrnPanel) {
        nhrnPanel.classList.remove("hidden");
        nhrnPanel.style.removeProperty("display");
    }
    syncManufacturerSelect(document.getElementById("prod-manufacturer"), "", { activeOnly: true });
    syncPlantSelect(document.getElementById("prod-plant"), "", "", { activeOnly: true, showAllWhenNoMfg: true });
    const codeLenEl = document.getElementById("prod-codelen");
    if (codeLenEl) codeLenEl.value = 20;
    const pkgSizeCustomEl = document.getElementById("prod-pkgsize-custom");
    if (pkgSizeCustomEl) { pkgSizeCustomEl.value = ""; pkgSizeCustomEl.classList.add("hidden"); }
    const extraContainer = document.getElementById("extra-packaging-levels-container");
    if (extraContainer) extraContainer.innerHTML = "";
    toggleAuthorityPanels("");
    updateProductMasterContext();
}

function resetGtinForm() {
    currentGtinFormMode = "ADD";
    currentGtinFormId = "";
    const title = document.getElementById("gtin-form-title");
    if (title) title.textContent = "Add GTIN";
    const form = document.getElementById("gtin-form");
    if (form) form.reset();
    syncManufacturerSelect(document.getElementById("gtin-manufacturer"), "", { activeOnly: true });
    syncPlantSelect(document.getElementById("gtin-plant"), "", "", { activeOnly: true, showAllWhenNoMfg: true });
    const prodId = document.getElementById("gtin-product-id");
    if (prodId) prodId.value = "";
    const prodInput = document.getElementById("gtin-product-input");
    if (prodInput) prodInput.value = "";

    const serialTypeRadios = document.getElementsByName("gtin-serial-type");
    serialTypeRadios.forEach(radio => {
        radio.checked = (radio.value === "SGTIN");
    });
    const pkgCatSelect = document.getElementById("gtin-pkgcategory");
    if (pkgCatSelect) pkgCatSelect.value = "Primary";
    const helperContainer = document.getElementById("serial-type-helper");
    const helperText = document.getElementById("serial-type-helper-text");
    if (helperContainer && helperText) {
        helperContainer.style.background = "#eaf4fe";
        helperContainer.style.borderColor = "#d0e7fc";
        helperContainer.style.color = "#08445f";
        helperText.innerHTML = `<strong>SGTIN Mode Active:</strong> Encodes AI (01) GTIN + AI (21) Serial Number for saleable trade packaging (Primary / Secondary / Inner).`;
    }
}

function resetBatchForm() {
    const title = document.getElementById("batch-form-title");
    if (title) title.textContent = "Add Batch";
    const form = document.getElementById("batch-form");
    if (form) {
        form.reset();
        form.dataset.mode = "ADD";
        form.dataset.batchId = "";
    }
    syncManufacturerSelect(document.getElementById("batch-manufacturer"), "", { activeOnly: true });
    syncPlantSelect(document.getElementById("batch-plant"), "", "", { activeOnly: true, showAllWhenNoMfg: true });
    const aggBatchRadios = document.getElementsByName("batch-aggregated");
    aggBatchRadios.forEach(radio => {
        radio.checked = (radio.value === "false");
    });
    const qtyEl = document.getElementById("batch-qty");
    if (qtyEl) {
        const grp = qtyEl.closest(".form-group");
        if (grp) grp.classList.remove("hidden");
    }
    const prodId = document.getElementById("batch-product-id");
    if (prodId) prodId.value = "";
    const prodInput = document.getElementById("batch-product-input");
    if (prodInput) prodInput.value = "";
    
    const secRatio = document.getElementById("batch-ratio-sec");
    if (secRatio) secRatio.value = 10;
    const terRatio = document.getElementById("batch-ratio-ter");
    if (terRatio) terRatio.value = 10;
    updateRecipeCalculation();

    generateNewBatchIdempotencyKey();
}

// ----------------- Product Dropdown Select Logic -----------------
function populateProductDropdowns() {
    const gtinDatalist = document.getElementById("gtin-product-datalist");
    const batchDatalist = document.getElementById("batch-product-datalist");
    const gtinSelect = document.getElementById("gtin-product-select");
    const batchSelect = document.getElementById("batch-product-select");
    
    if (gtinDatalist) {
        gtinDatalist.innerHTML = "";
        registeredProducts.forEach(p => {
            const opt = document.createElement("option");
            opt.value = `${p.name} (${p.product_id})`;
            gtinDatalist.appendChild(opt);
        });
    }

    if (batchDatalist) {
        batchDatalist.innerHTML = "";
        registeredProducts.forEach(p => {
            const opt = document.createElement("option");
            opt.value = `${p.name} (${p.product_id})`;
            batchDatalist.appendChild(opt);
        });
    }

    if (gtinSelect) {
        gtinSelect.innerHTML = '<option value="" disabled selected>-- Select Product --</option>';
        registeredProducts.forEach(p => {
            const opt = document.createElement("option");
            opt.value = p.product_id;
            opt.textContent = `${p.name} (${p.product_id})`;
            gtinSelect.appendChild(opt);
        });
    }
    
    if (batchSelect) {
        batchSelect.innerHTML = '<option value="" disabled selected>-- Select Product --</option>';
        registeredProducts.forEach(p => {
            const opt = document.createElement("option");
            opt.value = p.product_id;
            opt.textContent = `${p.name} (${p.product_id})`;
            batchSelect.appendChild(opt);
        });
    }
}

function setupProductDropdownListeners() {
    function handleProductMatch(val, isBatch) {
        if (!val) return;
        const cleanVal = val.trim().toLowerCase();
        const m = registeredProducts.find(p => 
            p.product_id.toLowerCase() === cleanVal ||
            cleanVal.includes(`(${p.product_id.toLowerCase()})`) ||
            p.name.toLowerCase() === cleanVal
        );
        if (m) {
            if (isBatch) {
                const prodIdEl = document.getElementById("batch-product-id");
                if (prodIdEl) prodIdEl.value = m.product_id;
                const mfgEl = document.getElementById("batch-manufacturer");
                if (mfgEl && m.manufacturer) syncManufacturerSelect(mfgEl, m.manufacturer, { activeOnly: false });
                const plantEl = document.getElementById("batch-plant");
                if (plantEl && m.plant) syncPlantSelect(plantEl, m.manufacturer || "", m.plant, { activeOnly: false, showAllWhenNoMfg: true });
                updateBatchGtinFromStore();
            } else {
                const prodIdEl = document.getElementById("gtin-product-id");
                if (prodIdEl) prodIdEl.value = m.product_id;
                const codeEl = document.getElementById("gtin-productcode");
                if (codeEl) codeEl.value = m.product_id;
                const gtinEl = document.getElementById("gtin-val");
                if (gtinEl && m.gtin) gtinEl.value = m.gtin;
                const mfgEl = document.getElementById("gtin-manufacturer");
                if (mfgEl && m.manufacturer) syncManufacturerSelect(mfgEl, m.manufacturer, { activeOnly: false });
                const plantEl = document.getElementById("gtin-plant");
                if (plantEl && m.plant) syncPlantSelect(plantEl, m.manufacturer || "", m.plant, { activeOnly: false, showAllWhenNoMfg: true });
            }
        }
    }

    const gtinInput = document.getElementById("gtin-product-input");
    if (gtinInput) {
        gtinInput.addEventListener("input", (e) => handleProductMatch(e.target.value, false));
        gtinInput.addEventListener("change", (e) => handleProductMatch(e.target.value, false));
    }
    const gtinSelect = document.getElementById("gtin-product-select");
    if (gtinSelect) {
        gtinSelect.addEventListener("change", (e) => handleProductMatch(e.target.value, false));
    }

    const batchInput = document.getElementById("batch-product-input");
    if (batchInput) {
        batchInput.addEventListener("input", (e) => handleProductMatch(e.target.value, true));
        batchInput.addEventListener("change", (e) => handleProductMatch(e.target.value, true));
    }
    const batchSelect = document.getElementById("batch-product-select");
    if (batchSelect) {
        batchSelect.addEventListener("change", (e) => handleProductMatch(e.target.value, true));
    }
}

// ----------------- Serial No Type & Packaging Category Handlers -----------------
function setupSerialTypeHandlers() {
    const radioSgtin = document.querySelector('input[name="gtin-serial-type"][value="SGTIN"]');
    const radioSscc = document.querySelector('input[name="gtin-serial-type"][value="SSCC"]');
    const pkgCategorySelect = document.getElementById("gtin-pkgcategory");
    const pkgLevelSelect = document.getElementById("gtin-pkglevel");
    const helperContainer = document.getElementById("serial-type-helper");
    const helperText = document.getElementById("serial-type-helper-text");

    function updateHelper(type) {
        if (!helperContainer || !helperText) return;
        if (type === "SSCC") {
            helperContainer.style.background = "#fff8e6";
            helperContainer.style.borderColor = "#fde293";
            helperContainer.style.color = "#7c4a03";
            helperText.innerHTML = `<strong>SSCC Mode Active:</strong> Encodes AI (00) Serial Shipping Container Code for logistics packaging (Tertiary / Pallet).`;
        } else {
            helperContainer.style.background = "#eaf4fe";
            helperContainer.style.borderColor = "#d0e7fc";
            helperContainer.style.color = "#08445f";
            helperText.innerHTML = `<strong>SGTIN Mode Active:</strong> Encodes AI (01) GTIN + AI (21) Serial Number for saleable trade packaging (Primary / Secondary / Inner).`;
        }
    }

    // Radio change listeners
    document.querySelectorAll('input[name="gtin-serial-type"]').forEach(radio => {
        radio.addEventListener("change", (e) => {
            const val = e.target.value;
            if (val === "SSCC") {
                if (pkgCategorySelect && (!["Tertiary", "Pallet"].includes(pkgCategorySelect.value))) {
                    pkgCategorySelect.value = "Tertiary";
                }
                if (pkgLevelSelect) pkgLevelSelect.value = "Tertiary";
            } else {
                if (pkgCategorySelect && (!["Primary", "Secondary", "Inner"].includes(pkgCategorySelect.value))) {
                    pkgCategorySelect.value = "Primary";
                }
                if (pkgLevelSelect && pkgCategorySelect) pkgLevelSelect.value = pkgCategorySelect.value;
            }
            updateHelper(val);
        });
    });

    // Packaging Category dropdown change listener
    if (pkgCategorySelect) {
        pkgCategorySelect.addEventListener("change", (e) => {
            const val = e.target.value;
            if (val === "Tertiary" || val === "Pallet") {
                if (radioSscc) radioSscc.checked = true;
                if (pkgLevelSelect && val === "Tertiary") pkgLevelSelect.value = "Tertiary";
                updateHelper("SSCC");
            } else {
                if (radioSgtin) radioSgtin.checked = true;
                if (pkgLevelSelect) pkgLevelSelect.value = val;
                updateHelper("SGTIN");
            }
        });
    }

    // Top Packaging Level dropdown change listener
    if (pkgLevelSelect) {
        pkgLevelSelect.addEventListener("change", (e) => {
            const val = e.target.value;
            if (val === "Tertiary") {
                if (radioSscc) radioSscc.checked = true;
                if (pkgCategorySelect) pkgCategorySelect.value = "Tertiary";
                updateHelper("SSCC");
            } else if (["Primary", "Secondary", "Inner"].includes(val)) {
                if (radioSgtin) radioSgtin.checked = true;
                if (pkgCategorySelect) pkgCategorySelect.value = val;
                updateHelper("SGTIN");
            }
        });
    }

    // Batch Packaging Level dynamic GTIN resolution
    const batchPkgLevel = document.getElementById("batch-pkglevel");
    if (batchPkgLevel) {
        batchPkgLevel.addEventListener("change", () => {
            updateBatchGtinFromStore();
        });
    }
}

// ----------------- Segmented Status Toggle Listeners -----------------
function setupStatusToggleListeners() {
    document.querySelectorAll(".status-toggle-group input[type='radio']").forEach(radio => {
        radio.addEventListener("change", () => {
            const group = radio.closest(".status-toggle-group");
            if (!group) return;
            group.querySelectorAll(".status-toggle-btn").forEach(btn => btn.classList.remove("is-checked"));
            const parentBtn = radio.closest(".status-toggle-btn");
            if (parentBtn && radio.checked) {
                parentBtn.classList.add("is-checked");
            }
        });
    });
}

function updateBatchGtinFromStore() {
    const prodIdEl = document.getElementById("batch-product-id");
    const pkgLevelEl = document.getElementById("batch-pkglevel");
    const gtinEl = document.getElementById("batch-gtin");
    const badgeEl = document.getElementById("batch-gtin-type-badge");
    const aggCheckbox = document.getElementById("batch-aggregation");

    if (!prodIdEl || !prodIdEl.value) {
        if (badgeEl) badgeEl.classList.add("hidden");
        return;
    }

    const productId = prodIdEl.value;
    const pkgLevel = pkgLevelEl ? pkgLevelEl.value : "";

    // Find GTIN matching both product_id and packaging_level
    let matched = null;
    if (pkgLevel && registeredGtins && registeredGtins.length > 0) {
        matched = registeredGtins.find(g => 
            g.product_id === productId && 
            g.packaging_level.toLowerCase() === pkgLevel.toLowerCase() &&
            g.enable_gtin
        );
    }

    // Fallback if no exact packaging level match: any active GTIN for product
    if (!matched && registeredGtins && registeredGtins.length > 0) {
        matched = registeredGtins.find(g => g.product_id === productId && g.enable_gtin);
    }

    if (matched) {
        if (gtinEl) gtinEl.value = matched.gtin;
        if (badgeEl) {
            badgeEl.textContent = `${matched.serial_no_type || "SGTIN"} (${matched.packaging_category || matched.packaging_level})`;
            badgeEl.className = `badge ${matched.serial_no_type === "SSCC" ? "badge-warning" : "badge-info"}`;
            badgeEl.classList.remove("hidden");
        }
        // If SSCC category, auto check package aggregation
        if (matched.serial_no_type === "SSCC" && aggCheckbox) {
            aggCheckbox.checked = true;
        }
    } else {
        // Fallback to Product master GTIN
        const prod = registeredProducts.find(p => p.product_id === productId);
        if (prod && prod.gtin) {
            if (gtinEl) gtinEl.value = prod.gtin;
            if (badgeEl) {
                badgeEl.textContent = "SGTIN (Product Default)";
                badgeEl.className = "badge badge-secondary";
                badgeEl.classList.remove("hidden");
            }
        } else {
            if (badgeEl) badgeEl.classList.add("hidden");
        }
    }
    updateRecipeCalculation();
}

// ----------------- Image Base64 Conversion -----------------
function setupFileHandlers() {
    const fileInput = document.getElementById("prod-image");
    const preview = document.getElementById("prod-img-preview");
    const sizeInfo = document.getElementById("prod-img-size-info");

    fileInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Frontend check for size (Max 3KB = 3072 bytes)
        if (file.size > 3072) {
            alert("Image size should be less than 3kb.");
            fileInput.value = "";
            preview.classList.add("hidden");
            sizeInfo.textContent = "";
            productBase64Image = "";
            return;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
            productBase64Image = event.target.result;
            preview.src = productBase64Image;
            preview.classList.remove("hidden");
            sizeInfo.textContent = `Size: ${(file.size / 1024).toFixed(2)} KB`;
        };
        reader.readAsDataURL(file);
    });
}

// Toggle DSCSA & EUFMD panels in product setup
function toggleAuthorityPanels(authority) {
    const dscsaPanel = document.getElementById("panel-dscsa");
    const eufmdPanel = document.getElementById("panel-eufmd");
    const nhrnPanel = document.getElementById("panel-material-nhrn");
    const nhrnTitle = document.getElementById("panel-material-nhrn-title");

    if (dscsaPanel) {
        dscsaPanel.classList.add("hidden");
        dscsaPanel.style.setProperty("display", "none", "important");
    }
    if (eufmdPanel) {
        eufmdPanel.classList.add("hidden");
        eufmdPanel.style.setProperty("display", "none", "important");
    }

    if (authority === "DSCSA") {
        if (dscsaPanel) {
            dscsaPanel.classList.remove("hidden");
            dscsaPanel.style.setProperty("display", "block", "important");
        }
        if (nhrnPanel) {
            nhrnPanel.classList.add("hidden");
            nhrnPanel.style.setProperty("display", "none", "important");
        }
    } else {
        if (authority === "EUFMD" && eufmdPanel) {
            eufmdPanel.classList.remove("hidden");
            eufmdPanel.style.setProperty("display", "block", "important");
        }
        if (nhrnPanel) {
            nhrnPanel.classList.remove("hidden");
            nhrnPanel.style.removeProperty("display");
        }
        if (nhrnTitle) {
            if (authority === "EUFMD") {
                nhrnTitle.textContent = "When Product Market is EU FMD — Material & NHRN Details";
            } else if (authority === "RUSSIA") {
                nhrnTitle.textContent = "When Product Market is RUSSIA — Material & NHRN Details";
            } else if (authority === "DGFT") {
                nhrnTitle.textContent = "When Product Market is DGFT — Material & NHRN Details";
            } else {
                nhrnTitle.textContent = "Market Material & National Registry Identifiers";
            }
        }
    }
}
window.toggleAuthorityPanels = toggleAuthorityPanels;

window.addExtraPackagingRow = function(preset = {}) {
    const container = document.getElementById("extra-packaging-levels-container");
    if (!container) return;
    const rowIdx = container.children.length + 1;
    const card = document.createElement("div");
    card.className = "extra-packaging-card";
    card.innerHTML = `
        <div class="extra-packaging-card-head">
            <span>Additional Packaging Level #${rowIdx}</span>
            <button type="button" class="btn secondary-btn btn-sm" onclick="this.closest('.extra-packaging-card').remove()">Remove</button>
        </div>
        <div class="form-row">
            <div class="form-group flex-1">
                <label>Packaging Category *</label>
                <select class="extra-pkg-category">
                    <option value="Primary" ${preset.category === "Primary" ? "selected" : ""}>Primary</option>
                    <option value="Secondary" ${!preset.category || preset.category === "Secondary" ? "selected" : ""}>Secondary</option>
                    <option value="Inner" ${preset.category === "Inner" ? "selected" : ""}>Inner</option>
                    <option value="Tertiary" ${preset.category === "Tertiary" ? "selected" : ""}>Tertiary</option>
                    <option value="Case GTIN" ${preset.category === "Case GTIN" ? "selected" : ""}>Case GTIN</option>
                </select>
            </div>
            <div class="form-group flex-1">
                <label>GTIN *</label>
                <input type="text" class="extra-pkg-gtin" maxlength="14" placeholder="Enter 14-digit GTIN" value="${escapeHtml(preset.gtin || "")}">
            </div>
            <div class="form-group flex-1">
                <label>Code Length *</label>
                <input type="number" class="extra-pkg-codelen" min="4" max="30" value="${escapeHtml(String(preset.codeLength || 20))}">
            </div>
        </div>
        <div class="form-row">
            <div class="form-group flex-1">
                <label>Code Bank Limit *</label>
                <input type="number" class="extra-pkg-limit" min="1" placeholder="10000" value="${escapeHtml(String(preset.limit || 10000))}">
            </div>
            <div class="form-group flex-1">
                <label>Case Quantity *</label>
                <input type="number" class="extra-pkg-caseqty" min="0" placeholder="50" value="${preset.caseQty !== undefined && preset.caseQty !== null ? escapeHtml(String(preset.caseQty)) : ""}">
            </div>
            <div class="form-group flex-1">
                <label>Packaging Size *</label>
                <input type="text" class="extra-pkg-size" placeholder="e.g. Shipper 50 Packs" value="${escapeHtml(preset.packSize || "")}">
            </div>
        </div>
    `;
    container.appendChild(card);
};

// ----------------- Form Handlers & Event Listeners -----------------
function setupEventListeners() {
    // Master Data: Manufacturer & Plant form and context listeners
    safeAddListener("manufacturer-form", "submit", handleManufacturerSaveSubmit);
    safeAddListener("mfg-cancel-btn", "click", () => {
        resetManufacturerForm();
    });
    safeAddListener("sub-add-manufacturer", "click", () => {
        resetManufacturerForm();
    });
    safeAddListener("btn-mfg-prefix-info", "click", () => {
        const helpEl = document.getElementById("mfg-prefix-help");
        if (helpEl) helpEl.classList.toggle("hidden");
    });
    safeAddListener("mfg-prefix-input", "input", (e) => {
        e.target.value = e.target.value.replace(/\D/g, "").slice(0, 12);
    });

    safeAddListener("plant-form", "submit", handlePlantSaveSubmit);
    safeAddListener("plant-cancel-btn", "click", () => {
        resetPlantForm();
    });
    safeAddListener("sub-add-plant", "click", () => {
        resetPlantForm();
    });

    // Contextual Manufacturer -> Plant cascading across Products, GTIN & Batch
    safeAddListener("prod-manufacturer", "change", (e) => {
        const mfgVal = e.target.value;
        const prodPlantEl = document.getElementById("prod-plant");
        syncPlantSelect(prodPlantEl, mfgVal, "", {
            activeOnly: currentProductFormMode !== "EDIT",
            showAllWhenNoMfg: true
        });
        updateProductMasterContext();
    });
    safeAddListener("prod-plant", "change", updateProductMasterContext);
    safeAddListener("prod-gtin", "input", updateProductMasterContext);
    safeAddListener("prod-codeprovider", "change", updateProductMasterContext);

    safeAddListener("filt-prod-mfg", "change", (e) => {
        syncPlantSelect(document.getElementById("filt-prod-plant"), e.target.value, "", {
            activeOnly: false,
            placeholder: "-- Select Plant --",
            disablePlaceholder: false,
            showAllWhenNoMfg: true
        });
    });

    safeAddListener("gtin-manufacturer", "change", (e) => {
        syncPlantSelect(document.getElementById("gtin-plant"), e.target.value, "", {
            activeOnly: currentGtinFormMode !== "EDIT",
            showAllWhenNoMfg: true
        });
    });

    safeAddListener("filt-gtin-mfg", "change", (e) => {
        syncPlantSelect(document.getElementById("filt-gtin-plant"), e.target.value, "", {
            activeOnly: false,
            placeholder: "-- Select Plant --",
            disablePlaceholder: false,
            showAllWhenNoMfg: true
        });
    });

    safeAddListener("batch-manufacturer", "change", (e) => {
        syncPlantSelect(document.getElementById("batch-plant"), e.target.value, "", {
            activeOnly: true,
            showAllWhenNoMfg: true
        });
    });

    // Product setup Packaging Details helpers
    safeAddListener("btn-add-extra-packaging", "click", () => {
        if (typeof window.addExtraPackagingRow === "function") {
            window.addExtraPackagingRow();
        }
    });
    safeAddListener("prod-pkgsize", "change", (e) => {
        const customInput = document.getElementById("prod-pkgsize-custom");
        if (!customInput) return;
        if (e.target.value === "__CUSTOM__") {
            customInput.classList.remove("hidden");
            customInput.focus();
        } else {
            customInput.value = "";
            customInput.classList.add("hidden");
        }
    });

    // Product setup authority changer
    safeAddListener("prod-regulatory", "change", (e) => {
        toggleAuthorityPanels(e.target.value);
    });

    // Product setup Save
    safeAddListener("product-form", "submit", handleProductSaveSubmit);
    
    // Product setup Cancel & Add
    safeAddListener("prod-cancel-btn", "click", () => {
        switchView("view-product-list");
    });
    safeAddListener("btn-goto-add-product", "click", () => {
        resetProductForm();
        switchView("view-product-add");
    });

    // GTIN setup Save & Add
    safeAddListener("gtin-form", "submit", handleGtinSaveSubmit);
    safeAddListener("gtin-cancel-btn", "click", () => {
        switchView("view-gtin-list");
    });
    safeAddListener("btn-goto-add-gtin", "click", () => {
        resetGtinForm();
        switchView("view-gtin-add");
    });

    // Batch setup Save & Add
    safeAddListener("batch-form", "submit", handleBatchSaveSubmit);
    safeAddListener("batch-cancel-btn", "click", (e) => {
        e.preventDefault();
        switchView("view-batch-list");
    });
    safeAddListener("btn-goto-add-batch", "click", () => {
        resetBatchForm();
        switchView("view-batch-add");
    });
    safeAddListener("batch-uuid-btn", "click", generateNewBatchIdempotencyKey);

    // Import Simulations
    safeAddListener("prod-import-btn", "click", () => showImportModal("Products"));
    safeAddListener("gtin-import-btn", "click", () => showImportModal("GTINs"));
    safeAddListener("batch-import-btn", "click", () => showImportModal("Batches"));

    safeAddListener("btn-mock-import-close", "click", hideImportModal);
    safeAddListener("btn-mock-import-confirm", "click", executeMockImport);

    // Audit Log Details Close
    safeAddListener("btn-audit-modal-close", "click", () => {
        const modal = document.getElementById("audit-details-modal");
        if (modal) modal.classList.add("hidden");
    });

    // Product Filter Row
    safeAddListener("btn-filter-products", "click", () => {
        const mfgEl = document.getElementById("filt-prod-mfg");
        const plantEl = document.getElementById("filt-prod-plant");
        const mktEl = document.getElementById("filt-prod-mkt");
        const regEl = document.getElementById("filt-prod-reg");
        const searchEl = document.getElementById("filt-prod-search");

        const mfg = mfgEl ? mfgEl.value : "";
        const plant = plantEl ? plantEl.value : "";
        const mkt = mktEl ? mktEl.value : "";
        const reg = regEl ? regEl.value : "";
        const search = searchEl ? searchEl.value.trim().toLowerCase() : "";

        let filtered = registeredProducts;
        if (mfg) filtered = filtered.filter(p => p.manufacturer === mfg);
        if (plant) filtered = filtered.filter(p => p.plant === plant);
        if (mkt) filtered = filtered.filter(p => p.marketing_level === mkt);
        if (reg) filtered = filtered.filter(p => p.regulatory_authority === reg);
        if (search) {
            filtered = filtered.filter(p => 
                p.product_id.toLowerCase().includes(search) || 
                p.name.toLowerCase().includes(search)
            );
        }
        renderProductList(filtered);
    });

    // GTIN Filter Row
    safeAddListener("btn-filter-gtins", "click", () => {
        const mfgEl = document.getElementById("filt-gtin-mfg");
        const plantEl = document.getElementById("filt-gtin-plant");
        const searchEl = document.getElementById("filt-gtin-search");

        const mfg = mfgEl ? mfgEl.value : "";
        const plant = plantEl ? plantEl.value : "";
        const search = searchEl ? searchEl.value.trim().toLowerCase() : "";

        let filtered = registeredGtins;
        if (mfg) filtered = filtered.filter(g => g.manufacturer === mfg);
        if (plant) filtered = filtered.filter(g => g.plant === plant);
        if (search) {
            filtered = filtered.filter(g => 
                g.product_code.toLowerCase().includes(search) || 
                g.gtin.includes(search)
            );
        }
        renderGtinList(filtered);
    });

    // SGTIN Event Listeners
    safeAddListener("sgtin-gtin", "input", (e) => {
        e.target.value = e.target.value.replace(/\D/g, "").slice(0, 14);
    });
    safeAddListener("sgtin-form", "submit", generateSgtinCsv);

    // Verification Event Listeners
    safeAddListener("search-btn", "click", performSerialLookup);
    safeAddListener("search-serial", "keypress", (e) => {
        if (e.key === "Enter") performSerialLookup();
    });
    safeAddListener("update-status-btn", "click", performSerialTransition);

    // Reconcile and Summary Modal Buttons
    safeAddListener("btn-submit-reconcile", "click", () => {
        if (window.submitReconciliation) window.submitReconciliation();
    });
    safeAddListener("btn-close-reconcile-modal", "click", () => {
        if (window.closeReconcileModal) window.closeReconcileModal();
    });
    safeAddListener("btn-close-summary-modal", "click", () => {
        if (window.closeSummaryModal) window.closeSummaryModal();
    });

    // Live Recipe Calculation Listeners
    safeAddListener("batch-qty", "input", updateRecipeCalculation);
    safeAddListener("batch-ratio-sec", "input", updateRecipeCalculation);
    safeAddListener("batch-ratio-ter", "input", updateRecipeCalculation);

    // Packaging Lines & I/O Listeners
    safeAddListener("line-form", "submit", handleLineSaveSubmit);
    safeAddListener("line-io-form", "submit", handleLineIoSaveSubmit);
    safeAddListener("btn-test-line-io", "click", () => window.testLineConnectivity());
    safeAddListener("io-select-line", "change", (e) => populateIoForm(e.target.value));
    safeAddListener("io-select-protocol", "change", (e) => toggleIoPanels(e.target.value));
    safeAddListener("line-protocol-select", "change", (e) => {
        const directInput = document.getElementById("line-api-endpoint");
        const lineIdVal = (document.getElementById("line-id-input")?.value || "line-04").toLowerCase();
        if (directInput && !directInput.value && e.target.value === "DIRECT_API") {
            directInput.value = `${window.location.origin}/api/v1/l2/mock-controller/${lineIdVal}`;
        }
    });

    // Code Pool Reservoir Listeners
    safeAddListener("pool-import-form", "submit", handleCodePoolImportSubmit);
    safeAddListener("pool-import-product", "change", (e) => {
        const prodId = e.target.value;
        const p = registeredProducts.find(prod => prod.product_id === prodId);
        const gtinInput = document.getElementById("pool-import-gtin");
        if (gtinInput && p && p.gtin) {
            gtinInput.value = p.gtin;
        } else {
            const g = registeredGtins.find(gt => gt.product_id === prodId);
            if (gtinInput && g && g.gtin) gtinInput.value = g.gtin;
        }
    });
    safeAddListener("pool-import-file", "change", (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            const textarea = document.getElementById("pool-import-serials");
            if (textarea) textarea.value = evt.target.result;
        };
        reader.readAsText(file);
    });

    // XML Report & Detailed Report Listeners
    safeAddListener("btn-preview-xml", "click", previewSelectedXml);
    safeAddListener("btn-download-selected-xml", "click", downloadSelectedXml);
    safeAddListener("btn-load-detail-report", "click", loadDetailedBatchReport);
}

// ----------------- Save Handlers -----------------
async function handleProductSaveSubmit(e) {
    e.preventDefault();

    const getVal = (id) => {
        const el = document.getElementById(id);
        return el ? el.value.trim() : "";
    };

    const regulatory = getVal("prod-regulatory");
    const codeProvider = getVal("prod-codeprovider");
    const manufacturer = getVal("prod-manufacturer");
    const plant = getVal("prod-plant");
    const marketingLevel = getVal("prod-marketinglevel");
    const productId = getVal("prod-id").toUpperCase();
    const name = getVal("prod-name");
    const gtin = getVal("prod-gtin");
    const pkgCategory = getVal("prod-pkg-category") || "Primary";
    const codeLenRaw = parseInt(getVal("prod-codelen") || "20", 10);
    const codeLength = (!Number.isNaN(codeLenRaw) && codeLenRaw >= 4 && codeLenRaw <= 30) ? codeLenRaw : 20;
    const bankLimitRaw = getVal("prod-codebank-limit");
    const caseQtyRaw = getVal("prod-caseqty");
    const pkgSizeSelect = getVal("prod-pkgsize");
    const pkgSize = pkgSizeSelect === "__CUSTOM__" ? getVal("prod-pkgsize-custom") : pkgSizeSelect;
    const itemCodeType = getVal("prod-itemcode-type");
    const itemCode = getVal("prod-itemcode");

    // Check validations
    if (!manufacturer) return alert("Please Select Manufacturer");
    if (!plant) return alert("Please Select Plant.");
    if (!marketingLevel) return alert("Please Select Marketing Level.");
    if (!productId) return alert("Please enter product code");
    if (!name) return alert("Please enter Product Name.");
    if (!gtin || !/^\d{14}$/.test(gtin)) return alert("Please enter a valid 14-digit GTIN.");
    if (!codeProvider) return alert("Please select Code Provider.");
    if (!regulatory) return alert("Please select Product Market.");

    if (regulatory === "DSCSA") {
        const ndc = getVal("prod-ndc");
        const ndcType = getVal("prod-ndctype");
        if (!ndc) return alert("Please enter NDC");
        if (!ndcType) return alert("Please select NDC Type");
    } else if (regulatory === "EUFMD") {
        const countryType = getVal("prod-countrycode-type");
        const countryCode = getVal("prod-countrycode");
        if (!countryType || !countryCode) return alert("Please enter Country Drug Code");
    }

    if (!itemCodeType) return alert("Please select Item Code Type");
    if (!itemCode) return alert("Please enter Item Code");
    if (!productBase64Image) return alert("Please enter image");

    const activeRadios = document.getElementsByName("prod-active");
    let isActive = true;
    activeRadios.forEach(r => { if (r.checked) isActive = r.value === "true"; });

    const payload = {
        product_id: productId,
        name: name,
        gtin: gtin,
        status: "ACTIVE",
        profile: {
            length: codeLength,
            alphabet: "23456789ABCDEFGHJKMNPQRSTVWXYZ",
            require_alpha: true,
            require_numeric: true,
            allow_duplicate_characters: false
        },
        regulatory_authority: regulatory || null,
        code_provider: codeProvider || null,
        manufacturer: manufacturer,
        plant: plant,
        marketing_level: marketingLevel,
        product_code: productId,
        product_name_2: getVal("prod-name2") || null,
        product_name_3: getVal("prod-name3") || null,
        stk: getVal("prod-stk") || null,
        manufactured_by: getVal("prod-mfgby") || null,
        distributed_by: getVal("prod-distby") || null,
        storage_condition: getVal("prod-storage") || null,
        license: getVal("prod-license") || null,
        generic_name: getVal("prod-generic") || null,
        composition: getVal("prod-composition") || null,
        usage_dose: getVal("prod-usagedose") || null,
        remark: getVal("prod-remark") || null,
        product_image: productBase64Image,
        unit_price: getVal("prod-price") || null,
        ndc: getVal("prod-ndc") || null,
        ndc_type: getVal("prod-ndctype") || null,
        country_drug_code_type: regulatory === "EUFMD" ? (getVal("prod-countrycode-type") || null) : null,
        country_drug_code: regulatory === "EUFMD" ? (getVal("prod-countrycode") || null) : null,
        internal_material_number: regulatory === "DSCSA" ? null : (getVal("prod-materialnumber") || null),
        nnhrn: regulatory === "DSCSA" ? null : (getVal("prod-nnhrn") || null),
        nhrn_ai_type: regulatory === "DSCSA" ? null : (getVal("prod-nhrnai-type") || null),
        item_code_type: itemCodeType,
        item_code: itemCode,
        is_active: isActive,
        additional_field_1: getVal("prod-add1") || null,
        additional_field_2: getVal("prod-add2") || null
    };

    const msg = document.getElementById("prod-message");
    msg.textContent = "Saving product...";
    msg.className = "form-message";

    try {
        const url = currentProductFormMode === "ADD" ? "/api/v1/products" : `/api/v1/products/${currentProductFormId}`;
        const method = currentProductFormMode === "ADD" ? "POST" : "PUT";
        
        const res = await fetch(url, {
            method: method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (res.ok) {
            // Sync primary & additional packaging details into GTIN Store if configured
            const pkgEntries = [];
            if (pkgSize && bankLimitRaw) {
                const limitNum = parseInt(bankLimitRaw, 10);
                const caseNum = caseQtyRaw !== "" ? parseInt(caseQtyRaw, 10) : (pkgCategory === "Primary" ? 1 : 0);
                if (limitNum > 0) {
                    pkgEntries.push({
                        manufacturer,
                        plant,
                        packaging_level: pkgCategory,
                        product_id: data.product_id,
                        product_code: data.product_id,
                        packing_size: pkgSize,
                        gtin: gtin,
                        enable_gtin: isActive,
                        case_quantity: Number.isNaN(caseNum) ? null : caseNum,
                        limit: limitNum,
                        code_length: codeLength,
                        serial_no_type: (pkgCategory === "Tertiary" || pkgCategory === "Case GTIN") ? "SSCC" : "SGTIN",
                        packaging_category: pkgCategory
                    });
                }
            }
            document.querySelectorAll("#extra-packaging-levels-container .extra-packaging-card").forEach(card => {
                const exCat = card.querySelector(".extra-pkg-category")?.value || "Secondary";
                const exGtin = (card.querySelector(".extra-pkg-gtin")?.value || "").trim();
                const exLen = parseInt(card.querySelector(".extra-pkg-codelen")?.value || "20", 10) || 20;
                const exLimit = parseInt(card.querySelector(".extra-pkg-limit")?.value || "10000", 10) || 10000;
                const exCaseRaw = card.querySelector(".extra-pkg-caseqty")?.value;
                const exCase = exCaseRaw !== "" && exCaseRaw !== undefined ? parseInt(exCaseRaw, 10) : null;
                const exSize = (card.querySelector(".extra-pkg-size")?.value || "").trim() || "Standard Pack";
                if (/^\d{14}$/.test(exGtin)) {
                    pkgEntries.push({
                        manufacturer,
                        plant,
                        packaging_level: exCat,
                        product_id: data.product_id,
                        product_code: data.product_id,
                        packing_size: exSize,
                        gtin: exGtin,
                        enable_gtin: isActive,
                        case_quantity: exCase,
                        limit: exLimit,
                        code_length: exLen,
                        serial_no_type: (exCat === "Tertiary" || exCat === "Case GTIN") ? "SSCC" : "SGTIN",
                        packaging_category: exCat
                    });
                }
            });

            for (const gPayload of pkgEntries) {
                try {
                    const existingG = (registeredGtins || []).find(g => g.gtin === gPayload.gtin);
                    if (existingG) {
                        await fetch(`/api/v1/gtin-store/${existingG.id}`, {
                            method: "PUT",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(gPayload)
                        });
                    } else {
                        await fetch("/api/v1/gtin-store", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(gPayload)
                        });
                    }
                } catch (gtinSyncErr) {
                    console.warn("GTIN Store sync warning:", gtinSyncErr);
                }
            }

            msg.textContent = `Product saved successfully: ${data.product_id}`;
            msg.className = "form-message success";
            loadProducts();
            loadGtins();
            loadAuditLogs();
            setTimeout(() => {
                switchView("view-product-list");
                resetProductForm();
            }, 1000);
        } else {
            msg.textContent = `Error: ${data.detail || "Failed to save product."}`;
            msg.className = "form-message error";
        }
    } catch (err) {
        console.error("Product save error:", err);
        msg.textContent = `Error: ${err.message || "connection failed."}`;
        msg.className = "form-message error";
    }
}

async function handleGtinSaveSubmit(e) {
    e.preventDefault();

    const manufacturer = document.getElementById("gtin-manufacturer").value;
    const plant = document.getElementById("gtin-plant").value;
    let productId = document.getElementById("gtin-product-id").value;
    const productInputVal = document.getElementById("gtin-product-input") ? document.getElementById("gtin-product-input").value.trim() : "";
    if (!productId && productInputVal) {
        const m = registeredProducts.find(p => 
            p.product_id.toLowerCase() === productInputVal.toLowerCase() ||
            productInputVal.toLowerCase().includes(`(${p.product_id.toLowerCase()})`) ||
            p.name.toLowerCase() === productInputVal.toLowerCase()
        );
        if (m) {
            productId = m.product_id;
            document.getElementById("gtin-product-id").value = m.product_id;
        }
    }

    const packagingLevel = document.getElementById("gtin-pkglevel").value;
    const packagingSize = document.getElementById("gtin-pkgsize").value.trim();
    const gtin = document.getElementById("gtin-val").value.trim();
    const limit = parseInt(document.getElementById("gtin-limit").value, 10);
    const codeLength = parseInt(document.getElementById("gtin-codelen").value, 10);
    const caseQtyInput = document.getElementById("gtin-caseqty").value;
    const caseQuantity = caseQtyInput ? parseInt(caseQtyInput, 10) : null;

    // Validations
    if (!manufacturer) return alert("Please Select Manufactures");
    if (!plant) return alert("Please Select Plant.");
    if (!productId) return alert("Please enter Product.");
    if (!packagingLevel) return alert("Please enter Packaging Level.");
    if (!packagingSize) return alert("Please enter Packaging Size.");
    if (!gtin) return alert("Please Select GTIN.");
    if (packagingLevel.toUpperCase() === "PRIMARY") {
        if (!caseQuantity || caseQuantity === 0) return alert("Please enter Case Quantity.");
    }
    if (!limit) return alert("Please enter Limit.");
    if (!codeLength) return alert("Please enter code length");

    const enabledRadios = document.getElementsByName("gtin-enabled");
    let enableGtin = true;
    enabledRadios.forEach(r => { if (r.checked) enableGtin = r.value === "true"; });

    const serialTypeRadio = document.querySelector('input[name="gtin-serial-type"]:checked');
    const serialNoType = serialTypeRadio ? serialTypeRadio.value : "SGTIN";
    const pkgCategoryEl = document.getElementById("gtin-pkgcategory");
    const packagingCategory = pkgCategoryEl ? pkgCategoryEl.value : (serialNoType === "SSCC" ? "Tertiary" : "Primary");

    const payload = {
        manufacturer,
        plant,
        packaging_level: packagingLevel,
        product_id: productId,
        product_code: productId,
        packing_size: packagingSize,
        gtin,
        enable_gtin: enableGtin,
        case_quantity: caseQuantity,
        limit,
        code_length: codeLength,
        serial_no_type: serialNoType,
        packaging_category: packagingCategory
    };

    const msg = document.getElementById("gtin-message");
    msg.textContent = "Saving GTIN config...";
    msg.className = "form-message";

    try {
        const url = currentGtinFormMode === "ADD" ? "/api/v1/gtin-store" : `/api/v1/gtin-store/${currentGtinFormId}`;
        const method = currentGtinFormMode === "ADD" ? "POST" : "PUT";

        const res = await fetch(url, {
            method: method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (res.ok) {
            msg.textContent = `GTIN saved successfully: ${data.gtin}`;
            msg.className = "form-message success";
            loadGtins();
            loadAuditLogs();
            setTimeout(() => {
                switchView("view-gtin-list");
                resetGtinForm();
            }, 1000);
        } else {
            msg.textContent = `Error: ${data.detail || "Failed to save GTIN."}`;
            msg.className = "form-message error";
        }
    } catch (err) {
        console.error("GTIN save error:", err);
        msg.textContent = `Error: ${err.message || "connection failed."}`;
        msg.className = "form-message error";
    }
}

async function handleBatchSaveSubmit(e) {
    e.preventDefault();

    const getVal = (id) => {
        const el = document.getElementById(id);
        return el ? el.value.trim() : "";
    };

    const manufacturer = getVal("batch-manufacturer");
    const plant = getVal("batch-plant");
    const packagingLevel = getVal("batch-pkglevel");
    
    let productId = getVal("batch-product-id");
    const productInputVal = getVal("batch-product-input");
    if (!productId && productInputVal) {
        const m = registeredProducts.find(p => 
            p.product_id.toLowerCase() === productInputVal.toLowerCase() ||
            productInputVal.toLowerCase().includes(`(${p.product_id.toLowerCase()})`) ||
            p.name.toLowerCase() === productInputVal.toLowerCase()
        );
        if (m) {
            productId = m.product_id;
            const pidEl = document.getElementById("batch-product-id");
            if (pidEl) pidEl.value = m.product_id;
        }
    }

    const packagingSize = getVal("batch-pkgsize");
    const workOrder = getVal("batch-workorder");
    const batchLot = getVal("batch-num").toUpperCase();
    const gtin = getVal("batch-gtin");
    const mfgDateRaw = getVal("batch-mfgdate");
    const expiryDateRaw = getVal("batch-expiry");
    const mfgDate = convertDateInputToMfgDisplay(mfgDateRaw);
    const expiryDate = convertDateInputToApiExpiry(expiryDateRaw);
    const qtyVal = getVal("batch-qty");
    const quantity = qtyVal ? parseInt(qtyVal, 10) : 10;
    const idempotencyKey = getVal("batch-idempotency");

    // Validations matching alternate flow specs
    if (!manufacturer) return alert("Please Select Manufactures");
    if (!plant) return alert("Please Select Plant.");
    if (!packagingLevel) return alert("Please enter Packaging Level.");
    if (!productId) return alert("Please enter Product.");
    if (!packagingSize) return alert("Please enter Packaging Size.");
    if (!workOrder) return alert("Please enter Work Order No.");
    if (!batchLot) return alert("Please enter Batch Number.");
    if (!gtin) return alert("Please Select GTIN.");
    if (!mfgDateRaw) return alert("Please enter Manufacturing Date.");
    if (!expiryDateRaw) return alert("Please enter Expiry Date.");
    if (!quantity || quantity <= 0) return alert("Please enter valid Quantity.");

    const enabledRadios = document.getElementsByName("batch-enabled");
    let isEnabled = true;
    enabledRadios.forEach(r => { if (r.checked) isEnabled = r.value === "true"; });

    const aggBatchRadios = document.getElementsByName("batch-aggregated");
    let isAggregatedBatch = false;
    aggBatchRadios.forEach(r => { if (r.checked) isAggregatedBatch = r.value === "true"; });

    const aggEl = document.getElementById("batch-aggregation");
    const packageAggregation = aggEl ? aggEl.checked : false;
    const parentEl = document.getElementById("batch-parentcode");
    const parentCodeRequired = parentEl ? parentEl.checked : false;

    const lineId = getVal("batch-line") || "Line 01";
    const ioChannel = getVal("batch-io-channel") || "DIRECT_API";
    const secRatioVal = getVal("batch-ratio-sec");
    const terRatioVal = getVal("batch-ratio-ter");
    const secRatio = secRatioVal ? parseInt(secRatioVal, 10) : 10;
    const terRatio = terRatioVal ? parseInt(terRatioVal, 10) : 10;

    const payload = {
        manufacturer,
        plant,
        packaging_level: packagingLevel,
        product_id: productId,
        packaging_size: packagingSize,
        work_order_no: workOrder,
        batch_lot: batchLot,
        gtin,
        mfg_date: mfgDate,
        expiry_date: expiryDate,
        quantity,
        is_enabled: isEnabled,
        package_aggregation: packageAggregation,
        parent_code_required: parentCodeRequired,
        aggregated_batch: isAggregatedBatch,
        idempotency_key: idempotencyKey,
        line_id: lineId,
        io_channel: ioChannel,
        secondary_ratio: secRatio,
        tertiary_ratio: terRatio
    };

    const msg = document.getElementById("batch-message");
    msg.textContent = "Saving batch & generating serial codes...";
    msg.className = "form-message";

    const formEl = document.getElementById("batch-form");
    const formMode = (formEl && formEl.dataset.mode) || "ADD";
    const editBatchId = (formEl && formEl.dataset.batchId) || "";

    try {
        const url = formMode === "ADD" ? "/api/v1/batches" : `/api/v1/batches/${editBatchId}`;
        const method = formMode === "ADD" ? "POST" : "PUT";

        const res = await fetch(url, {
            method: method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (res.ok) {
            msg.textContent = `Batch saved successfully: ${data.batch_id}`;
            msg.className = "form-message success";
            loadBatches();
            loadAuditLogs();
            setTimeout(() => {
                switchView("view-batch-list");
                resetBatchForm();
            }, 1000);
        } else {
            msg.textContent = `Error: ${data.detail || "Failed to register batch."}`;
            msg.className = "form-message error";
        }
    } catch (err) {
        console.error("Batch save error:", err);
        msg.textContent = `Error: ${err.message || "connection failed."}`;
        msg.className = "form-message error";
    }
}

// ----------------- Mock Excel Import Simulation -----------------
let activeImportModule = "";
function showImportModal(moduleName) {
    activeImportModule = moduleName;
    document.getElementById("mock-import-modal").classList.remove("hidden");
}

function hideImportModal() {
    document.getElementById("mock-import-modal").classList.add("hidden");
    document.getElementById("mock-excel-file").value = "";
}

function executeMockImport() {
    const file = document.getElementById("mock-excel-file").files[0];
    if (!file) {
        alert("Please select a file to import.");
        return;
    }
    
    // Simulate import
    alert(`Success: 5 mock records imported into ${activeImportModule} master store database.`);
    loadAllData();
    hideImportModal();
}

// ----------------- Client-Friendly Audit Trail Text Formatter -----------------
const AUDIT_FIELD_LABELS = {
    "id": "Record ID",
    "batch_id": "Batch ID",
    "batch_lot": "Batch / Lot Number",
    "product_id": "Product Code / ID",
    "product_code": "Product Code",
    "product_name": "Product Name",
    "gtin": "GTIN (GS1 Barcode)",
    "status": "Operational Status",
    "mfg_date": "Manufacturing Date",
    "expiry_date": "Expiry Date",
    "manufacturer": "Manufacturer",
    "plant": "Production Plant",
    "packaging_level": "Packaging Level",
    "packaging_size": "Packaging Size",
    "packing_size": "Packing Size",
    "packaging_category": "Packaging Category",
    "package_aggregation": "Package Aggregation",
    "parent_code_required": "Parent Code Required",
    "aggregated_batch": "Aggregated Batch",
    "work_order_no": "Work Order No.",
    "requested_quantity": "Requested Target Quantity",
    "generated_quantity": "Total Generated Serials",
    "start_sequence": "Start Sequence",
    "end_sequence": "End Sequence",
    "secondary_ratio": "Secondary Ratio",
    "tertiary_ratio": "Tertiary Ratio",
    "primary_quantity": "Primary Count",
    "secondary_quantity": "Secondary Count",
    "tertiary_quantity": "Tertiary Count",
    "yield_percentage": "Reconciliation Yield",
    "good_count": "Good Units Inspected",
    "rejected_count": "Rejected / Defect Units",
    "unused_returned_count": "Unused Codes Returned to Reservoir",
    "reconciled_good_count": "Good Packs Reconciled",
    "reconciled_rejected_count": "Rejected Packs Reconciled",
    "reconciled_unused_count": "Unused Codes Reconciled",
    "is_locked": "Batch Locked Status",
    "is_enabled": "Active Status",
    "enable_gtin": "GTIN Active Status",
    "line_id": "Packaging Line ID",
    "line_name": "Line Name",
    "line_code": "Line Code",
    "io_channel": "Line I/O Interface",
    "case_quantity": "Case Pack Quantity",
    "limit": "Serial Generation Limit",
    "code_length": "Barcode Code Length",
    "serial_no_type": "Serial Number Standard",
    "username": "User Account ID",
    "display_name": "User Full Name",
    "role_name": "Assigned Role",
    "role_id": "Role ID",
    "description": "Role / Record Description",
    "permissions": "Assigned Module Permissions",
    "last_login": "Last Login Timestamp",
    "created_at": "Record Creation Timestamp",
    "updated_at": "Record Update Timestamp",
    "client_ip": "Client IP Address",
    "request_id": "Request Trace ID"
};

function formatAuditFieldLabel(key) {
    if (AUDIT_FIELD_LABELS[key]) return AUDIT_FIELD_LABELS[key];
    return key.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase());
}

function formatAuditValueAsText(key, val) {
    if (val === null || val === undefined || val === "") {
        return '<span style="color: #94a3b8; font-style: italic;">None / Unset</span>';
    }
    if (typeof val === "boolean") {
        return val ? '<span class="badge badge-success" style="background: #e6f4ea; color: #137333; padding: 2px 8px; border-radius: 4px; font-weight: 600;">Yes (Active)</span>' 
                   : '<span class="badge badge-secondary" style="background: #f1f3f4; color: #5f6368; padding: 2px 8px; border-radius: 4px; font-weight: 600;">No (Inactive)</span>';
    }
    if (key === "yield_percentage" && typeof val === "number") {
        return `<strong>${val}%</strong>`;
    }
    if (key === "permissions" && typeof val === "object") {
        const rows = [];
        for (const [mod, acts] of Object.entries(val)) {
            const modLabel = mod.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase());
            let actList = "";
            if (Array.isArray(acts)) {
                actList = acts.map(a => a.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase())).join(", ");
            } else if (typeof acts === "object" && acts !== null) {
                actList = Object.keys(acts).filter(k => acts[k]).map(k => k.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase())).join(", ");
            } else {
                actList = String(acts);
            }
            rows.push(`<div style="margin-bottom: 3px;"><strong>${modLabel}:</strong> <span style="color: #0f5d7f;">${actList || 'No Actions'}</span></div>`);
        }
        return rows.length ? `<div style="font-size: 0.85rem; line-height: 1.4;">${rows.join("")}</div>` : "None";
    }
    if (typeof val === "object") {
        try {
            const entries = Object.entries(val).map(([k, v]) => `<div><strong>${formatAuditFieldLabel(k)}:</strong> ${String(v)}</div>`);
            return `<div style="font-size: 0.85rem;">${entries.join("")}</div>`;
        } catch (_) {
            return JSON.stringify(val);
        }
    }
    if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(val)) {
        try {
            return `<span>${new Date(val).toLocaleString()}</span>`;
        } catch (_) {}
    }
    return `<span>${escapeHtml(String(val))}</span>`;
}

window.toggleAuditRawView = function() {
    const rawSec = document.getElementById("audit-raw-section");
    const textSec = document.getElementById("audit-text-container");
    const toggleBtn = document.getElementById("btn-toggle-audit-view");
    if (!rawSec || !textSec) return;

    if (rawSec.classList.contains("hidden")) {
        rawSec.classList.remove("hidden");
        textSec.classList.add("hidden");
        if (toggleBtn) toggleBtn.textContent = "Switch to Client Text View";
    } else {
        rawSec.classList.add("hidden");
        textSec.classList.remove("hidden");
        if (toggleBtn) toggleBtn.textContent = "View Technical JSON";
    }
};

window.viewAuditDetails = function(id, prevValEscaped, newValEscaped) {
    // 1. Reset toggle state to always show client text by default
    const rawSec = document.getElementById("audit-raw-section");
    const textSec = document.getElementById("audit-text-container");
    const toggleBtn = document.getElementById("btn-toggle-audit-view");
    if (rawSec) rawSec.classList.add("hidden");
    if (textSec) textSec.classList.remove("hidden");
    if (toggleBtn) toggleBtn.textContent = "View Technical JSON";

    // 2. Retrieve the log object
    const logItem = (window.currentAuditLogs || []).find(l => l.id === id) || null;
    
    // Parse previous and updated values
    let prevObj = null;
    let newObj = null;

    try {
        const rawPrev = logItem ? logItem.previous_value : (prevValEscaped ? unescapeHtml(prevValEscaped) : null);
        if (rawPrev && rawPrev !== "None") {
            prevObj = typeof rawPrev === "object" ? rawPrev : JSON.parse(rawPrev);
        }
    } catch (_) {
        prevObj = prevValEscaped ? unescapeHtml(prevValEscaped) : null;
    }

    try {
        const rawNew = logItem ? logItem.updated_value : (newValEscaped ? unescapeHtml(newValEscaped) : null);
        if (rawNew && rawNew !== "None") {
            newObj = typeof rawNew === "object" ? rawNew : JSON.parse(rawNew);
        }
    } catch (_) {
        newObj = newValEscaped ? unescapeHtml(newValEscaped) : null;
    }

    // Populate fallback raw JSON pre blocks
    const prevPre = document.getElementById("audit-prev-json");
    const newPre = document.getElementById("audit-new-json");
    if (prevPre) prevPre.textContent = prevObj ? (typeof prevObj === "object" ? JSON.stringify(prevObj, null, 4) : String(prevObj)) : "None (Create Record)";
    if (newPre) newPre.textContent = newObj ? (typeof newObj === "object" ? JSON.stringify(newObj, null, 4) : String(newObj)) : "None (Delete Record)";

    // Format metadata
    const eventType = logItem ? logItem.event_type : "AUDIT_EVENT";
    const tableName = logItem ? logItem.table_name : "database";
    const recordId = logItem ? logItem.record_id : id;
    const performedBy = logItem ? logItem.performed_by : "system";
    const timestampStr = logItem ? new Date(logItem.timestamp).toLocaleString() : new Date().toLocaleString();

    let friendlyEvent = eventType.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase());
    let friendlyTable = tableName.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase());
    if (tableName === "gtin_store") friendlyTable = "GTIN & Barcode Repository";
    if (tableName === "batches") friendlyTable = "Batch Production";
    if (tableName === "products") friendlyTable = "Product Master Catalog";
    if (tableName === "users") friendlyTable = "User Accounts";
    if (tableName === "roles") friendlyTable = "Roles & Permissions";

    // 3. Build Client-Friendly Text Layout
    let html = `
        <div class="audit-meta-grid" style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; margin-bottom: 16px; display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px;">
            <div>
                <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700;">Action Performed</div>
                <div style="font-size: 0.95rem; font-weight: 700; color: #0f172a;">${friendlyEvent}</div>
            </div>
            <div>
                <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700;">Target Section</div>
                <div style="font-size: 0.95rem; font-weight: 600; color: #0f2d59;">${friendlyTable}</div>
            </div>
            <div>
                <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700;">Record Reference</div>
                <div style="font-size: 0.95rem; font-weight: 700; color: #1e293b;">${recordId}</div>
            </div>
            <div>
                <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700;">Operator / User</div>
                <div style="font-size: 0.95rem; font-weight: 600; color: #0b6343;">${performedBy}</div>
            </div>
            <div>
                <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 700;">Logged At</div>
                <div style="font-size: 0.88rem; font-weight: 500; color: #475569;">${timestampStr}</div>
            </div>
        </div>
    `;

    // CASE 1: Both Previous & Updated exist (Record Update)
    if (prevObj && newObj && typeof prevObj === "object" && typeof newObj === "object") {
        const allKeys = Array.from(new Set([...Object.keys(prevObj), ...Object.keys(newObj)]));
        const changedKeys = [];

        allKeys.forEach(k => {
            if (JSON.stringify(prevObj[k]) !== JSON.stringify(newObj[k])) {
                changedKeys.push(k);
            }
        });

        if (changedKeys.length > 0) {
            html += `
                <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                        <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #d97706;"></span>
                        <strong style="color: #92400e; font-size: 0.92rem;">Summary of Changes (${changedKeys.length} field${changedKeys.length > 1 ? 's' : ''} modified):</strong>
                    </div>
                    <div style="overflow-x: auto; -webkit-overflow-scrolling: touch;">
                        <table class="table audit-changes-table" style="width: 100%; margin: 0; background: #ffffff; border-radius: 6px; overflow: hidden; font-size: 0.86rem; border: 1px solid #fed7aa;">
                            <thead>
                                <tr style="background: #fef3c7; color: #78350f; text-align: left;">
                                    <th style="padding: 9px 12px; width: 30%;">Field / Property</th>
                                    <th style="padding: 9px 12px; width: 35%;">Previous Value (Before)</th>
                                    <th style="padding: 9px 12px; width: 35%;">Updated Value (After)</th>
                                </tr>
                            </thead>
                            <tbody>
            `;

            changedKeys.forEach(k => {
                const label = formatAuditFieldLabel(k);
                const beforeVal = formatAuditValueAsText(k, prevObj[k]);
                const afterVal = formatAuditValueAsText(k, newObj[k]);

                html += `
                    <tr style="border-top: 1px solid #f3f4f6;">
                        <td style="font-weight: 600; color: #1e293b; padding: 10px 12px; vertical-align: top;">${label}</td>
                        <td style="color: #991b1b; background: #fff5f5; padding: 10px 12px; vertical-align: top;">${beforeVal}</td>
                        <td style="color: #166534; background: #f0fdf4; font-weight: 600; padding: 10px 12px; vertical-align: top;">${afterVal}</td>
                    </tr>
                `;
            });

            html += `
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        // Show full updated record details
        html += `
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px;">
                <h4 style="margin: 0 0 12px; font-size: 0.88rem; color: #475569; text-transform: uppercase; letter-spacing: 0.04em;">Current Record State (All Values)</h4>
                <div class="audit-kv-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 10px;">
        `;

        Object.keys(newObj).forEach(k => {
            const label = formatAuditFieldLabel(k);
            const val = formatAuditValueAsText(k, newObj[k]);
            html += `
                <div class="audit-kv-item" style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #f1f5f9; padding: 6px 0; gap: 12px;">
                    <span class="audit-kv-label" style="color: #64748b; font-size: 0.84rem; flex-shrink: 0;">${label}:</span>
                    <span class="audit-kv-val" style="font-weight: 600; color: #0f172a; font-size: 0.86rem; text-align: right;">${val}</span>
                </div>
            `;
        });

        html += `
                </div>
            </div>
        `;

    // CASE 2: New Record Created (prevObj is null or empty)
    } else if (newObj) {
        html += `
            <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
                <div style="display: flex; align-items: center; gap: 8px;">
                    <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #16a34a;"></span>
                    <strong style="color: #166534; font-size: 0.92rem;">New Record Created</strong>
                    <span style="color: #15803d; font-size: 0.84rem;">— This entry was provisioned with the following details:</span>
                </div>
            </div>
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px;">
                <h4 style="margin: 0 0 12px; font-size: 0.88rem; color: #475569; text-transform: uppercase; letter-spacing: 0.04em;">Registered Properties</h4>
                <div class="audit-kv-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 10px;">
        `;

        if (typeof newObj === "object") {
            Object.keys(newObj).forEach(k => {
                const label = formatAuditFieldLabel(k);
                const val = formatAuditValueAsText(k, newObj[k]);
                html += `
                    <div class="audit-kv-item" style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #f1f5f9; padding: 6px 0; gap: 12px;">
                        <span class="audit-kv-label" style="color: #64748b; font-size: 0.84rem; flex-shrink: 0;">${label}:</span>
                        <span class="audit-kv-val" style="font-weight: 600; color: #0f172a; font-size: 0.86rem; text-align: right;">${val}</span>
                    </div>
                `;
            });
        } else {
            html += `<div style="font-size: 0.9rem; color: #0f172a;">${escapeHtml(String(newObj))}</div>`;
        }

        html += `
                </div>
            </div>
        `;

    // CASE 3: Record Deleted (newObj is null or empty)
    } else if (prevObj) {
        html += `
            <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
                <div style="display: flex; align-items: center; gap: 8px;">
                    <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #dc2626;"></span>
                    <strong style="color: #991b1b; font-size: 0.92rem;">Record Deleted</strong>
                    <span style="color: #b91c1c; font-size: 0.84rem;">— This entry was removed from the database tables.</span>
                </div>
            </div>
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px;">
                <h4 style="margin: 0 0 12px; font-size: 0.88rem; color: #475569; text-transform: uppercase; letter-spacing: 0.04em;">Archived Record Values Prior to Deletion</h4>
                <div class="audit-kv-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 10px;">
        `;

        if (typeof prevObj === "object") {
            Object.keys(prevObj).forEach(k => {
                const label = formatAuditFieldLabel(k);
                const val = formatAuditValueAsText(k, prevObj[k]);
                html += `
                    <div class="audit-kv-item" style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #f1f5f9; padding: 6px 0; gap: 12px;">
                        <span class="audit-kv-label" style="color: #64748b; font-size: 0.84rem; flex-shrink: 0;">${label}:</span>
                        <span class="audit-kv-val" style="font-weight: 600; color: #0f172a; font-size: 0.86rem; text-align: right;">${val}</span>
                    </div>
                `;
            });
        } else {
            html += `<div style="font-size: 0.9rem; color: #0f172a;">${escapeHtml(String(prevObj))}</div>`;
        }

        html += `
                </div>
            </div>
        `;
    } else {
        html += `
            <div style="padding: 24px; text-align: center; color: #64748b;">
                No additional record state was captured for this event.
            </div>
        `;
    }

    if (textSec) textSec.innerHTML = html;

    // Show modal
    const modal = document.getElementById("audit-details-modal");
    if (modal) modal.classList.remove("hidden");
};

// ----------------- SGTIN CSV Generator -----------------
async function generateSgtinCsv(e) {
    e.preventDefault();
    const gtin = document.getElementById("sgtin-gtin").value;
    const quantity = parseInt(document.getElementById("sgtin-qty").value, 10);
    const startSequence = parseInt(document.getElementById("sgtin-start-seq").value, 10);
    const submitButton = e.target.querySelector("button[type='submit']");
    const preview = document.getElementById("sgtin-preview");
    const message = document.getElementById("sgtin-message");

    preview.classList.add("hidden");

    if (!/^\d{14}$/.test(gtin)) {
        message.textContent = "GTIN must be exactly 14 digits.";
        message.className = "form-message error";
        return;
    }

    if (!quantity || quantity < 1 || quantity > 1000000) {
        message.textContent = "Quantity must be between 1 and 1000000.";
        message.className = "form-message error";
        return;
    }

    if (!startSequence || startSequence < 1) {
        message.textContent = "Start sequence must be 1 or higher.";
        message.className = "form-message error";
        return;
    }

    const length = parseInt(document.getElementById("sgtin-len").value, 10);
    const typeSelection = document.getElementById("sgtin-type").value;
    
    let alphabet = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
    let requireAlpha = true;
    let requireNumeric = true;

    if (typeSelection === "numeric") {
        alphabet = "23456789";
        requireAlpha = false;
        requireNumeric = true;
    } else if (typeSelection === "alpha") {
        alphabet = "ABCDEFGHJKMNPQRSTVWXYZ";
        requireAlpha = true;
        requireNumeric = false;
    }

    message.textContent = "Generating CSV...";
    message.className = "form-message";
    submitButton.disabled = true;

    try {
        const res = await fetch("/api/v1/sgtin/generate-csv", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                gtin,
                quantity,
                start_sequence: startSequence,
                length,
                alphabet,
                require_alpha: requireAlpha,
                require_numeric: requireNumeric
            })
        });

        if (!res.ok) {
            const data = await res.json();
            throw new Error(data.detail || "Failed to generate SGTIN CSV.");
        }

        const csvText = await res.text();
        const downloadName = `sgtin_${gtin}_${quantity}.csv`;
        
        showSgtinPreview(csvText, downloadName);
        message.textContent = "CSV Generation completed successfully!";
        message.className = "form-message success";
    } catch (err) {
        message.textContent = err.message;
        message.className = "form-message error";
    } finally {
        submitButton.disabled = false;
    }
}

function showSgtinPreview(csvText, downloadName) {
    const preview = document.getElementById("sgtin-preview");
    const tbody = document.getElementById("sgtin-preview-body");
    const downloadLink = document.getElementById("sgtin-download-link");

    if (!preview || !tbody || !downloadLink) return;

    tbody.innerHTML = "";

    // Parse CSV lines
    const lines = csvText.trim().split("\n");
    if (lines.length > 1) {
        // Skip header line (index 0), display data rows
        for (let i = 1; i < lines.length; i++) {
            const row = lines[i].split(",");
            if (row.length >= 4) {
                const tr = document.createElement("tr");
                tr.innerHTML = `
                    <td><strong>#${escapeHtml(row[0].trim())}</strong></td>
                    <td><code>${escapeHtml(row[1].trim())}</code></td>
                    <td><strong style="color: #0f5d7f; font-family: monospace;">${escapeHtml(row[2].trim())}</strong></td>
                    <td><code>${escapeHtml(row[3].trim())}</code></td>
                `;
                tbody.appendChild(tr);
            }
        }
    }

    // Prepare direct download link via Blob
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    downloadLink.href = url;
    downloadLink.setAttribute("download", downloadName || "sgtin_export.csv");

    preview.classList.remove("hidden");
}

// ----------------- Serial Validation & Lookup -----------------
let lastSearchedSerial = null;

async function performSerialLookup() {
    const inputVal = document.getElementById("search-serial").value.trim();
    const reportBox = document.getElementById("scan-report");
    const matrixBox = document.getElementById("matrix-box");
    
    if (!inputVal) return;

    reportBox.classList.add("hidden");
    if (matrixBox) matrixBox.classList.add("hidden");

    let serialToSearch = inputVal;
    let parsedGtin = "";
    let parsedLot = "";
    let parsedExpiry = "";

    // Check if it's a GS1 2D DataMatrix Simulation String
    // Expected format: (01)GTIN(21)SERIAL(10)LOT(17)EXPIRY
    if (inputVal.startsWith("(01)")) {
        const gtinMatch = inputVal.match(/\(01\)(\d{14})/);
        const serialMatch = inputVal.match(/\(21\)([A-Z0-9]+)/);
        const lotMatch = inputVal.match(/\(10\)([A-Z0-9-_]+)/);
        const expiryMatch = inputVal.match(/\(17\)(\d{6})/);

        if (gtinMatch && serialMatch) {
            parsedGtin = gtinMatch[1];
            serialToSearch = serialMatch[1];
            if (lotMatch) parsedLot = lotMatch[1];
            if (expiryMatch) parsedExpiry = expiryMatch[1];
        }
    }

    try {
        const res = await fetch(`/api/v1/serials/${encodeURIComponent(serialToSearch)}`);
        if (!res.ok) throw new Error("Serial number / Batch ID not found in database.");

        const serial = await res.json();
        lastSearchedSerial = serial;

        // Render Product & Packaging details
        const setElText = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val || "N/A";
        };

        setElText("rep-product-name", serial.product_name);
        setElText("rep-product", serial.product_id);
        setElText("rep-gtin", serial.gtin);
        setElText("rep-mfg", serial.manufacturer);
        setElText("rep-plant", serial.plant);
        setElText("rep-pkglevel", serial.packaging_level);
        setElText("rep-pkgsize", serial.packaging_size);

        const matchedGtin = registeredGtins.find(g => g.gtin === serial.gtin);
        const resolvedSerialType = serial.serial_no_type || (matchedGtin ? matchedGtin.serial_no_type : (serial.packaging_level === "Tertiary" ? "SSCC" : "SGTIN"));
        const resolvedPkgCategory = serial.packaging_category || (matchedGtin ? matchedGtin.packaging_category : (serial.packaging_level || "Primary"));
        setElText("rep-serial-type", `${resolvedSerialType} (${resolvedPkgCategory})`);

        // Render Batch details
        setElText("rep-batch-id", serial.batch_id);
        setElText("rep-lot", serial.batch_lot);
        setElText("rep-workorder", serial.work_order_no);
        setElText("rep-mfgdate", serial.mfg_date);
        setElText("rep-expiry", formatExpiryForDisplay(serial.expiry_date));
        setElText("rep-aggregated", serial.aggregated_batch ? "Yes" : "No");

        // Render Serial details
        setElText("rep-serial-num", serial.serial_number);
        setElText("rep-seq", `#${serial.sequence_number}`);
        
        // Full GS1 Element String
        const gtinVal = serial.gtin || "08901234567892";
        const gs1Full = `(01)${gtinVal}(21)${serial.serial_number}(17)${serial.expiry_date}(10)${serial.batch_lot}`;
        const gs1El = document.getElementById("rep-gs1-full");
        if (gs1El) gs1El.textContent = gs1Full;

        const badge = document.getElementById("rep-status-badge");
        if (badge) {
            badge.textContent = serial.status;
            badge.className = `badge status-badge badge-${serial.status.toLowerCase()}`;
        }

        // Render batch serials if present
        const batchSerialsPanel = document.getElementById("rep-batch-serials-panel");
        const batchSerialsBody = document.getElementById("rep-batch-serials-body");
        const batchSerialsCount = document.getElementById("rep-batch-serials-count");
        
        if (serial.batch_serials && serial.batch_serials.length > 0) {
            if (batchSerialsPanel) batchSerialsPanel.classList.remove("hidden");
            if (batchSerialsCount) batchSerialsCount.textContent = serial.batch_serials.length;
            if (batchSerialsBody) {
                batchSerialsBody.innerHTML = "";
                serial.batch_serials.forEach(bs => {
                    const tr = document.createElement("tr");
                    const isCurrent = bs.serial_number === serial.serial_number;
                    tr.style.backgroundColor = isCurrent ? "#eef6fa" : "transparent";
                    tr.innerHTML = `
                        <td><strong>#${bs.sequence_number}</strong></td>
                        <td><code style="color:#0f5d7f; font-weight:600;">${bs.serial_number}</code> ${isCurrent ? '<span class="badge badge-info" style="font-size:0.75rem; margin-left:4px;">Current Unit</span>' : ''}</td>
                        <td><span class="badge badge-${bs.status.toLowerCase()}">${bs.status}</span></td>
                        <td>
                            <button class="btn secondary-btn btn-sm" onclick="window.verifyDirectSerial('${bs.serial_number}')">Verify This Unit</button>
                        </td>
                    `;
                    batchSerialsBody.appendChild(tr);
                });
            }
        } else {
            if (batchSerialsPanel) batchSerialsPanel.classList.add("hidden");
        }

        // Render transition actions
        setupTransitionDropdownOptions(serial.status);

        // Render timeline
        renderTimeline(serial.history);
        reportBox.classList.remove("hidden");

        // Render simulated 2D DataMatrix barcode
        renderMatrixSimulation(
            serial.gtin || parsedGtin || "08901234567892",
            serial.serial_number,
            serial.batch_lot,
            serial.expiry_date
        );
    } catch (e) {
        alert(e.message);
    }
}

window.verifyDirectSerial = function(serialNum) {
    const input = document.getElementById("search-serial");
    if (input) {
        input.value = serialNum;
        switchView("view-verification");
        performSerialLookup();
    }
};

function setupTransitionDropdownOptions(status) {
    const dropdown = document.getElementById("target-state");
    dropdown.innerHTML = '<option value="" disabled selected>Choose transition</option>';
    
    const allowed = {
        "GENERATED": [
            { val: "ALLOCATED", label: "Allocate" },
            { val: "DECOMMISSIONED", label: "Decommission" }
        ],
        "ALLOCATED": [
            { val: "SHIPPED", label: "Ship" },
            { val: "DECOMMISSIONED", label: "Decommission" }
        ],
        "SHIPPED": [
            { val: "SOLD", label: "Mark sold" },
            { val: "DECOMMISSIONED", label: "Decommission" }
        ],
        "SOLD": [
            { val: "ACTIVATED", label: "Activate" },
            { val: "DECOMMISSIONED", label: "Decommission" }
        ],
        "ACTIVATED": [
            { val: "DECOMMISSIONED", label: "Decommission" }
        ],
        "DECOMMISSIONED": []
    };

    const options = allowed[status] || [];
    if (options.length === 0) {
        dropdown.disabled = true;
    } else {
        dropdown.disabled = false;
        options.forEach(opt => {
            const o = document.createElement("option");
            o.value = opt.val;
            o.textContent = opt.label;
            dropdown.appendChild(o);
        });
    }
}

async function performSerialTransition() {
    if (!lastSearchedSerial) return;
    const targetState = document.getElementById("target-state").value;
    if (!targetState) {
        alert("Please choose a transition state.");
        return;
    }

    try {
        const res = await fetch(`/api/v1/serials/${lastSearchedSerial.serial_number}/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                status: targetState,
                updated_by: "portal-operator",
                notes: `Manual verification state change to ${targetState}`
            })
        });

        const data = await res.json();
        if (res.ok) {
            alert(`Serial status successfully transitioned to ${targetState}`);
            performSerialLookup(); // refresh lookup report
            loadAuditLogs();
        } else {
            alert(`Error: ${data.detail || "Failed to transition status."}`);
        }
    } catch (e) {
        alert("Error: connection failed.");
    }
}

function renderTimeline(history) {
    const list = document.getElementById("lifecycle-timeline");
    list.innerHTML = "";
    history.forEach(item => {
        const li = document.createElement("li");
        const dateStr = new Date(item.timestamp).toLocaleString();
        li.innerHTML = `
            <div class="timeline-meta"><strong>${item.status}</strong> <small class="text-muted">${dateStr}</small></div>
            <div class="timeline-notes">${item.notes || ""} <small class="text-muted">by ${item.updated_by}</small></div>
        `;
        list.appendChild(li);
    });
}

function renderMatrixSimulation(gtin, serial, lot, expiry) {
    const canvas = document.getElementById("matrix-canvas");
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Draw outer box
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    // Draw simulated 2D DataMatrix grids (checkerboard block)
    ctx.fillStyle = "#ffffff";
    const size = 6;
    for (let x = 12; x < canvas.width - 12; x += size) {
        for (let y = 12; y < canvas.height - 12; y += size) {
            if ((Math.floor(x/size) + Math.floor(y/size)) % 2 === 0) {
                // mock noise block
                if (Math.random() > 0.3) {
                    ctx.fillRect(x, y, size - 1, size - 1);
                }
            }
        }
    }

    document.getElementById("bar-gtin").textContent = gtin;
    document.getElementById("bar-serial").textContent = serial;
    document.getElementById("bar-lot").textContent = lot;
    document.getElementById("bar-expiry").textContent = formatExpiryForDisplay(expiry);
    document.getElementById("matrix-box").classList.remove("hidden");
}

// ----------------- Helpers -----------------
function generateUUID() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {
        const r = (Math.random() * 16) | 0;
        const v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

function formatPharmaDateForDisplay(val) {
    if (!val) return "N/A";
    const clean = String(val).trim();
    if (/^\d{6}$/.test(clean)) {
        return `20${clean.slice(0, 2)}-${clean.slice(2, 4)}-${clean.slice(4, 6)}`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        return clean;
    }
    const dmySlash = clean.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmySlash) {
        return `${dmySlash[3]}-${dmySlash[2]}-${dmySlash[1]}`;
    }
    const ymdSlash = clean.match(/^(\d{4})\/(\d{2})\/(\d{2})$/);
    if (ymdSlash) {
        return `${ymdSlash[1]}-${ymdSlash[2]}-${ymdSlash[3]}`;
    }
    const dmyDash = clean.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (dmyDash) {
        return `${dmyDash[3]}-${dmyDash[2]}-${dmyDash[1]}`;
    }
    return clean;
}

function formatExpiryForDisplay(val) {
    return formatPharmaDateForDisplay(val);
}

function generateNewBatchIdempotencyKey() {
    const field = document.getElementById("batch-idempotency");
    if (field) field.value = generateUUID();
}

async function checkSystemHealth() {
    const dot = document.getElementById("db-status-dot");
    const text = document.getElementById("db-status-text");
    if (!dot || !text) return;

    try {
        const response = await fetch("/api/v1/health");
        if (!response.ok) throw new Error();
        dot.className = "status-indicator online";
        text.textContent = "System connected";
    } catch (e) {
        dot.className = "status-indicator offline";
        text.textContent = "Database offline";
    }
}

function escapeHtml(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function unescapeHtml(str) {
    if (!str) return "";
    return String(str)
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, "'");
}

// ============================================================
// Phase 2, 3, 4 Batch Execution Lifecycle Functions
// ============================================================

window.loadBatch = async function(batchId) {
    if (!confirm(`Dispatch batch '${batchId}' to Level 2 packaging line controller?`)) return;
    try {
        const res = await fetch(`/api/v1/batches/${batchId}/load`, {
            method: "POST"
        });
        const data = await res.json();
        if (res.ok) {
            alert(`Batch '${batchId}' successfully loaded to ${data.destination}.\nRecords Transmitted: ${data.total_records_transmitted}`);
            loadBatches();
            loadAuditLogs();
        } else {
            alert(`Load Batch Error: ${data.detail || "Failed to load batch."}`);
        }
    } catch (e) {
        alert("Error: connection failed while loading batch.");
    }
};

window.startBatch = async function(batchId) {
    if (!confirm(`Trigger START signal for batch '${batchId}' on Level 2 packaging line?`)) return;
    try {
        const res = await fetch(`/api/v1/batches/${batchId}/start`, {
            method: "POST"
        });
        const data = await res.json();
        if (res.ok) {
            alert(`Batch '${batchId}' started. Level 3 is now in execution monitoring state.`);
            loadBatches();
            loadAuditLogs();
        } else {
            alert(`Start Batch Error: ${data.detail || "Failed to start batch."}`);
        }
    } catch (e) {
        alert("Error: connection failed while starting batch.");
    }
};

window.openReconcileModal = function(batchId, totalCount) {
    const modal = document.getElementById("batch-reconcile-modal");
    if (!modal) return;
    
    document.getElementById("reconcile-batch-id").value = batchId;
    document.getElementById("reconcile-modal-subtitle").textContent = `Submit physical inspection counts for Batch: ${batchId}`;
    document.getElementById("reconcile-total-serials").textContent = totalCount;
    
    document.getElementById("reconcile-good-count").value = totalCount;
    document.getElementById("reconcile-rejected-count").value = 0;
    document.getElementById("reconcile-unused-count").value = 0;
    
    const msg = document.getElementById("reconcile-validation-msg");
    if (msg) {
        msg.textContent = "";
        msg.className = "form-message";
    }
    
    modal.classList.remove("hidden");
};

window.closeReconcileModal = function() {
    const modal = document.getElementById("batch-reconcile-modal");
    if (modal) modal.classList.add("hidden");
};

window.submitReconciliation = async function() {
    const batchId = document.getElementById("reconcile-batch-id").value;
    const totalCount = parseInt(document.getElementById("reconcile-total-serials").textContent || 0, 10);
    const good = parseInt(document.getElementById("reconcile-good-count").value || 0, 10);
    const rejected = parseInt(document.getElementById("reconcile-rejected-count").value || 0, 10);
    const unused = parseInt(document.getElementById("reconcile-unused-count").value || 0, 10);
    const msg = document.getElementById("reconcile-validation-msg");

    if (good < 0 || rejected < 0 || unused < 0) {
        msg.textContent = "Counts cannot be negative.";
        msg.className = "form-message error";
        return;
    }

    if ((good + rejected + unused) > totalCount) {
        msg.textContent = `Total reconciled items (${good + rejected + unused}) cannot exceed batch total (${totalCount}).`;
        msg.className = "form-message error";
        return;
    }

    msg.textContent = "Submitting reconciliation...";
    msg.className = "form-message";

    try {
        const res = await fetch(`/api/v1/batches/${batchId}/reconcile`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                good_count: good,
                rejected_count: rejected,
                unused_count: unused,
                operator_id: "operator-01"
            })
        });

        const data = await res.json();
        if (res.ok) {
            alert(`Reconciliation complete for '${batchId}'.\nGood Units (COMMITTED): ${data.good_count}\nRejected Units: ${data.rejected_count}\nUnused Returned: ${data.unused_count}`);
            window.closeReconcileModal();
            loadBatches();
            loadAuditLogs();
        } else {
            msg.textContent = `Error: ${data.detail || "Failed to reconcile batch."}`;
            msg.className = "form-message error";
        }
    } catch (e) {
        msg.textContent = "Error: connection failed.";
        msg.className = "form-message error";
    }
};

window.closeBatch = async function(batchId) {
    if (!confirm(`Are you sure you want to CLOSE and LOCK batch '${batchId}'?\nThis will finalize production metrics and prepare compliance XML.`)) return;
    try {
        const res = await fetch(`/api/v1/batches/${batchId}/close`, {
            method: "POST"
        });
        const data = await res.json();
        if (res.ok) {
            alert(`Batch '${batchId}' CLOSED and LOCKED.\nFinal Yield: ${data.yield_percentage}%\nStatus: CLOSED`);
            loadBatches();
            loadAuditLogs();
        } else {
            alert(`Close Batch Error: ${data.detail || "Failed to close batch."}`);
        }
    } catch (e) {
        alert("Error: connection failed while closing batch.");
    }
};

window.downloadXmlReport = function(batchId) {
    window.open(`/api/v1/batches/${batchId}/xml-report`, "_blank");
};

window.showBatchSummary = async function(batchId) {
    try {
        const res = await fetch(`/api/v1/batches/${batchId}/summary`);
        if (!res.ok) {
            const err = await res.json();
            alert(`Failed to load summary: ${err.detail || "Not found"}`);
            return;
        }
        const b = await res.json();
        
        const modal = document.getElementById("batch-summary-modal");
        const grid = document.getElementById("summary-metrics-grid");
        const lockBadge = document.getElementById("summary-lock-badge");
        const exportBtn = document.getElementById("btn-summary-export-xml");

        if (lockBadge) {
            lockBadge.textContent = b.is_locked ? "LOCKED & CLOSED" : b.status;
            lockBadge.className = `badge ${b.is_locked ? "badge-dark" : "badge-info"}`;
        }

        if (exportBtn) {
            exportBtn.onclick = () => window.downloadXmlReport(b.batch_id);
        }

        if (grid) {
            grid.innerHTML = `
                <div class="detail-row"><span>Batch ID</span> <strong>${b.batch_id}</strong></div>
                <div class="detail-row"><span>Product Code</span> <strong>${b.product_id}</strong></div>
                <div class="detail-row"><span>Lot Number</span> <strong>${b.batch_lot}</strong></div>
                <div class="detail-row"><span>Work Order</span> <strong>${b.work_order_no || 'N/A'}</strong></div>
                <div class="detail-row"><span>Packaging Line</span> <strong>${b.line_id || 'Line 01'}</strong></div>
                <div class="detail-row"><span>Transfer Protocol</span> <strong>${b.io_channel || 'DIRECT_API'}</strong></div>
                <div class="detail-row"><span>Requested Qty</span> <strong>${b.requested_quantity}</strong></div>
                <div class="detail-row"><span>Generated Qty</span> <strong>${b.generated_quantity}</strong></div>
                <div class="detail-row"><span>Primary / Sec / Ter Ratios</span> <strong>1 : ${b.secondary_ratio || 10} : ${b.tertiary_ratio || 10}</strong></div>
                <div class="detail-row"><span>Tier Breakdown</span> <strong>Pri: ${b.primary_quantity || 0} | Sec: ${b.secondary_quantity || 0} | Ter: ${b.tertiary_quantity || 0}</strong></div>
                <div class="detail-row" style="background:#e6f4ea;"><span>Reconciled Good</span> <strong style="color:#137333;">${b.reconciled_good_count !== null ? b.reconciled_good_count : 'N/A'}</strong></div>
                <div class="detail-row" style="background:#fce8e6;"><span>Reconciled Rejected</span> <strong style="color:#c5221f;">${b.reconciled_rejected_count !== null ? b.reconciled_rejected_count : 'N/A'}</strong></div>
                <div class="detail-row"><span>Unused Pool Units</span> <strong>${b.reconciled_unused_count !== null ? b.reconciled_unused_count : 'N/A'}</strong></div>
                <div class="detail-row" style="background:#e0f2fe;"><span>Yield Percentage</span> <strong style="color:#0369a1; font-size:1.1rem;">${b.yield_percentage !== null ? b.yield_percentage + '%' : 'Pending'}</strong></div>
            `;
        }

        if (modal) modal.classList.remove("hidden");
    } catch (e) {
        alert("Error loading batch summary.");
    }
};

window.closeSummaryModal = function() {
    const modal = document.getElementById("batch-summary-modal");
    if (modal) modal.classList.add("hidden");
};

// ============================================================
// Packaging Line Equipment & I/O Communication Route Handlers
// ============================================================

function resetLineForm() {
    const idInput = document.getElementById("line-id-input");
    const nameInput = document.getElementById("line-name-input");
    const plantInput = document.getElementById("line-plant-input");
    const descInput = document.getElementById("line-desc-input");
    const l2NameInput = document.getElementById("line-l2name-input");
    const protoSelect = document.getElementById("line-protocol-select");
    const apiInput = document.getElementById("line-api-endpoint");
    const msg = document.getElementById("line-form-msg");

    if (idInput) { idInput.value = ""; idInput.readOnly = false; }
    if (nameInput) nameInput.value = "";
    if (plantInput) plantInput.value = "TESTPLANT";
    if (descInput) descInput.value = "";
    if (l2NameInput) l2NameInput.value = "";
    if (protoSelect) protoSelect.value = "DIRECT_API";
    if (apiInput) apiInput.value = "";
    if (msg) { msg.textContent = ""; msg.className = "form-message"; }

    const activeRadios = document.getElementsByName("line-active");
    activeRadios.forEach(r => {
        if (r.value === "true") {
            r.checked = true;
            r.dispatchEvent(new Event("change"));
        } else {
            r.checked = false;
        }
    });
}

async function handleLineSaveSubmit(e) {
    e.preventDefault();
    const lineId = (document.getElementById("line-id-input")?.value || "").trim().toUpperCase();
    const lineName = (document.getElementById("line-name-input")?.value || "").trim();
    const plant = document.getElementById("line-plant-input")?.value || "TESTPLANT";
    const description = (document.getElementById("line-desc-input")?.value || "").trim();
    const l2SystemName = (document.getElementById("line-l2name-input")?.value || "").trim();
    const protocol = document.getElementById("line-protocol-select")?.value || "DIRECT_API";
    const apiEndpoint = (document.getElementById("line-api-endpoint")?.value || "").trim();
    const activeRadio = document.querySelector('input[name="line-active"]:checked');
    const isActive = activeRadio ? activeRadio.value === "true" : true;
    const msg = document.getElementById("line-form-msg");

    if (!lineId) return alert("Please enter Packaging Line ID (e.g. LINE-04).");
    if (!lineName) return alert("Please enter Packaging Line Name.");
    if (!plant) return alert("Please select Plant.");

    const payload = {
        line_id: lineId,
        name: lineName,
        plant: plant,
        description: description || null,
        l2_system_name: l2SystemName || null,
        io_protocol: protocol,
        api_endpoint: apiEndpoint || null,
        is_active: isActive
    };

    if (msg) {
        msg.textContent = "Saving packaging line...";
        msg.className = "form-message";
    }

    try {
        const res = await fetch("/api/v1/lines", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
            if (msg) {
                msg.textContent = `Packaging Line ${data.line_id} registered successfully!`;
                msg.className = "form-message success";
            }
            await loadLines();
            loadAuditLogs();
            setTimeout(() => {
                switchView("view-line-list");
                resetLineForm();
            }, 1000);
        } else {
            if (msg) {
                msg.textContent = `Error: ${data.detail || "Failed to register line."}`;
                msg.className = "form-message error";
            }
        }
    } catch (err) {
        if (msg) {
            msg.textContent = `Error: ${err.message || "Connection failed."}`;
            msg.className = "form-message error";
        }
    }
}

// Sub-tab switcher in Line Management View
window.switchLineTab = function(tabName) {
    const tabs = ["overview", "dispatch", "responses", "recon", "logs"];
    tabs.forEach(t => {
        const el = document.getElementById(`line-tab-${t}`);
        const btn = document.getElementById(`tab-btn-line-${t}`);
        if (el) {
            if (t === tabName) {
                el.classList.remove("hidden");
                el.style.display = "block";
            } else {
                el.classList.add("hidden");
                el.style.display = "none";
            }
        }
        if (btn) {
            if (t === tabName) {
                btn.classList.add("active");
            } else {
                btn.classList.remove("active");
            }
        }
    });

    try {
        if (tabName === "overview") {
            renderLineList(registeredLines);
        } else if (tabName === "dispatch") {
            populateDispatchDropdowns();
            loadDispatches();
        } else if (tabName === "responses") {
            populateUploadDropdowns();
            loadL2Responses();
        } else if (tabName === "recon") {
            populateReconFilterDropdowns();
            loadReconciliations();
        } else if (tabName === "logs") {
            loadTransferLogs();
        }
    } catch (err) {
        console.error("Error executing tab actions:", err);
    }
};

function renderLineList(lines) {
    const tbody = document.getElementById("lines-list-body");
    if (!tbody) return;
    tbody.innerHTML = "";

    // Update KPI counters
    const totalLinesEl = document.getElementById("stat-total-lines");
    const connectedLinesEl = document.getElementById("stat-connected-lines");
    if (totalLinesEl) totalLinesEl.textContent = (lines || []).length;
    let connectedCount = 0;

    if (!lines || lines.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted">No packaging lines registered.</td></tr>`;
        return;
    }

    lines.forEach(l => {
        const tr = document.createElement("tr");
        const proto = l.io_protocol || l.protocol || "DIRECT_API";
        const lineName = l.name || l.line_name || l.line_id;
        const connStatus = l.connection_status || "UNKNOWN";
        const l2Name = l.l2_system_name || "L2 PLC / Gateway";

        if (connStatus === "ONLINE") connectedCount++;

        let protoBadge = "badge-info";
        if (proto === "NETWORK_SHARED_FOLDER" || proto === "SHARED_FOLDER") protoBadge = "badge-warning";
        else if (proto === "SFTP") protoBadge = "badge-primary";
        else if (proto === "MANUAL_FILE_EXCHANGE") protoBadge = "badge-secondary";

        let connBadge = "badge-secondary";
        if (connStatus === "ONLINE") connBadge = "badge-success";
        else if (connStatus === "OFFLINE" || connStatus === "ERROR") connBadge = "badge-danger";

        const lastComm = l.last_comm_time ? new Date(l.last_comm_time).toLocaleString() : "Never";
        const lastTransfer = l.last_transfer_time ? new Date(l.last_transfer_time).toLocaleString() : "None";

        tr.innerHTML = `
            <td><strong>${escapeHtml(l.line_id)}</strong></td>
            <td>${escapeHtml(lineName)}</td>
            <td>${escapeHtml(l.plant)}</td>
            <td><span class="badge ${protoBadge}">${escapeHtml(proto)}</span></td>
            <td><span style="font-size:0.82rem; color:#475569;">${escapeHtml(l2Name)}</span></td>
            <td><span class="badge ${connBadge}" id="conn-badge-${l.line_id}">${escapeHtml(connStatus)}</span></td>
            <td><span class="badge ${l.is_active ? 'badge-success' : 'badge-secondary'}">${l.is_active ? 'ACTIVE' : 'INACTIVE'}</span></td>
            <td style="font-size:0.78rem; color:#64748b;">${lastComm}</td>
            <td style="font-size:0.78rem; color:#64748b;">${lastTransfer}</td>
            <td style="white-space: nowrap;">
                <button class="btn secondary-btn btn-sm" onclick="window.configureLineIo('${l.line_id}')">Configure</button>
                <button class="btn primary-btn btn-sm" onclick="window.testLineConnectivity('${l.line_id}')" style="margin-left: 4px;">Test</button>
                ${(proto === "SHARED_FOLDER" || proto === "NETWORK_SHARED_FOLDER" || proto === "SFTP") ? 
                    `<button class="btn secondary-btn btn-sm" onclick="window.pollLineSharedFolder('${l.line_id}')" style="margin-left: 4px;" title="Scan inbound folder">Poll</button>` : ''}
            </td>
        `;
        tbody.appendChild(tr);
    });

    if (connectedLinesEl) connectedLinesEl.textContent = connectedCount;
}

function populateIoLineDropdown() {
    const sel = document.getElementById("io-select-line");
    if (!sel) return;
    const currentVal = sel.value;
    sel.innerHTML = `<option value="" disabled selected>-- Select Packaging Line to Configure --</option>`;
    registeredLines.forEach(l => {
        const opt = document.createElement("option");
        opt.value = l.line_id;
        const lineName = l.name || l.line_name || l.line_id;
        opt.textContent = `${lineName} (${l.line_id}) - ${l.plant}`;
        sel.appendChild(opt);
    });
    if (currentVal) sel.value = currentVal;
}

window.configureLineIo = function(lineId) {
    switchView("view-line-io");
    populateIoForm(lineId);
};

function populateIoForm(preselectedLineId) {
    populateIoLineDropdown();
    const sel = document.getElementById("io-select-line");
    const targetLineId = preselectedLineId || (sel ? sel.value : null);
    if (!targetLineId) return;

    if (sel) sel.value = targetLineId;
    const line = registeredLines.find(l => l.line_id === targetLineId);
    if (!line) return;

    let proto = line.io_protocol || line.protocol || "DIRECT_API";
    if (proto === "SHARED_FOLDER") proto = "NETWORK_SHARED_FOLDER";
    const protoSel = document.getElementById("io-select-protocol");
    if (protoSel) protoSel.value = proto;

    toggleIoPanels(proto);

    // Populate Direct API settings
    const dirBase = document.getElementById("io-direct-baseurl");
    const dirEndpoint = document.getElementById("io-direct-endpoint");
    const dirMethod = document.getElementById("io-direct-method");
    const dirAuth = document.getElementById("io-direct-auth-type");
    const dirUser = document.getElementById("io-direct-username");
    const dirToken = document.getElementById("io-direct-token");
    const dirConnTimeout = document.getElementById("io-direct-conntimeout");
    const dirReqTimeout = document.getElementById("io-direct-reqtimeout");
    const dirRetries = document.getElementById("io-direct-retries");

    if (dirBase) dirBase.value = line.api_base_url || "";
    if (dirEndpoint) dirEndpoint.value = line.api_endpoint || `/api/v1/l2/mock-controller/${line.line_id.toLowerCase()}`;
    if (dirMethod) dirMethod.value = line.api_method || "POST";
    if (dirAuth) dirAuth.value = line.api_auth_type || "NONE";
    if (dirUser) dirUser.value = line.api_username || "";
    if (dirToken) dirToken.value = line.api_token || "";
    if (dirConnTimeout) dirConnTimeout.value = line.connection_timeout || 10;
    if (dirReqTimeout) dirReqTimeout.value = line.request_timeout || 30;
    if (dirRetries) dirRetries.value = line.retry_count !== undefined ? line.retry_count : 3;

    // Populate Network Shared Folder settings
    const sharedBase = document.getElementById("io-shared-basepath");
    const sharedOut = document.getElementById("io-shared-path");
    const sharedIn = document.getElementById("io-shared-inbound");
    const sharedProc = document.getElementById("io-shared-proc");
    const sharedErr = document.getElementById("io-shared-err");
    const sharedPoll = document.getElementById("io-shared-poll");

    if (sharedBase) sharedBase.value = line.shared_folder_path || `l2_io/shared_folder/${line.line_id.toLowerCase()}`;
    if (sharedOut) sharedOut.value = line.shared_folder_path ? `${line.shared_folder_path}/outbound` : `l2_io/shared_folder/${line.line_id.toLowerCase()}/outbound`;
    if (sharedIn) sharedIn.value = line.inbound_folder_path || `l2_io/shared_folder/${line.line_id.toLowerCase()}/inbound`;
    if (sharedProc) sharedProc.value = line.processed_folder_path || `l2_io/shared_folder/${line.line_id.toLowerCase()}/processed`;
    if (sharedErr) sharedErr.value = line.error_folder_path || `l2_io/shared_folder/${line.line_id.toLowerCase()}/error`;
    if (sharedPoll) sharedPoll.value = line.polling_interval || 60;

    // Populate SFTP settings
    const sftpHost = document.getElementById("io-sftp-host");
    const sftpPort = document.getElementById("io-sftp-port");
    const sftpUser = document.getElementById("io-sftp-user");
    const sftpAuthMethod = document.getElementById("io-sftp-auth-method");
    const sftpPass = document.getElementById("io-sftp-pass");
    const sftpKey = document.getElementById("io-sftp-key");
    const sftpDrop = document.getElementById("io-sftp-drop");
    const sftpIn = document.getElementById("io-sftp-inbound");
    const sftpProc = document.getElementById("io-sftp-proc");
    const sftpErr = document.getElementById("io-sftp-err");
    const sftpPoll = document.getElementById("io-sftp-poll");

    if (sftpHost) sftpHost.value = line.sftp_host || "sftp.pharma.local";
    if (sftpPort) sftpPort.value = line.sftp_port || 22;
    if (sftpUser) sftpUser.value = line.sftp_user || `${line.line_id.toLowerCase()}_op`;
    if (sftpAuthMethod) sftpAuthMethod.value = line.sftp_auth_method || "PASSWORD";
    if (sftpPass) sftpPass.value = line.sftp_password || "";
    if (sftpKey) sftpKey.value = line.sftp_key || "";
    if (sftpDrop) sftpDrop.value = line.sftp_drop_folder || `/var/drop/${line.line_id.toLowerCase()}/outbound`;
    if (sftpIn) sftpIn.value = line.sftp_inbound_folder || `/var/drop/${line.line_id.toLowerCase()}/inbound`;
    if (sftpProc) sftpProc.value = line.sftp_processed_folder || `/var/drop/${line.line_id.toLowerCase()}/processed`;
    if (sftpErr) sftpErr.value = line.sftp_error_folder || `/var/drop/${line.line_id.toLowerCase()}/error`;
    if (sftpPoll) sftpPoll.value = line.polling_interval || 60;

    const msg = document.getElementById("io-form-msg");
    if (msg) { msg.textContent = ""; msg.className = "form-message"; }
}

window.toggleIoPanels = function(protocol) {
    const pDirect = document.getElementById("io-panel-direct");
    const pShared = document.getElementById("io-panel-shared");
    const pSftp = document.getElementById("io-panel-sftp");
    const pManual = document.getElementById("io-panel-manual");

    if (pDirect) pDirect.classList.add("hidden");
    if (pShared) pShared.classList.add("hidden");
    if (pSftp) pSftp.classList.add("hidden");
    if (pManual) pManual.classList.add("hidden");

    if (protocol === "NETWORK_SHARED_FOLDER" || protocol === "SHARED_FOLDER") {
        if (pShared) pShared.classList.remove("hidden");
    } else if (protocol === "SFTP") {
        if (pSftp) pSftp.classList.remove("hidden");
    } else if (protocol === "MANUAL_FILE_EXCHANGE") {
        if (pManual) pManual.classList.remove("hidden");
    } else {
        if (pDirect) pDirect.classList.remove("hidden");
    }
};

async function handleLineIoSaveSubmit(e) {
    e.preventDefault();
    const lineId = document.getElementById("io-select-line")?.value;
    if (!lineId) return alert("Please select a Packaging Line.");

    const protocol = document.getElementById("io-select-protocol")?.value || "DIRECT_API";
    const msg = document.getElementById("io-form-msg");

    const payload = {
        io_protocol: protocol,
        config_status: "CONFIGURED"
    };

    if (protocol === "DIRECT_API") {
        payload.api_base_url = document.getElementById("io-direct-baseurl")?.value.trim() || null;
        payload.api_endpoint = document.getElementById("io-direct-endpoint")?.value.trim() || null;
        payload.api_method = document.getElementById("io-direct-method")?.value || "POST";
        payload.api_auth_type = document.getElementById("io-direct-auth-type")?.value || "NONE";
        payload.api_username = document.getElementById("io-direct-username")?.value.trim() || null;
        payload.api_token = document.getElementById("io-direct-token")?.value.trim() || null;
        payload.connection_timeout = parseInt(document.getElementById("io-direct-conntimeout")?.value || "10", 10);
        payload.request_timeout = parseInt(document.getElementById("io-direct-reqtimeout")?.value || "30", 10);
        payload.retry_count = parseInt(document.getElementById("io-direct-retries")?.value || "3", 10);
    } else if (protocol === "NETWORK_SHARED_FOLDER" || protocol === "SHARED_FOLDER") {
        payload.shared_folder_path = document.getElementById("io-shared-path")?.value.trim() || null;
        payload.inbound_folder_path = document.getElementById("io-shared-inbound")?.value.trim() || null;
        payload.processed_folder_path = document.getElementById("io-shared-proc")?.value.trim() || null;
        payload.error_folder_path = document.getElementById("io-shared-err")?.value.trim() || null;
        payload.polling_interval = parseInt(document.getElementById("io-shared-poll")?.value || "60", 10);
    } else if (protocol === "SFTP") {
        payload.sftp_host = document.getElementById("io-sftp-host")?.value.trim() || null;
        payload.sftp_port = parseInt(document.getElementById("io-sftp-port")?.value || "22", 10);
        payload.sftp_user = document.getElementById("io-sftp-user")?.value.trim() || null;
        payload.sftp_auth_method = document.getElementById("io-sftp-auth-method")?.value || "PASSWORD";
        payload.sftp_password = document.getElementById("io-sftp-pass")?.value || null;
        payload.sftp_key = document.getElementById("io-sftp-key")?.value || null;
        payload.sftp_drop_folder = document.getElementById("io-sftp-drop")?.value.trim() || null;
        payload.sftp_inbound_folder = document.getElementById("io-sftp-inbound")?.value.trim() || null;
        payload.sftp_processed_folder = document.getElementById("io-sftp-proc")?.value.trim() || null;
        payload.sftp_error_folder = document.getElementById("io-sftp-err")?.value.trim() || null;
        payload.polling_interval = parseInt(document.getElementById("io-sftp-poll")?.value || "60", 10);
    }

    if (msg) {
        msg.textContent = "Saving communication routes...";
        msg.className = "form-message";
    }

    try {
        const res = await fetch(`/api/v1/lines/${encodeURIComponent(lineId)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
            if (msg) {
                msg.textContent = `I/O communication routes for Line ${lineId} saved successfully!`;
                msg.className = "form-message success";
            }
            await loadLines();
            loadAuditLogs();
        } else {
            if (msg) {
                msg.textContent = `Error: ${data.detail || "Failed to update line route."}`;
                msg.className = "form-message error";
            }
        }
    } catch (err) {
        if (msg) {
            msg.textContent = `Error: ${err.message || "Connection failed."}`;
            msg.className = "form-message error";
        }
    }
}

window.testLineConnectivity = async function(lineId) {
    if (!lineId) {
        const sel = document.getElementById("io-select-line");
        lineId = sel ? sel.value : null;
    }
    if (!lineId) return alert("Please select a Packaging Line to test connection.");

    const msg = document.getElementById("io-form-msg");
    if (msg) {
        msg.textContent = `Testing communication pathway for Line ${lineId}...`;
        msg.className = "form-message";
    }

    try {
        const res = await fetch(`/api/v1/lines/${encodeURIComponent(lineId)}/test-connection`, {
            method: "POST"
        });
        const data = await res.json();
        const badge = document.getElementById(`conn-badge-${lineId}`);
        if (badge) {
            badge.textContent = data.connection_status || "ONLINE";
            badge.className = `badge ${data.connection_status === 'ONLINE' ? 'badge-success' : 'badge-danger'}`;
        }

        if (data.status === "success") {
            alert(`[CONNECTION SUCCESS]\nLine: ${data.line_id}\nProtocol: ${data.protocol}\nStatus: ${data.connection_status}\nMessage: ${data.message}`);
            if (msg) {
                msg.textContent = `Route Verified: ${data.message}`;
                msg.className = "form-message success";
            }
            loadLines();
        } else {
            alert(`[CONNECTION TEST FAILED]\nLine: ${data.line_id}\nStatus: ${data.connection_status}\nMessage: ${data.message}`);
            if (msg) {
                msg.textContent = `Test Failed: ${data.message}`;
                msg.className = "form-message error";
            }
        }
    } catch (err) {
        alert("Connection test error: server unreachable.");
    }
};

window.pollLineSharedFolder = async function(lineId) {
    if (!lineId) return;
    try {
        const res = await fetch(`/api/v1/lines/${encodeURIComponent(lineId)}/poll-shared-folder`, {
            method: "POST"
        });
        const data = await res.json();
        alert(`[POLL RESULT]\nScanned files: ${data.scanned_count || 0}\nProcessed: ${data.processed_count || 0}\nErrors: ${data.error_count || 0}`);
        loadLines();
        loadL2Responses();
        loadReconciliations();
    } catch (err) {
        alert("Error polling folder: " + err.message);
    }
};

// ============================================================
// Serial Dispatch Management Functions
// ============================================================
function populateDispatchDropdowns() {
    const lineSel = document.getElementById("dispatch-select-line");
    const batchSel = document.getElementById("dispatch-select-batch");
    if (lineSel) {
        lineSel.innerHTML = `<option value="" disabled selected>-- Select Line --</option>`;
        (registeredLines || []).forEach(l => {
            const opt = document.createElement("option");
            opt.value = l.line_id;
            const lineName = l.name || l.line_name || l.line_id;
            const proto = l.io_protocol || l.protocol || "DIRECT_API";
            opt.textContent = `${lineName} (${l.line_id}) - ${proto}`;
            lineSel.appendChild(opt);
        });
    }
    if (batchSel) {
        batchSel.innerHTML = `<option value="" disabled selected>-- Select Batch --</option>`;
        (registeredBatches || []).forEach(b => {
            if (b.status !== "LOCKED" && b.status !== "CLOSED") {
                const opt = document.createElement("option");
                opt.value = b.batch_id;
                opt.textContent = `${b.batch_id} (${b.lot_number || b.batch_id}) - Qty: ${b.quantity || 0}`;
                batchSel.appendChild(opt);
            }
        });
    }
}

window.handleSerialDispatchSubmit = async function(e) {
    e.preventDefault();
    const lineId = document.getElementById("dispatch-select-line")?.value;
    const batchId = document.getElementById("dispatch-select-batch")?.value;
    const quantity = parseInt(document.getElementById("dispatch-quantity")?.value || "100", 10);
    const formatType = document.getElementById("dispatch-format")?.value || "CSV";
    const msg = document.getElementById("dispatch-form-msg");

    if (!lineId) return alert("Please select a target Packaging Line.");
    if (!batchId) return alert("Please select a production Batch.");

    if (msg) {
        msg.textContent = "Preparing serial numbers and executing dispatch...";
        msg.className = "form-message";
    }

    try {
        const res = await fetch("/api/v1/lines/dispatch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                line_id: lineId,
                batch_id: batchId,
                quantity: quantity,
                format_type: formatType
            })
        });
        const data = await res.json();
        if (res.ok) {
            if (msg) {
                msg.textContent = `Dispatch successful! ${data.message} (File: ${data.file_name})`;
                msg.className = "form-message success";
            }
            loadDispatches();
            loadLines();
        } else {
            if (msg) {
                msg.textContent = `Dispatch error: ${data.detail || "Failed to dispatch serials."}`;
                msg.className = "form-message error";
            }
        }
    } catch (err) {
        if (msg) {
            msg.textContent = `Dispatch failed: ${err.message}`;
            msg.className = "form-message error";
        }
    }
};

window.loadDispatches = async function() {
    const tbody = document.getElementById("dispatches-table-body");
    if (!tbody) return;

    try {
        const res = await fetch("/api/v1/lines/dispatches");
        const dispatches = await res.json();
        tbody.innerHTML = "";

        if (!res.ok || !Array.isArray(dispatches) || dispatches.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted">No serial dispatches recorded yet.</td></tr>`;
            return;
        }

        dispatches.forEach(d => {
            const tr = document.createElement("tr");
            const ts = d.dispatched_at || d.created_at;
            const timeStr = ts ? new Date(ts).toLocaleString() : "N/A";
            tr.innerHTML = `
                <td><code>${escapeHtml(d.dispatch_id)}</code></td>
                <td><strong>${escapeHtml(d.line_id)}</strong></td>
                <td>${escapeHtml(d.batch_id)}</td>
                <td><strong>${d.quantity}</strong> units</td>
                <td><code style="font-size:0.8rem;">${escapeHtml(d.file_name || 'N/A')}</code></td>
                <td><span class="badge ${d.status === 'SENT' || d.status === 'READY_FOR_DOWNLOAD' ? 'badge-success' : 'badge-warning'}">${escapeHtml(d.status)}</span></td>
                <td style="font-size:0.8rem; color:#64748b;">${timeStr}</td>
                <td>
                    <button type="button" class="btn primary-btn btn-sm" onclick="window.downloadAuthenticatedFile('/api/v1/lines/dispatch/${encodeURIComponent(d.dispatch_id)}/download', '${escapeHtml(d.file_name || 'dispatch.csv')}')">Download File</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger">Failed to load dispatch history.</td></tr>`;
    }
};

// ============================================================
// L2 Response Ingestion Functions
// ============================================================
function populateUploadDropdowns() {
    const lineSel = document.getElementById("upload-select-line");
    const batchSel = document.getElementById("upload-select-batch");
    if (lineSel) {
        lineSel.innerHTML = `<option value="" disabled selected>-- Select Line --</option>`;
        (registeredLines || []).forEach(l => {
            const opt = document.createElement("option");
            opt.value = l.line_id;
            const lineName = l.name || l.line_name || l.line_id;
            opt.textContent = `${lineName} (${l.line_id})`;
            lineSel.appendChild(opt);
        });
    }
    if (batchSel) {
        batchSel.innerHTML = `<option value="" disabled selected>-- Select Batch --</option>`;
        (registeredBatches || []).forEach(b => {
            const opt = document.createElement("option");
            opt.value = b.batch_id;
            opt.textContent = `${b.batch_id} (${b.lot_number || b.batch_id})`;
            batchSel.appendChild(opt);
        });
    }
}

window.handleL2ResponseUpload = async function(e) {
    e.preventDefault();
    const lineId = document.getElementById("upload-select-line")?.value;
    const batchId = document.getElementById("upload-select-batch")?.value;
    const fileInput = document.getElementById("upload-file-input");
    const msg = document.getElementById("upload-form-msg");

    if (!lineId) return alert("Please select a Packaging Line.");
    if (!batchId) return alert("Please select a production Batch.");
    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        return alert("Please choose an L2 response file.");
    }

    const file = fileInput.files[0];
    const formData = new FormData();
    formData.append("line_id", lineId);
    formData.append("batch_id", batchId);
    formData.append("file", file);

    if (msg) {
        msg.textContent = `Uploading and parsing ${file.name}...`;
        msg.className = "form-message";
    }

    try {
        const res = await fetch("/api/v1/lines/responses/upload", {
            method: "POST",
            body: formData
        });
        const data = await res.json();
        if (res.ok) {
            if (msg) {
                msg.textContent = `Success! Imported ${data.total_records} records (Passed: ${data.passed_records}, Rejected: ${data.rejected_records}). Status: ${data.reconciliation_status}`;
                msg.className = "form-message success";
            }
            fileInput.value = "";
            loadL2Responses();
            loadReconciliations();
            loadBatches();
        } else {
            if (msg) {
                msg.textContent = `Upload rejected: ${data.detail || "Failed to process file."}`;
                msg.className = "form-message error";
            }
        }
    } catch (err) {
        if (msg) {
            msg.textContent = `Upload error: ${err.message}`;
            msg.className = "form-message error";
        }
    }
};

window.loadL2Responses = async function() {
    const tbody = document.getElementById("responses-table-body");
    if (!tbody) return;

    try {
        const res = await fetch("/api/v1/lines/responses");
        const responses = await res.json();
        tbody.innerHTML = "";

        if (!res.ok || !Array.isArray(responses) || responses.length === 0) {
            tbody.innerHTML = `<tr><td colspan="11" class="text-center text-muted">No response files received yet.</td></tr>`;
            return;
        }

        responses.forEach(r => {
            const tr = document.createElement("tr");
            const timeStr = r.created_at ? new Date(r.created_at).toLocaleString() : "N/A";
            tr.innerHTML = `
                <td><code>${escapeHtml(r.response_id)}</code></td>
                <td><strong>${escapeHtml(r.line_id)}</strong></td>
                <td>${escapeHtml(r.batch_id)}</td>
                <td><code style="font-size:0.8rem;">${escapeHtml(r.file_name)}</code></td>
                <td><span class="badge badge-secondary">${escapeHtml(r.source_type)}</span></td>
                <td><strong>${r.total_records}</strong></td>
                <td><span class="badge badge-success">${r.passed_records}</span></td>
                <td><span class="badge badge-danger">${r.rejected_records}</span></td>
                <td><span class="badge ${r.reconciliation_status === 'RECONCILED' ? 'badge-success' : 'badge-warning'}">${escapeHtml(r.reconciliation_status)}</span></td>
                <td style="font-size:0.8rem; color:#64748b;">${timeStr}</td>
                <td>
                    <button class="btn secondary-btn btn-sm" onclick="window.viewResponseItems('${r.response_id}')">Preview</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="11" class="text-center text-danger">Failed to load response history.</td></tr>`;
    }
};

window.viewResponseItems = async function(responseId) {
    try {
        const res = await fetch(`/api/v1/lines/responses/${encodeURIComponent(responseId)}`);
        const data = await res.json();
        const modal = document.getElementById("modal-response-preview");
        const meta = document.getElementById("modal-response-meta");
        const tbody = document.getElementById("modal-response-items-body");

        if (meta) {
            meta.innerHTML = `<strong>File:</strong> ${escapeHtml(data.file_name)} &bull; <strong>Line:</strong> ${data.line_id} &bull; <strong>Batch:</strong> ${data.batch_id} &bull; <strong>Total Records:</strong> ${data.total_records} (Passed: ${data.passed_records}, Rejected: ${data.rejected_records})`;
        }
        if (tbody) {
            tbody.innerHTML = "";
            (data.items_sample || []).forEach(item => {
                const tr = document.createElement("tr");
                tr.innerHTML = `
                    <td><code>${escapeHtml(item.serial_number)}</code></td>
                    <td>${escapeHtml(item.gtin || 'N/A')}</td>
                    <td><span class="badge ${item.print_status === 'PASSED' ? 'badge-success' : 'badge-danger'}">${escapeHtml(item.print_status)}</span></td>
                    <td><span class="badge ${item.vision_status === 'PASSED' ? 'badge-success' : 'badge-danger'}">${escapeHtml(item.vision_status)}</span></td>
                    <td>${escapeHtml(item.rejection_reason || '-')}</td>
                    <td style="font-size:0.75rem; color:#64748b;">${item.scanned_at || '-'}</td>
                `;
                tbody.appendChild(tr);
            });
        }
        if (modal) modal.classList.remove("hidden");
    } catch (err) {
        alert("Failed to load response items: " + err.message);
    }
};

// ============================================================
// Reconciliation Dashboard Functions
// ============================================================
function populateReconFilterDropdowns() {
    const lineSel = document.getElementById("recon-filter-line");
    const batchSel = document.getElementById("recon-filter-batch");
    if (lineSel && lineSel.options.length <= 1) {
        (registeredLines || []).forEach(l => {
            const opt = document.createElement("option");
            opt.value = l.line_id;
            const lineName = l.name || l.line_name || l.line_id;
            opt.textContent = `${lineName} (${l.line_id})`;
            lineSel.appendChild(opt);
        });
    }
    if (batchSel && batchSel.options.length <= 1) {
        (registeredBatches || []).forEach(b => {
            const opt = document.createElement("option");
            opt.value = b.batch_id;
            opt.textContent = `${b.batch_id}`;
            batchSel.appendChild(opt);
        });
    }
}

window.loadReconciliations = async function() {
    const tbody = document.getElementById("recon-table-body");
    if (!tbody) return;

    const lineFilter = document.getElementById("recon-filter-line")?.value || "";
    const batchFilter = document.getElementById("recon-filter-batch")?.value || "";
    const statusFilter = document.getElementById("recon-filter-status")?.value || "";

    let url = "/api/v1/lines/reconciliation?";
    if (lineFilter) url += `line_id=${encodeURIComponent(lineFilter)}&`;
    if (batchFilter) url += `batch_id=${encodeURIComponent(batchFilter)}&`;
    if (statusFilter) url += `status=${encodeURIComponent(statusFilter)}&`;

    try {
        const res = await fetch(url);
        const records = await res.json();
        tbody.innerHTML = "";

        let sumDispatched = 0, sumGood = 0, sumRejected = 0, sumMissing = 0, sumUnexpected = 0;

        if (!res.ok || !Array.isArray(records) || records.length === 0) {
            tbody.innerHTML = `<tr><td colspan="11" class="text-center text-muted">No reconciliation records found.</td></tr>`;
        } else {
            records.forEach(r => {
                sumDispatched += (r.total_dispatched || 0);
                sumGood += (r.good_count || 0);
                sumRejected += (r.rejected_count || 0);
                sumMissing += (r.missing_count || 0);
                sumUnexpected += (r.unexpected_count || 0);

                const tr = document.createElement("tr");
                tr.innerHTML = `
                    <td><code>${escapeHtml(r.reconciliation_id)}</code></td>
                    <td><strong>${escapeHtml(r.line_id)}</strong></td>
                    <td>${escapeHtml(r.batch_id)}</td>
                    <td><strong>${r.total_dispatched}</strong></td>
                    <td>${r.total_received}</td>
                    <td><span class="badge badge-success">${r.good_count}</span></td>
                    <td><span class="badge badge-danger">${r.rejected_count}</span></td>
                    <td><span class="badge badge-warning">${r.missing_count}</span></td>
                    <td><strong>${r.yield_percentage !== null ? r.yield_percentage.toFixed(1) + '%' : 'N/A'}</strong></td>
                    <td><span class="badge ${r.status === 'RECONCILED' ? 'badge-success' : 'badge-warning'}">${escapeHtml(r.status)}</span></td>
                    <td>
                        <button class="btn secondary-btn btn-sm" onclick="window.viewReconciliationItems('${r.reconciliation_id}')">Details</button>
                        <button type="button" class="btn primary-btn btn-sm" onclick="window.downloadAuthenticatedFile('/api/v1/lines/reconciliation/${encodeURIComponent(r.reconciliation_id)}/export', 'reconciliation_${r.reconciliation_id}.csv')" style="margin-left:4px;">CSV</button>
                    </td>
                `;
                tbody.appendChild(tr);
            });
        }

        // Update dashboard KPI cards
        const mDisp = document.getElementById("recon-metric-dispatched");
        const mGood = document.getElementById("recon-metric-good");
        const mRej = document.getElementById("recon-metric-rejected");
        const mMiss = document.getElementById("recon-metric-missing");
        const mUnexp = document.getElementById("recon-metric-unexpected");
        const mYield = document.getElementById("recon-metric-yield");
        const statOverallYield = document.getElementById("stat-overall-yield");

        if (mDisp) mDisp.textContent = sumDispatched;
        if (mGood) mGood.textContent = sumGood;
        if (mRej) mRej.textContent = sumRejected;
        if (mMiss) mMiss.textContent = sumMissing;
        if (mUnexp) mUnexp.textContent = sumUnexpected;

        const totalHandled = sumGood + sumRejected;
        const overallYieldPct = totalHandled > 0 ? ((sumGood / totalHandled) * 100).toFixed(1) + '%' : '100.0%';
        if (mYield) mYield.textContent = overallYieldPct;
        if (statOverallYield) statOverallYield.textContent = overallYieldPct;

    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="11" class="text-center text-danger">Failed to load reconciliation records.</td></tr>`;
    }
};

window.viewReconciliationItems = async function(reconciliationId) {
    try {
        const res = await fetch(`/api/v1/lines/reconciliation/${encodeURIComponent(reconciliationId)}`);
        const data = await res.json();
        const modal = document.getElementById("modal-recon-detail");
        const summary = document.getElementById("modal-recon-summary");
        const tbody = document.getElementById("modal-recon-items-body");
        const exportBtn = document.getElementById("modal-recon-export-btn");

        if (summary) {
            summary.innerHTML = `
                <div style="display:flex; gap:16px; flex-wrap:wrap; font-weight:600; color:#1e3a8a;">
                    <span>Line: ${data.line_id}</span>
                    <span>Batch: ${data.batch_id}</span>
                    <span>Dispatched: ${data.total_dispatched}</span>
                    <span>Good: ${data.good_count}</span>
                    <span>Rejected: ${data.rejected_count}</span>
                    <span>Missing: ${data.missing_count}</span>
                    <span>Yield: ${data.yield_percentage !== null ? data.yield_percentage.toFixed(1) + '%' : 'N/A'}</span>
                </div>
            `;
        }
        if (exportBtn) {
            exportBtn.onclick = () => {
                window.downloadAuthenticatedFile(`/api/v1/lines/reconciliation/${encodeURIComponent(reconciliationId)}/export`, `reconciliation_${reconciliationId}.csv`);
            };
        }
        if (tbody) {
            tbody.innerHTML = "";
            (data.items || []).forEach(item => {
                const tr = document.createElement("tr");
                tr.innerHTML = `
                    <td><code>${escapeHtml(item.serial_number)}</code></td>
                    <td><span class="badge ${item.is_good ? 'badge-success' : (item.is_rejected ? 'badge-danger' : 'badge-warning')}">${escapeHtml(item.category)}</span></td>
                    <td>${item.is_good ? '✓' : '-'}</td>
                    <td>${item.is_rejected ? '✗' : '-'}</td>
                    <td>${escapeHtml(item.rejection_reason || '-')}</td>
                    <td style="font-size:0.75rem; color:#64748b;">${item.l2_timestamp || '-'}</td>
                `;
                tbody.appendChild(tr);
            });
        }
        if (modal) modal.classList.remove("hidden");
    } catch (err) {
        alert("Failed to load reconciliation items: " + err.message);
    }
};

// ============================================================
// Integration & Transfer Logs Functions
// ============================================================
window.loadTransferLogs = async function() {
    const tbody = document.getElementById("transfer-logs-table-body");
    if (!tbody) return;

    try {
        const res = await fetch("/api/v1/lines/transfer-logs");
        const logs = await res.json();
        tbody.innerHTML = "";

        if (!res.ok || !Array.isArray(logs) || logs.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted">No file transfer logs recorded yet.</td></tr>`;
            return;
        }

        logs.forEach(l => {
            const tr = document.createElement("tr");
            const timeStr = l.created_at ? new Date(l.created_at).toLocaleString() : "N/A";
            tr.innerHTML = `
                <td style="font-size:0.8rem; color:#64748b;">${timeStr}</td>
                <td><strong>${escapeHtml(l.line_id)}</strong></td>
                <td><span class="badge ${l.direction === 'OUTBOUND' ? 'badge-info' : 'badge-primary'}">${escapeHtml(l.direction)}</span></td>
                <td><span class="badge badge-secondary">${escapeHtml(l.protocol)}</span></td>
                <td><code style="font-size:0.8rem;">${escapeHtml(l.file_name || 'N/A')}</code></td>
                <td><span class="badge ${l.status === 'SUCCESS' ? 'badge-success' : 'badge-danger'}">${escapeHtml(l.status)}</span></td>
                <td>${l.records_count}</td>
                <td>${l.duration_ms} ms</td>
                <td style="font-size:0.8rem; color:#475569;">${escapeHtml(l.error_details || 'Completed successfully')}</td>
            `;
            tbody.appendChild(tr);
        });
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="9" class="text-center text-danger">Failed to load transfer logs.</td></tr>`;
    }
};

// ============================================================
// Code Pool Reservoir Functions (Import S/N)
// ============================================================

function setupPoolImportView() {
    const sel = document.getElementById("pool-import-product");
    if (!sel) return;
    const currentVal = sel.value;
    sel.innerHTML = `<option value="" disabled selected>-- Select Product --</option>`;
    registeredProducts.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.product_id;
        opt.textContent = `${p.name} (${p.product_id})`;
        sel.appendChild(opt);
    });
    if (currentVal) sel.value = currentVal;
}

window.loadCodePoolStats = async function() {
    try {
        const res = await fetch("/api/v1/code-pool/stats");
        if (res.ok) {
            const data = await res.json();
            const totalEl = document.getElementById("pool-stat-total");
            const availEl = document.getElementById("pool-stat-available");
            const resEl = document.getElementById("pool-stat-reserved");
            const comEl = document.getElementById("pool-stat-committed");

            if (totalEl) totalEl.textContent = (data.total_codes || 0).toLocaleString();
            if (availEl) availEl.textContent = (data.available_codes || 0).toLocaleString();
            if (resEl) resEl.textContent = (data.reserved_codes || 0).toLocaleString();
            if (comEl) comEl.textContent = (data.committed_codes || 0).toLocaleString();
        }
    } catch (e) {
        console.error("Failed to load Code Pool reservoir stats", e);
    }
};

async function handleCodePoolImportSubmit(e) {
    e.preventDefault();
    const productId = document.getElementById("pool-import-product")?.value;
    const gtin = (document.getElementById("pool-import-gtin")?.value || "").trim();
    const tier = document.getElementById("pool-import-tier")?.value || "Primary";
    const rawSerials = document.getElementById("pool-import-serials")?.value || "";
    const msg = document.getElementById("pool-import-msg");

    if (!productId) return alert("Please select a Product.");
    if (!/^\d{14}$/.test(gtin)) return alert("Please enter a valid 14-digit GTIN.");

    const serialList = rawSerials
        .split(/[\r\n,]+/)
        .map(s => s.trim())
        .filter(s => s.length > 0);

    if (serialList.length === 0) {
        return alert("Please enter or upload at least 1 serial number.");
    }

    if (msg) {
        msg.textContent = `Importing ${serialList.length} serial numbers into reservoir...`;
        msg.className = "form-message";
    }

    const payload = {
        gtin: gtin,
        packaging_tier: tier,
        serials: serialList
    };

    try {
        const res = await fetch("/api/v1/code-pool/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok) {
            if (msg) {
                msg.textContent = `Successfully imported ${data.imported_count} serials (${data.skipped_duplicates} duplicate skipped).`;
                msg.className = "form-message success";
            }
            alert(`Code Pool Import Complete!\nImported: ${data.imported_count}\nDuplicates Skipped: ${data.skipped_duplicates}\nTarget GTIN: ${gtin}`);
            document.getElementById("pool-import-serials").value = "";
            const fileInput = document.getElementById("pool-import-file");
            if (fileInput) fileInput.value = "";
            window.loadCodePoolStats();
            loadAuditLogs();
        } else {
            if (msg) {
                msg.textContent = `Import error: ${data.detail || "Failed to import codes."}`;
                msg.className = "form-message error";
            }
        }
    } catch (err) {
        if (msg) {
            msg.textContent = `Error: ${err.message || "Connection failed."}`;
            msg.className = "form-message error";
        }
    }
}

// ============================================================
// Regulatory XML Report & Batch Summaries
// ============================================================

function setupXmlReportView() {
    const sel = document.getElementById("xml-select-batch");
    if (!sel) return;
    const currentVal = sel.value;
    sel.innerHTML = `<option value="" disabled selected>-- Select Batch to Generate XML Report --</option>`;

    fetch("/api/v1/serialization/batches")
        .then(r => r.json())
        .then(batches => {
            batches.forEach(b => {
                const opt = document.createElement("option");
                opt.value = b.batch_id;
                opt.textContent = `${b.batch_id} - Lot: ${b.batch_lot} (${b.status})`;
                sel.appendChild(opt);
            });
            if (currentVal) sel.value = currentVal;
        })
        .catch(console.error);
}

async function previewSelectedXml() {
    const sel = document.getElementById("xml-select-batch");
    const batchId = sel ? sel.value : null;
    const viewer = document.getElementById("xml-viewer-code");
    if (!batchId) return alert("Please select a batch from the dropdown.");

    if (viewer) viewer.textContent = `Fetching EPCIS 1.2 XML report for batch ${batchId}...`;

    try {
        const res = await fetch(`/api/v1/batches/${encodeURIComponent(batchId)}/xml-report`);
        if (res.ok) {
            const xmlText = await res.text();
            if (viewer) viewer.textContent = xmlText;
        } else {
            const err = await res.text();
            if (viewer) viewer.textContent = `Error fetching XML report: ${err}`;
        }
    } catch (e) {
        if (viewer) viewer.textContent = `Connection error loading XML report: ${e.message}`;
    }
}

function downloadSelectedXml() {
    const sel = document.getElementById("xml-select-batch");
    const batchId = sel ? sel.value : null;
    if (!batchId) return alert("Please select a batch first.");
    window.downloadXmlReport(batchId);
}

window.loadBatchSummaryReport = async function() {
    const tbody = document.getElementById("report-summary-body");
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="12" class="text-center">Loading batch summaries...</td></tr>`;

    try {
        const res = await fetch("/api/v1/reports/batch-summary");
        if (!res.ok) throw new Error("Failed to load batch summary");
        const list = await res.json();
        tbody.innerHTML = "";

        if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="12" class="text-center">No batch records found.</td></tr>`;
            return;
        }

        list.forEach(b => {
            const tr = document.createElement("tr");
            let statusBadge = "badge-secondary";
            if (b.status === "CLOSED") statusBadge = "badge-dark";
            else if (b.status === "RECONCILED") statusBadge = "badge-primary";
            else if (b.status === "STARTED") statusBadge = "badge-warning";
            else if (b.status === "LOADED") statusBadge = "badge-info";

            const tierBreakdown = `${b.primary_quantity || 0} / ${b.secondary_quantity || 0} / ${b.tertiary_quantity || 0}`;

            tr.innerHTML = `
                <td><strong>${b.batch_id}</strong></td>
                <td>${b.product_id}</td>
                <td>${b.batch_lot}</td>
                <td>${b.line_id || 'Line 01'}</td>
                <td>${b.total_requested}</td>
                <td>${b.total_generated}</td>
                <td><small>${tierBreakdown}</small></td>
                <td><strong style="color: #137333;">${b.reconciled_good_count}</strong></td>
                <td><strong style="color: #c5221f;">${b.reconciled_rejected_count}</strong></td>
                <td>${b.reconciled_unused_count}</td>
                <td><strong style="color: #0369a1;">${b.yield_percentage !== null ? b.yield_percentage + '%' : 'Pending'}</strong></td>
                <td><span class="badge ${statusBadge}">${b.is_locked ? 'CLOSED' : b.status}</span></td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="12" class="text-center text-danger">Error loading batch summary report.</td></tr>`;
    }
};

function setupBatchReportDetailView() {
    const sel = document.getElementById("report-detail-select-batch");
    if (!sel) return;
    const currentVal = sel.value;
    sel.innerHTML = `<option value="" disabled selected>-- Select Batch to Inspect Detailed Report --</option>`;

    fetch("/api/v1/serialization/batches")
        .then(r => r.json())
        .then(batches => {
            batches.forEach(b => {
                const opt = document.createElement("option");
                opt.value = b.batch_id;
                opt.textContent = `${b.batch_id} - Lot: ${b.batch_lot} (${b.status})`;
                sel.appendChild(opt);
            });
            if (currentVal) sel.value = currentVal;
        })
        .catch(console.error);
}

async function loadDetailedBatchReport() {
    const sel = document.getElementById("report-detail-select-batch");
    const batchId = sel ? sel.value : null;
    if (!batchId) return alert("Please select a batch from the dropdown.");

    const panel = document.getElementById("batch-detail-report-panel");
    const metricsDiv = document.getElementById("detail-report-metrics");
    const xmlBtn = document.getElementById("btn-detail-report-xml");

    try {
        const res = await fetch(`/api/v1/batches/${encodeURIComponent(batchId)}/summary`);
        if (!res.ok) {
            const err = await res.json();
            return alert(`Error: ${err.detail || "Batch not found"}`);
        }
        const b = await res.json();

        if (xmlBtn) {
            xmlBtn.onclick = () => window.downloadXmlReport(b.batch_id);
        }

        if (metricsDiv) {
            metricsDiv.innerHTML = `
                <div class="dashboard-grid mb-3">
                    <div class="dash-card">
                        <h4>Lifecycle Status</h4>
                        <p class="dash-metric" style="font-size: 1.25rem;">${b.is_locked ? 'LOCKED & CLOSED' : b.status}</p>
                    </div>
                    <div class="dash-card">
                        <h4>Yield Percentage</h4>
                        <p class="dash-metric" style="color: #0369a1;">${b.yield_percentage !== null ? b.yield_percentage + '%' : 'Pending'}</p>
                    </div>
                    <div class="dash-card">
                        <h4>Good Units Released</h4>
                        <p class="dash-metric" style="color: #137333;">${b.reconciled_good_count !== null ? b.reconciled_good_count : 'Pending'}</p>
                    </div>
                    <div class="dash-card">
                        <h4>Defective / Scrapped</h4>
                        <p class="dash-metric" style="color: #c5221f;">${b.reconciled_rejected_count !== null ? b.reconciled_rejected_count : 0}</p>
                    </div>
                </div>

                <div class="table-container mt-3">
                    <table class="table">
                        <tbody>
                            <tr><th>Batch / Production Order</th><td><strong>${b.batch_id}</strong></td><th>Product Item Code</th><td>${b.product_id}</td></tr>
                            <tr><th>Lot / Control Number</th><td>${b.batch_lot}</td><th>Work Order Reference</th><td>${b.work_order_no || 'N/A'}</td></tr>
                            <tr><th>Packaging Line Identifier</th><td>${b.line_id || 'Line 01'}</td><th>I/O Transfer Route</th><td><code>${b.io_channel || 'DIRECT_API'}</code></td></tr>
                            <tr><th>Primary Requested Target</th><td>${b.requested_quantity} units</td><th>Total Serials Generated</th><td>${b.generated_quantity} units</td></tr>
                            <tr><th>Packaging Tier Distribution</th><td colspan="3">Primary: <strong>${b.primary_quantity || 0}</strong> | Secondary: <strong>${b.secondary_quantity || 0}</strong> | Tertiary: <strong>${b.tertiary_quantity || 0}</strong> (Ratio: 1 : ${b.secondary_ratio || 10} : ${b.tertiary_ratio || 10})</td></tr>
                            <tr><th>Unused Codes Returned to Reservoir</th><td>${b.reconciled_unused_count !== null ? b.reconciled_unused_count : 'N/A'}</td><th>Audit Certificate</th><td><span class="badge badge-success">✓ 21 CFR Part 11 Compliant</span></td></tr>
                        </tbody>
                    </table>
                </div>
            `;
        }

        if (panel) panel.classList.remove("hidden");
    } catch (e) {
        alert("Connection error loading detailed batch report.");
    }
}


