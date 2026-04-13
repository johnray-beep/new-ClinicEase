// ── auth.js — login, logout, role selection, app init ────────────────────────

// ── PASSWORD HASHING ──────────────────────────────
async function sha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}

// ── ROLE SELECT (login screen) ────────────────────
function selectRole(el) {
    document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
    el.classList.add('active');
    currentRole = el.dataset.role;
}

// ── LOGIN ─────────────────────────────────────────
async function doLogin() {
    const u   = document.getElementById('login-user').value.trim();
    const p   = document.getElementById('login-pass').value.trim();
    const err = document.getElementById('login-error');
    const btn = document.querySelector('.btn-primary');

    if (!u || !p) { err.textContent = 'Please enter username and password.'; err.style.display = 'block'; return; }

    btn.textContent = 'Signing in…'; btn.disabled = true; err.style.display = 'none';

    try {
        await loadAccounts();

        // Check for reset code login
        const accountByCode = accounts.find(a => a.resetCode === p && a.resetCodeExpiry > Date.now());
        if (accountByCode && accountByCode.username === u) {
            // Valid reset code — force password change
            currentRole      = accountByCode.role.toLowerCase();
            currentUser      = `${accountByCode.fname} ${accountByCode.lname}`;
            currentAccountId = accountByCode.docId;
            btn.textContent = 'Sign In'; btn.disabled = false;
            // Clear reset code from Firestore
            const { doc, updateDoc } = window.firebaseFns;
            await updateDoc(doc(window.db, 'accounts', accountByCode.docId), {
                resetCode: null, resetCodeExpiry: null,
            });
            initApp(true); // true = force password change on first load
            return;
        }

        const hashedInput   = await sha256(p);
        const account = accounts.find(a => {
            if (a.username !== u) return false;
            // Support legacy plaintext passwords AND already-hashed passwords
            return a.password === p || a.password === hashedInput;
        });

        if (!account) {
            err.textContent = 'Invalid username or password.'; err.style.display = 'block';
            btn.textContent = 'Sign In'; btn.disabled = false; return;
        }
        if (account.status === 'Inactive') {
            err.textContent = 'Your account has been deactivated. Contact your administrator.';
            err.style.display = 'block'; btn.textContent = 'Sign In'; btn.disabled = false; return;
        }
        if (account.role.toLowerCase() !== currentRole) {
            err.textContent = `This account is registered as ${account.role}. Please select the correct role.`;
            err.style.display = 'block'; btn.textContent = 'Sign In'; btn.disabled = false; return;
        }

        currentRole      = account.role.toLowerCase();
        currentUser      = `${account.fname} ${account.lname}`;
        currentAccountId = account.docId;

        btn.textContent = 'Sign In'; btn.disabled = false;
        initApp();
    } catch (e) {
        console.error('Login error:', e);
        const msg = e.code === 'permission-denied'
            ? 'Database access denied. Contact your administrator.'
            : 'Connection error. Please try again.';
        err.textContent = msg;
        err.style.display = 'block';
        btn.textContent = 'Sign In'; btn.disabled = false;
    }
}

// ── FORGOT PASSWORD FLOW ──────────────────────────
function showForgotPassword() {
    document.getElementById('forgot-pw-screen').style.display = 'flex';
    document.getElementById('login-screen').style.display = 'none';
}

function hideForgotPassword() {
    document.getElementById('forgot-pw-screen').style.display = 'none';
    document.getElementById('login-screen').style.display = 'flex';
}

async function submitForgotPassword() {
    const un  = document.getElementById('forgot-username').value.trim();
    const em  = document.getElementById('forgot-email').value.trim();
    const msg = document.getElementById('forgot-msg');

    if (!un || !em) { msg.textContent = 'Please enter both username and email.'; msg.style.color = '#dc2626'; msg.style.display = 'block'; return; }

    await loadAccounts();
    const account = accounts.find(a => a.username === un && a.email === em);
    if (!account) {
        msg.textContent = 'No account found with that username and email combination.';
        msg.style.color = '#dc2626'; msg.style.display = 'block'; return;
    }

    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry    = Date.now() + 30 * 60 * 1000;
    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'accounts', account.docId), { resetCode, resetCodeExpiry: expiry });
        await sendResetEmail(em, `${account.fname} ${account.lname}`, resetCode);
        msg.textContent = `✅ Reset code sent to ${em}. Use your username + the 6-digit code to log in.`;
        msg.style.color = '#059669'; msg.style.display = 'block';
    } catch (e) {
        console.error('Forgot password error:', e);
        msg.textContent = 'Failed to send reset email. Please contact your administrator.';
        msg.style.color = '#dc2626'; msg.style.display = 'block';
    }
}

// ── LOGOUT ────────────────────────────────────────
function doLogout() {
    if (unsubscribeMessages)     { unsubscribeMessages();      unsubscribeMessages = null;      }
    if (unsubscribeNotifications){ unsubscribeNotifications(); unsubscribeNotifications = null; }
    if (unsubscribeAppointments) { unsubscribeAppointments();  unsubscribeAppointments = null;  }

    currentRole = 'admin'; currentUser = ''; currentAccountId = null;
    contacts = []; accounts = []; activeContact = 0;
    notifications = []; appointments = [];
    currentApptFilter = 'all';
    currentRoleFilter = 'all';

    document.getElementById('app').style.display          = 'none';
    document.getElementById('login-screen').style.display = 'flex';
    document.getElementById('login-user').value           = '';
    document.getElementById('login-pass').value           = '';
    document.getElementById('login-error').style.display  = 'none';
}

// ── BUILD CONTACTS LIST ───────────────────────────
function buildContacts() {
    const roleFilter = {
        admin:   (a) => a.role.toLowerCase() === 'staff',
        staff:   (a) => ['admin', 'staff', 'patient'].includes(a.role.toLowerCase()),
        patient: (a) => a.role.toLowerCase() === 'staff',
    };
    const filter = roleFilter[currentRole] || (() => false);
    contacts = accounts
        .filter(a => a.docId !== currentAccountId && a.status === 'Active' && filter(a))
        .map((a, i) => ({
            id:      a.docId,
            name:    `${a.fname} ${a.lname}`,
            initial: `${a.fname[0]}${a.lname[0]}`,
            color:   avatarColors[i % avatarColors.length],
            last:    'Click to start chatting…',
        }));
}

// ── INIT APP (after login) ────────────────────────
async function initApp(forcePasswordChange = false) {
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app').style.display          = 'block';

    const labels    = { admin: 'Admin Panel',   staff: 'Staff Portal',   patient: 'Patient Portal' };
    const roleNames = { admin: 'Administrator', staff: 'Clinical Staff', patient: 'Patient'        };

    document.getElementById('sidebar-role-label').textContent = labels[currentRole];
    document.getElementById('user-name-sb').textContent       = currentUser;
    document.getElementById('user-role-sb').textContent       = roleNames[currentRole];
    document.getElementById('user-avatar-sb').textContent     = currentUser.substring(0, 2).toUpperCase();

    // Build nav — always include Profile at the bottom
    const navItems = NAV[currentRole];
    document.getElementById('sidebar-nav').innerHTML = navItems.map(n =>
        `<div class="nav-item${n.page === 'dashboard' ? ' active' : ''}" data-page="${n.page}" onclick="navigate('${n.page}')">
            <span class="icon">${n.icon}</span>${n.label}
         </div>`
    ).join('') + `<div class="nav-item" data-page="profile" onclick="navigate('profile')">
            <span class="icon">👤</span>My Profile
         </div>`;

    if (currentRole === 'patient') {
        document.getElementById('add-patient-btn').style.display = 'none';
        document.getElementById('add-appt-btn').style.display    = 'inline-flex';
    } else {
        document.getElementById('add-patient-btn').style.display = 'inline-flex';
        document.getElementById('add-appt-btn').style.display    = 'inline-flex';
    }

    await loadPatientsFromFirestore();
    buildContacts();
    renderDashboard();
    renderAccounts();
    renderPatients();
    renderMessages();
    renderCalendar();
    renderAppointments();
    renderReports('monthly');
    renderProfile();
    navigate('dashboard');

    if (contacts.length > 0) selectContact(0);

    await seedDefaultNotifications();
    listenNotifications();

    await seedDefaultAppointments();
    listenAppointments();

    // Force password change if logged in via reset code
    if (forcePasswordChange) {
        setTimeout(() => {
            const overlay = document.getElementById('forced-pw-overlay');
            if (overlay) {
                overlay.style.display = 'flex';
                document.getElementById('forced-new-pw').value     = '';
                document.getElementById('forced-confirm-pw').value = '';
                document.getElementById('forced-pw-msg').style.display = 'none';
                document.getElementById('forced-new-pw').focus();
            }
        }, 400);
        return;
    }

    // Driver.js tutorial for first-time patient users
    if (currentRole === 'patient') {
        const tutorialKey = `tutorial_done_${currentAccountId}`;
        if (!localStorage.getItem(tutorialKey)) {
            setTimeout(() => startPatientTutorial(tutorialKey), 800);
        }
    }
}

// ── FORCED PASSWORD SAVE (after OTP login) ───────
async function saveForcedPassword() {
    const newPw     = document.getElementById('forced-new-pw').value;
    const confirmPw = document.getElementById('forced-confirm-pw').value;
    const msgEl     = document.getElementById('forced-pw-msg');

    const showMsg = (text, ok) => {
        msgEl.textContent        = text;
        msgEl.style.display      = 'block';
        msgEl.style.background   = ok ? '#d1fae5' : '#fee2e2';
        msgEl.style.color        = ok ? '#065f46' : '#991b1b';
        msgEl.style.border       = `1px solid ${ok ? '#6ee7b7' : '#fca5a5'}`;
    };

    if (!newPw)              { showMsg('Please enter a new password.', false); return; }
    if (newPw.length < 6)    { showMsg('Password must be at least 6 characters.', false); return; }
    if (newPw !== confirmPw) { showMsg('Passwords do not match.', false); return; }

    const hashedNew = await sha256(newPw);
    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'accounts', currentAccountId), { password: hashedNew });
        await loadAccounts();
        showMsg('✅ Password set! Taking you to your dashboard…', true);
        setTimeout(() => {
            document.getElementById('forced-pw-overlay').style.display = 'none';
            // Now run the normal post-login flow
            if (currentRole === 'patient') {
                const tutorialKey = `tutorial_done_${currentAccountId}`;
                if (!localStorage.getItem(tutorialKey)) startPatientTutorial(tutorialKey);
            }
        }, 1400);
    } catch (e) {
        console.error('Error saving forced password:', e);
        showMsg('Failed to save password. Please try again.', false);
    }
}

// ── NAVIGATE ──────────────────────────────────────
const pageTitles = {
    dashboard:     'Dashboard',
    accounts:      'Manage Accounts',
    patients:      'Patient Records',
    messages:      'Messages',
    appointments:  'Appointments',
    notifications: 'Notifications',
    reports:       'Reports',
    profile:       'My Profile',
};

function navigate(page) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const pg = document.getElementById('page-' + page); if (pg) pg.classList.add('active');
    const nv = document.querySelector(`[data-page="${page}"]`); if (nv) nv.classList.add('active');
    document.getElementById('topbar-title').textContent = pageTitles[page] || page;
    if (window.innerWidth <= 768) document.getElementById('sidebar').classList.remove('open');
}

function toggleSidebar() { document.getElementById('sidebar').classList.toggle('open'); }

// ── MODAL HELPERS ─────────────────────────────────
function openModal(id) {
    if (id === 'modal-appt') {
        if (currentRole === 'patient') {
            document.getElementById('appt-patient').style.display = 'none';
            const input = document.getElementById('appt-patient-display');
            input.style.display = 'block'; input.value = currentUser;
        } else {
            document.getElementById('appt-patient').style.display = 'block';
            document.getElementById('appt-patient-display').style.display = 'none';
            populatePatientSelect();
        }
    }
    document.getElementById(id).classList.add('open');
}

function closeModal(id) { document.getElementById(id).classList.remove('open'); }

window.onclick = e => {
    if (e.target.classList.contains('modal-overlay')) e.target.classList.remove('open');
};

// ── DRIVER.JS PATIENT TUTORIAL ────────────────────
function startPatientTutorial(tutorialKey) {
    if (!window.driver) { console.warn('Driver.js not loaded'); return; }

    const driverObj = window.driver.js.driver({
        showProgress:      true,
        allowClose:        true,
        overlayOpacity:    0.6,
        nextBtnText:       'Next →',
        prevBtnText:       '← Back',
        doneBtnText:       '🎉 Got it!',
        onDestroyed: () => {
            localStorage.setItem(tutorialKey, '1');
        },
        steps: [
            {
                element:  '#page-dashboard',
                popover: {
                    title:       '👋 Welcome to ClinicEase!',
                    description: 'This is your patient dashboard. You can see your upcoming appointments and recent notifications at a glance.',
                    side:        'bottom',
                    align:       'start',
                },
            },
            {
                element:  '[data-page="appointments"]',
                popover: {
                    title:       '📅 My Appointments',
                    description: 'Click here to view your scheduled appointments or request a new one.',
                    side:        'right',
                },
            },
            {
                element:  '#add-appt-btn',
                popover: {
                    title:       '➕ Request an Appointment',
                    description: 'Use this button to schedule a new appointment. The clinic staff will review and confirm it.',
                    side:        'bottom',
                },
            },
            {
                element:  '[data-page="messages"]',
                popover: {
                    title:       '💬 Messages',
                    description: 'You can send messages directly to clinic staff here.',
                    side:        'right',
                },
            },
            {
                element:  '[data-page="notifications"]',
                popover: {
                    title:       '🔔 Notifications',
                    description: 'Stay updated — appointment confirmations, denials, and reminders will appear here.',
                    side:        'right',
                },
            },
            {
                element:  '[data-page="profile"]',
                popover: {
                    title:       '👤 Your Profile',
                    description: 'Update your email address and change your password anytime from your profile page.',
                    side:        'right',
                },
            },
        ],
    });

    driverObj.drive();
}