// ── profile.js — user profile page ───────────────────────────────────────────
// Profile info (name + email) can only be changed ONCE per week.
// The last-changed timestamp is stored in Firestore on the account document
// as `profileInfoChangedAt` (Unix ms).

// ── PASSWORD HASHING ──────────────────────────────
// Uses the browser's built-in Web Crypto API — no extra library needed.
async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}

// ── WEEKLY LIMIT HELPERS ──────────────────────────
const PROFILE_CHANGE_LIMIT_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function getProfileCooldownInfo(account) {
    const last = account.profileInfoChangedAt || 0;
    const now  = Date.now();
    const msLeft = PROFILE_CHANGE_LIMIT_MS - (now - last);
    const canEdit = msLeft <= 0;
    return { canEdit, msLeft };
}

function formatCooldownRemaining(msLeft) {
    if (msLeft <= 0) return '';
    const totalSec = Math.ceil(msLeft / 1000);
    const days     = Math.floor(totalSec / 86400);
    const hours    = Math.floor((totalSec % 86400) / 3600);
    const mins     = Math.floor((totalSec % 3600) / 60);
    if (days > 0)  return `${days}d ${hours}h ${mins}m`;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
}

// ── RENDER PROFILE PAGE ───────────────────────────
function renderProfile() {
    const account = accounts.find(a => a.docId === currentAccountId);
    if (!account) return;

    const roleColors = {
        Admin:   { bg: '#ede9fe', text: '#5b21b6', icon: '🛡️' },
        Staff:   { bg: '#dbeafe', text: '#1d4ed8', icon: '👨‍⚕️' },
        Patient: { bg: '#d1fae5', text: '#065f46', icon: '🧑'  },
    };
    const rc = roleColors[account.role] || roleColors.Patient;

    document.getElementById('profile-avatar-circle').textContent =
        `${account.fname[0]}${account.lname[0]}`.toUpperCase();
    document.getElementById('profile-full-name').textContent =
        `${account.fname} ${account.lname}`;
    document.getElementById('profile-username-display').textContent = `@${account.username}`;
    document.getElementById('profile-role-badge').textContent       = `${rc.icon} ${account.role}`;
    document.getElementById('profile-role-badge').style.background  = rc.bg;
    document.getElementById('profile-role-badge').style.color       = rc.text;
    document.getElementById('profile-email-input').value            = account.email || '';
    document.getElementById('profile-fname-input').value            = account.fname;
    document.getElementById('profile-lname-input').value            = account.lname;

    // ── Weekly edit limit UI ──────────────────────
    const { canEdit, msLeft } = getProfileCooldownInfo(account);
    const infoFields = ['profile-fname-input', 'profile-lname-input', 'profile-email-input'];
    const saveInfoBtn = document.getElementById('profile-save-info-btn');
    const cooldownBanner = document.getElementById('profile-cooldown-banner');

    infoFields.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = !canEdit;
    });

    if (saveInfoBtn) saveInfoBtn.disabled = !canEdit;

    if (cooldownBanner) {
        if (!canEdit) {
            cooldownBanner.style.display = 'flex';
            cooldownBanner.innerHTML = `
                <span style="font-size:16px;">⏳</span>
                <span>
                    <strong>Profile info is locked.</strong>
                    You can update your name and email again in
                    <strong>${formatCooldownRemaining(msLeft)}</strong>.
                </span>`;
        } else {
            cooldownBanner.style.display = 'none';
        }
    }

    // Clear password fields
    ['profile-current-pw', 'profile-new-pw', 'profile-confirm-pw'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });

    document.getElementById('profile-msg').style.display = 'none';
}

// ── SAVE PROFILE INFO (name + email) ─────────────
async function saveProfileInfo() {
    const account = accounts.find(a => a.docId === currentAccountId);
    if (!account) return;

    // Enforce weekly limit
    const { canEdit, msLeft } = getProfileCooldownInfo(account);
    if (!canEdit) {
        showProfileMsg(
            `⏳ You can only update your profile info once per week. Try again in ${formatCooldownRemaining(msLeft)}.`,
            'error'
        );
        return;
    }

    const fn = document.getElementById('profile-fname-input').value.trim();
    const ln = document.getElementById('profile-lname-input').value.trim();
    const em = document.getElementById('profile-email-input').value.trim();

    if (!fn || !ln) { showProfileMsg('Please fill in your first and last name.', 'error'); return; }
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
        showProfileMsg('Please enter a valid email address.', 'error'); return;
    }

    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'accounts', currentAccountId), {
            fname:                fn,
            lname:                ln,
            email:                em || null,
            profileInfoChangedAt: Date.now(),   // stamp for weekly limit
        });
        await loadAccounts();
        currentUser = `${fn} ${ln}`;
        document.getElementById('user-name-sb').textContent   = currentUser;
        document.getElementById('user-avatar-sb').textContent = currentUser.substring(0, 2).toUpperCase();
        renderProfile();
        showProfileMsg('✅ Profile updated successfully! You can update again in 7 days.', 'success');
    } catch (e) {
        console.error('Error saving profile:', e);
        showProfileMsg('Failed to save profile. Please try again.', 'error');
    }
}

// ── CHANGE PASSWORD ───────────────────────────────
async function saveProfilePassword() {
    const currentPw  = document.getElementById('profile-current-pw').value;
    const newPw      = document.getElementById('profile-new-pw').value;
    const confirmPw  = document.getElementById('profile-confirm-pw').value;

    const account = accounts.find(a => a.docId === currentAccountId);
    if (!account) return;

    if (!currentPw)          { showProfileMsg('Please enter your current password.', 'error'); return; }
    if (!newPw)              { showProfileMsg('Please enter a new password.', 'error'); return; }
    if (newPw.length < 6)    { showProfileMsg('New password must be at least 6 characters.', 'error'); return; }
    if (newPw !== confirmPw) { showProfileMsg('New passwords do not match.', 'error'); return; }
    if (newPw === currentPw) { showProfileMsg('New password must be different from the current one.', 'error'); return; }

    // Hash the entered current password and compare against the stored hash
    const hashedInput   = await sha256(currentPw);
    const storedHash    = account.password;
    // Support both legacy plaintext accounts and already-hashed accounts
    const isLegacyMatch = storedHash === currentPw;
    const isHashMatch   = storedHash === hashedInput;
    if (!isLegacyMatch && !isHashMatch) {
        showProfileMsg('Current password is incorrect.', 'error'); return;
    }

    const hashedNew = await sha256(newPw);
    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'accounts', currentAccountId), { password: hashedNew });
        await loadAccounts();
        renderProfile();
        showProfileMsg('✅ Password changed successfully!', 'success');
    } catch (e) {
        console.error('Error changing password:', e);
        showProfileMsg('Failed to change password. Please try again.', 'error');
    }
}

// ── SHOW MESSAGE ──────────────────────────────────
function showProfileMsg(text, type) {
    const el = document.getElementById('profile-msg');
    if (!el) return;
    el.textContent      = text;
    el.style.display    = 'block';
    el.style.background = type === 'success' ? '#d1fae5' : '#fee2e2';
    el.style.color      = type === 'success' ? '#065f46' : '#991b1b';
    el.style.border     = `1px solid ${type === 'success' ? '#6ee7b7' : '#fca5a5'}`;
    setTimeout(() => { el.style.display = 'none'; }, 5000);
}

// ── TOGGLE PASSWORD VISIBILITY ────────────────────
function togglePwVisibility(fieldId, btn) {
    const field     = document.getElementById(fieldId);
    const isHidden  = field.type === 'password';
    field.type      = isHidden ? 'text' : 'password';
    btn.textContent = isHidden ? '🙈' : '👁️';
}